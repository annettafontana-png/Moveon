import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Pool } from 'pg';
import { PG_POOL } from '../../db/db.module';
import { withTransaction } from '../../db/tx';
import { STORAGE_PROVIDER, StorageProvider } from './storage.provider';
import {
  ALLOWED_CONTENT_TYPES, DOC_TYPES, DocType, EXPIRING_DOCS, MAX_UPLOAD_BYTES, REQUIREMENTS, SUBMITTABLE_ROLES,
  SubmittableRole, VERIFICATION_NOTICE, isVehicleTied,
} from './verification.rules';

const REG_RE = /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/;

/** YYYY-MM-DD that is strictly after today (IST) and within 25 years. */
function futureDate(s: unknown): boolean {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00+05:30`);
  if (isNaN(+d)) return false;
  return +d > Date.now() && +d < Date.now() + 25 * 365 * 864e5;
}

@Injectable()
export class VerificationService {
  constructor(@Inject(PG_POOL) private pool: Pool, @Inject(STORAGE_PROVIDER) private storage: StorageProvider) {}

  /** Everything the app needs to show real verification state. Statuses are shown exactly as stored. */
  async status(userId: string) {
    const roles = await this.pool.query(`SELECT role, status FROM user_roles WHERE user_id=$1 ORDER BY role`, [userId]);
    const requests = await this.pool.query(
      `SELECT id, role, status, decision_note, created_at FROM verification_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`, [userId]);
    const docs = await this.pool.query(
      `SELECT DISTINCT ON (doc_type, vehicle_id) id, doc_type, vehicle_id, status, expires_on, reject_reason, (expires_on - current_date)::int AS days_left
         FROM documents WHERE user_id=$1 ORDER BY doc_type, vehicle_id, created_at DESC`, [userId]);
    const ops = await this.pool.query(`SELECT id, company_name, status FROM bus_operators WHERE owner_user_id=$1 ORDER BY company_name`, [userId]);
    return {
      notice: VERIFICATION_NOTICE,
      roles: roles.rows,
      requests: requests.rows.map((r) => ({ id: r.id, role: r.role, status: r.status, decisionNote: r.decision_note, createdAt: r.created_at })),
      documents: docs.rows.map((d) => ({
        id: d.id, docType: d.doc_type, vehicleId: d.vehicle_id, status: d.status, expiresOn: d.expires_on, rejectReason: d.reject_reason,
        expiresSoon: d.days_left !== null && d.days_left >= 0 && d.days_left <= 30,
      })),
      busOperators: ops.rows.map((o) => ({ id: o.id, companyName: o.company_name, status: o.status })),
    };
  }

  async registerVehicle(userId: string, b: { registrationNumber: string; vehicleType: string; isCommercial?: boolean; seats: number }) {
    const reg = String(b?.registrationNumber ?? '').toUpperCase().replace(/[\s-]/g, '');
    if (!REG_RE.test(reg)) throw new BadRequestException('Enter a valid registration number, e.g. HR20AB1234');
    if (typeof b.vehicleType !== 'string' || b.vehicleType.trim().length < 2 || b.vehicleType.length > 40) throw new BadRequestException('vehicleType is required');
    if (!Number.isInteger(b.seats) || b.seats < 1 || b.seats > 60) throw new BadRequestException('Invalid seat count');
    const dup = await this.pool.query(`SELECT 1 FROM vehicles WHERE registration_number=$1`, [reg]);
    if (dup.rowCount) throw new ConflictException('This registration number is already registered');
    const v = await this.pool.query(
      `INSERT INTO vehicles (owner_id, vehicle_type, registration_number, is_commercial, seats) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [userId, b.vehicleType.trim(), reg, !!b.isCommercial, b.seats]);
    return { vehicleId: v.rows[0].id, status: 'NOT_SUBMITTED' };
  }

  async listVehicles(userId: string) {
    const { rows } = await this.pool.query(
      `SELECT id, vehicle_type, registration_number, is_commercial, seats, status FROM vehicles WHERE owner_id=$1 ORDER BY registration_number`, [userId]);
    return rows.map((v) => ({ id: v.id, vehicleType: v.vehicle_type, registrationNumber: v.registration_number, isCommercial: v.is_commercial, seats: v.seats, status: v.status }));
  }

  async registerOperator(userId: string, b: { companyName: string }) {
    const name = String(b?.companyName ?? '').trim();
    if (name.length < 2 || name.length > 120) throw new BadRequestException('Enter the company name');
    const n = await this.pool.query(`SELECT count(*)::int AS n FROM bus_operators WHERE owner_user_id=$1`, [userId]);
    if (n.rows[0].n >= 3) throw new ConflictException('Operator limit reached. Contact support to add more.');
    const o = await this.pool.query(`INSERT INTO bus_operators (owner_user_id, company_name) VALUES ($1,$2) RETURNING id`, [userId, name]);
    return { operatorId: o.rows[0].id, status: 'PENDING' };
  }

  /**
   * Step 1 of upload: register the document and return a presigned URL. The file goes straight to private storage.
   * The document stays NOT_SUBMITTED (invisible to reviewers) until it is part of a verification request.
   */
  async createUpload(userId: string, b: { docType: DocType; vehicleId?: string; contentType: string; sizeBytes: number; expiresOn?: string }) {
    if (!DOC_TYPES.includes(b?.docType)) throw new BadRequestException('Unknown document type');
    if (!ALLOWED_CONTENT_TYPES.includes(b.contentType)) throw new BadRequestException('Upload a JPG, PNG or PDF file');
    if (!Number.isInteger(b.sizeBytes) || b.sizeBytes < 1 || b.sizeBytes > MAX_UPLOAD_BYTES) throw new BadRequestException('File must be under 5 MB');
    if (['ID', 'LICENCE'].includes(b.docType) && b.vehicleId) throw new BadRequestException(`${b.docType} is a personal document, not a vehicle document`);
    if (b.docType === 'RC' && !b.vehicleId) throw new BadRequestException('Select the vehicle this registration certificate belongs to');
    let expiresOn: string | null = null;
    if (EXPIRING_DOCS.includes(b.docType)) {
      if (!futureDate(b.expiresOn)) throw new BadRequestException('Enter the expiry date shown on the document (it must be in the future)');
      expiresOn = b.expiresOn!;
    }
    if (b.vehicleId) {
      const v = await this.pool.query(`SELECT 1 FROM vehicles WHERE id=$1 AND owner_id=$2`, [b.vehicleId, userId]);
      if (!v.rowCount) throw new NotFoundException('Vehicle not found');
    }
    const id = randomUUID();
    const key = `kyc/${userId}/${id}`;
    const put = await this.storage.presignUpload({ key, contentType: b.contentType, maxBytes: MAX_UPLOAD_BYTES });
    await this.pool.query(
      `INSERT INTO documents (id, user_id, vehicle_id, doc_type, storage_key, status, expires_on, content_type, size_bytes)
       VALUES ($1,$2,$3,$4,$5,'NOT_SUBMITTED',$6,$7,$8)`,
      [id, userId, b.vehicleId ?? null, b.docType, key, expiresOn, b.contentType, b.sizeBytes]);
    return { documentId: id, upload: put };
  }

  /** Submit a role for staff review. Nothing is granted here. */
  async submit(userId: string, b: { role: SubmittableRole; vehicleId?: string }) {
    if (!SUBMITTABLE_ROLES.includes(b?.role)) throw new BadRequestException('This role cannot be requested');
    const req = REQUIREMENTS[b.role];

    if (req.vehicle !== 'NONE') {
      if (!b.vehicleId) throw new BadRequestException('Select the vehicle for this role');
      const v = await this.pool.query(`SELECT is_commercial FROM vehicles WHERE id=$1 AND owner_id=$2`, [b.vehicleId, userId]);
      if (!v.rows[0]) throw new NotFoundException('Vehicle not found');
      if (req.vehicle === 'COMMERCIAL' && !v.rows[0].is_commercial) throw new BadRequestException('Taxi requires a commercial vehicle');
      if (req.vehicle === 'PRIVATE' && v.rows[0].is_commercial) throw new BadRequestException('Commercial vehicles cannot be used for private cost-sharing');
    } else {
      const o = await this.pool.query(`SELECT 1 FROM bus_operators WHERE owner_user_id=$1`, [userId]);
      if (!o.rowCount) throw new BadRequestException('Register your company first');
    }

    // Latest upload per required document; must exist in storage, be unexpired and not already rejected.
    const docIds: string[] = [];
    const problems: string[] = [];
    for (const t of req.docs) {
      const vehicleId = isVehicleTied(b.role, t) ? b.vehicleId! : null;
      const q = await this.pool.query(
        `SELECT id, storage_key, status, (expires_on IS NOT NULL AND expires_on <= current_date) AS expired
           FROM documents WHERE user_id=$1 AND doc_type=$2 AND vehicle_id IS NOT DISTINCT FROM $3::uuid
          ORDER BY created_at DESC LIMIT 1`, [userId, t, vehicleId]);
      const d = q.rows[0];
      if (!d) { problems.push(`${t}: not uploaded`); continue; }
      if (d.status === 'REJECTED') { problems.push(`${t}: rejected, upload a new copy`); continue; }
      if (d.status === 'EXPIRED' || d.expired) { problems.push(`${t}: expired, upload a current copy`); continue; }
      if (d.status === 'NOT_SUBMITTED' && !(await this.storage.exists(d.storage_key))) { problems.push(`${t}: file not received, try uploading again`); continue; }
      docIds.push(d.id);
    }
    if (problems.length) throw new BadRequestException({ statusCode: 400, message: 'Documents incomplete', problems });

    return withTransaction(this.pool, async (c) => {
      const cur = await c.query(`SELECT status FROM user_roles WHERE user_id=$1 AND role=$2`, [userId, b.role]);
      if (cur.rows[0]?.status === 'VERIFIED') throw new ConflictException('This role is already verified');
      const open = await c.query(`SELECT 1 FROM verification_requests WHERE user_id=$1 AND role=$2 AND status='PENDING'`, [userId, b.role]);
      if (open.rowCount) throw new ConflictException('You already have a request under review');

      const r = await c.query(
        `INSERT INTO verification_requests (user_id, role, vehicle_id) VALUES ($1,$2,$3) RETURNING id`, [userId, b.role, req.vehicle === 'NONE' ? null : b.vehicleId]);
      const requestId: string = r.rows[0].id;
      for (const id of docIds) await c.query(`INSERT INTO verification_request_documents (request_id, document_id) VALUES ($1,$2)`, [requestId, id]);
      await c.query(`UPDATE documents SET status='PENDING' WHERE id = ANY($1::uuid[]) AND status='NOT_SUBMITTED'`, [docIds]);
      await c.query(
        `INSERT INTO user_roles (user_id, role, status) VALUES ($1,$2,'PENDING')
         ON CONFLICT (user_id, role) DO UPDATE SET status='PENDING' WHERE user_roles.status <> 'VERIFIED'`, [userId, b.role]);
      if (req.vehicle !== 'NONE') await c.query(`UPDATE vehicles SET status='PENDING' WHERE id=$1 AND status <> 'VERIFIED'`, [b.vehicleId]);
      await c.query(
        `INSERT INTO notifications (user_id, kind, title, body)
         SELECT ur.user_id,'VERIFICATION_QUEUE','New verification request','A request is waiting for review'
           FROM user_roles ur WHERE ur.role='VERIFICATION_STAFF' AND ur.status='VERIFIED'`);
      return { requestId, status: 'PENDING', notice: VERIFICATION_NOTICE };
    });
  }
}
