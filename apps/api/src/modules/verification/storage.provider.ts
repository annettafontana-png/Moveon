/**
 * Private object storage for identity/vehicle documents.
 * Production: S3 private bucket, server-side encryption (KMS), presigned PUT with a short TTL and a size/content-type
 * condition, presigned GET (minutes) for staff review only. Documents are never public.
 */
export interface StorageProvider {
  presignUpload(p: { key: string; contentType: string; maxBytes: number }): Promise<{ url: string; method: 'PUT'; headers: Record<string, string> }>;
  presignView(key: string, ttlSeconds: number): Promise<string>;
  exists(key: string): Promise<boolean>;
}
export const STORAGE_PROVIDER = 'STORAGE_PROVIDER';

/** Dev stub. Refuses to run in production so fake URLs can never be handed to real users. */
export class DevStorageProvider implements StorageProvider {
  private guard() {
    if (process.env.NODE_ENV === 'production') throw new Error('Storage provider not configured: S3 is required in production');
  }
  async presignUpload(p: { key: string; contentType: string; maxBytes: number }) {
    this.guard();
    return { url: `http://localhost:4566/dev-uploads/${p.key}`, method: 'PUT' as const, headers: { 'Content-Type': p.contentType } };
  }
  async presignView(key: string) {
    this.guard();
    return `http://localhost:4566/dev-uploads/${key}?dev=1`;
  }
  async exists() {
    this.guard();
    return true;
  }
}
