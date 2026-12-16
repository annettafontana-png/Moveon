import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../../db/db.module';
import { withTransaction } from '../../db/tx';
import { STORAGE_PROVIDER, StorageProvider } from './storage.provider';
import { REQUIREMENTS, SubmittableRole } from './verification.rules';

const VIEW_TTL_SECONDS = 300;

/**
 * Staff review. Rules enforced here:
 *  - a reviewer can never review their own documents/request
 *  - a request can be VERIFIED only when every required document was individually VERIFIED and is unexpired
 *  - rejections need a written reason so the applicant can fix the problem
 *  - every decision is audit-logged
 */
@Injectable()
export class VerificationAdminService {
  constructor(@Inject(PG_POOL) private pool: Pool, @Inject(STORAGE_PROVIDER) private storage: StorageProvider) {}

  async list(status = 'PENDING') {
    const { rows } = await this.pool.query(
      `SELECT r.id, r.role, r.status, r.created_at, v.registration_number,
              (SELECT count(*) FROM verification_request_documents l WHERE l.request_id=r.id)::int AS documents
         FROM verification_requests r LEFT JOIN vehicles v ON v.id=r.vehicle_id
        WHERE r.status = $1::verification_status ORDER BY r.created_at ASC LIMIT 100`, [status]);
    return rows;
  }

  async detail(id: string) {
    const r = await this.pool.query(
      `SELECT r.id, r.user_id, r.role, r.status, r.decision_note, r.created_at, u.full_name, u.phone,
              v.registration_number, v.vehicle_type, v.is_commercial, v.seats
         FROM verification_requests r JOIN users u ON u.id=r.user_id LEFT JOIN vehicles v ON v.id=r.vehicle_id WHERE r.id=$1`, [id]);
    if (!r.rows[0]) throw new NotFoundException('Request not found');
    const d = await this.pool.query(
      `SELECT d.id, d.doc_type, d.status, d.expires_on, d.reject_reason, d.storage_key, d.content_type
         FROM verification_request_documents l JOIN documents d ON d.id=l.document_id WHERE l.request_id=$1 ORDER BY d.doc_type`, [id]);
    const documents = [];
    for (const x of d.rows)
      documents.push({ id: x.id, docType: x.doc_type, status: x.status, expiresOn: x.expires_on, rejectReason: x.reject_reason, contentType: x.content_type,
        viewUrl: await this.storage.presignView(x.storage_key, VIEW_TTL_SECONDS) });
    return { request: r.rows[0], documents, viewUrlValidSeconds: VIEW_TTL_SECONDS };
  }

  async reviewDocument(staffId: string, docId: string, body: { decision: 'VERIFIED' | 'REJECTED'; reason?: string }) {
    const decision = body?.decision;
    if (decision !== 'VERIFIED' && decision !== 'REJECTED') throw new BadRequestException('decision must be VERIFIED or REJECTED');
    const reason = (body.reason ?? '').trim();
    if (decision === 'REJECTED' && (reason.length < 10 || reason.length > 500)) throw new BadRequestException('Explain what is wrong with the document (10-500 characters)');

    return withTransaction(this.pool, async (c) => {
      const q = await c.query(
        `SELECT id, user_id, status, (expires_on IS NOT NULL AND expires_on <= current_date) AS expired FROM documents WHERE id=$1 FOR UPDATE`, [docId]);
      const d = q.rows[0];
      if (!d) throw new NotFoundException('Document not found');
      if (d.user_id === staffId) throw new ForbiddenException('You cannot review your own documents');
      if (d.status !== 'PENDING') throw new ConflictException('Only documents awaiting review can be reviewed');
      if (decision === 'VERIFIED' && d.expired) throw new ConflictException('This document has expired');
      await c.query(`UPDATE documents SET status=$2::verification_status, reviewed_by=$3, reviewed_at=now(), reject_reason=$4 WHERE id=$1`,
        [docId, decision, staffId, decision === 'REJECTED' ? reason : null]);
      await c.query(`INSERT INTO audit_logs (actor_id, action, entity, entity_id, before, after) VALUES ($1,'DOCUMENT_REVIEWED','document',$2,$3,$4)`,
        [staffId, docId, JSON.stringify({ status: 'PENDING' }), JSON.stringify({ status: decision, reason: reason || null })]);
      return { status: decision };
    });
  }

