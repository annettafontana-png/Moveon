import { createHmac, timingSafeEqual } from 'crypto';

export interface JwtPayload { sub: string; roles: string[]; iat: number; exp: number }

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s === 'change-me') {
    if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET must be set in production');
    return 'dev-only-insecure-secret';
  }
  return s;
}

export function signJwt(sub: string, roles: string[], ttlSeconds = 60 * 60 * 24 * 7): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64(JSON.stringify({ sub, roles, iat: now, exp: now + ttlSeconds }));
  const sig = createHmac('sha256', secret()).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, b, s] = parts;
  const expected = createHmac('sha256', secret()).update(`${h}.${b}`).digest();
  const given = Buffer.from(s, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(b, 'base64url').toString()) as JwtPayload;
    if (p.exp < Math.floor(Date.now() / 1000)) return null;
    return p;
  } catch { return null; }
}