  async decide(staffId: string, requestId: string, body: { decision: 'VERIFIED' | 'REJECTED'; note?: string }) {
    const decision = body?.decision;
    if (decision !== 'VERIFIED' && decision !== 'REJECTED') throw new BadRequestException('decision must be VERIFIED or REJECTED');
    const note = (body.note ?? '').trim();
    if (note.length > 1000) throw new BadRequestException('Note too long');
    if (decision === 'REJECTED' && note.length < 10) throw new BadRequestException('Explain the rejection (at least 10 characters) so the applicant can fix it');

    return withTransaction(this.pool, async (c) => {
      const q = await c.query(`SELECT id, user_id, role, vehicle_id, status FROM verification_requests WHERE id=$1 FOR UPDATE`, [requestId]);
      const r = q.rows[0];
      if (!r) throw new NotFoundException('Request not found');
      if (r.status !== 'PENDING') throw new ConflictException('This request was already decided');
      if (r.user_id === staffId) throw new ForbiddenException('You cannot review your own verification');
      const role = r.role as SubmittableRole;

      if (decision === 'VERIFIED') {
        const d = await c.query(
          `SELECT d.doc_type, d.status, (d.expires_on IS NOT NULL AND d.expires_on <= current_date) AS expired
             FROM verification_request_documents l JOIN documents d ON d.id=l.document_id WHERE l.request_id=$1`, [requestId]);
        const have = new Set(d.rows.filter((x) => x.status === 'VERIFIED' && !x.expired).map((x) => x.doc_type));
        const missing = REQUIREMENTS[role].docs.filter((t) => !have.has(t));
        if (missing.length) throw new ConflictException(`Every required document must be individually verified and unexpired first (outstanding: ${missing.join(', ')})`);
      }

      await c.query(`UPDATE verification_requests SET status=$2::verification_status, reviewed_by=$3, reviewed_at=now(), decision_note=$4 WHERE id=$1`,
        [requestId, decision, staffId, note || null]);
      await c.query(
        `UPDATE user_roles SET status=$3::verification_status, granted_at = CASE WHEN $3 = 'VERIFIED' THEN now() ELSE granted_at END
          WHERE user_id=$1 AND role=$2`, [r.user_id, r.role, decision]);
      if (r.vehicle_id)
        await c.query(`UPDATE vehicles SET status=$2::verification_status WHERE id=$1 AND status='PENDING'`, [r.vehicle_id, decision]);
      if (role === 'BUS_OPERATOR')
        await c.query(`UPDATE bus_operators SET status=$2::verification_status WHERE owner_user_id=$1 AND status='PENDING'`, [r.user_id, decision]);

      await c.query(`INSERT INTO audit_logs (actor_id, action, entity, entity_id, before, after) VALUES ($1,'VERIFICATION_DECISION','verification_request',$2,$3,$4)`,
        [staffId, requestId, JSON.stringify({ status: 'PENDING' }), JSON.stringify({ status: decision, role, note: note || null })]);
      await c.query(`INSERT INTO notifications (user_id, kind, title, body) VALUES ($1,'VERIFICATION',$2,$3)`, [
        r.user_id,
        decision === 'VERIFIED' ? 'Verification approved' : 'Verification needs attention',
        decision === 'VERIFIED'
          ? 'Your documents were approved. Sign in again to start publishing.'
          : `Your request was not approved: ${note}. You can upload corrected documents and submit again.`,
      ]);
      return { status: decision };
    });
  }

  /**
   * Daily job (scheduler/SQS later). Verified documents past their expiry date become EXPIRED and every role that
   * depends on that document type is suspended (EXPIRED) until new documents are reviewed. Conservative on purpose.
   * Already-scheduled listings stay, but the publisher no longer counts as verified in search and cannot publish more.
   */
  async expireDocuments(adminId: string) {
    return withTransaction(this.pool, async (c) => {
      const ex = await c.query(
        `UPDATE documents SET status='EXPIRED' WHERE status='VERIFIED' AND expires_on IS NOT NULL AND expires_on < current_date
         RETURNING id, user_id, vehicle_id, doc_type`);
      const suspended = new Set<string>();
      for (const d of ex.rows) {
        const roles = (Object.keys(REQUIREMENTS) as SubmittableRole[]).filter((r) => REQUIREMENTS[r].docs.includes(d.doc_type));
        if (roles.length) {
          const u = await c.query(`UPDATE user_roles SET status='EXPIRED' WHERE user_id=$1 AND role = ANY($2::role_type[]) AND status='VERIFIED' RETURNING role`, [d.user_id, roles]);
          for (const x of u.rows) suspended.add(`${d.user_id}:${x.role}`);
        }
        if (d.vehicle_id) await c.query(`UPDATE vehicles SET status='EXPIRED' WHERE id=$1 AND status='VERIFIED'`, [d.vehicle_id]);
        await c.query(`INSERT INTO notifications (user_id, kind, title, body) VALUES ($1,'VERIFICATION','Document expired',$2)`,
          [d.user_id, `Your ${d.doc_type} has expired. Upload a current copy to keep publishing.`]);
      }
      await c.query(`INSERT INTO audit_logs (actor_id, action, entity, entity_id, after) VALUES ($1,'DOCUMENTS_EXPIRED','document','batch',$2)`,
        [adminId, JSON.stringify({ documentsExpired: ex.rowCount, rolesSuspended: suspended.size })]);
      return { documentsExpired: ex.rowCount ?? 0, rolesSuspended: suspended.size };
    });
  }
}
