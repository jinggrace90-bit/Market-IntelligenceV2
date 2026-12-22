import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import * as store from './store';

/**
 * Stateless login session: a signed, httpOnly cookie holding only the user id and an expiry.
 * SESSION_SECRET stays on the server (CLAUDE.md #4).
 */
export const SESSION_COOKIE = 'mi_session';
export const SESSION_DAYS = 30;

function secret(): string | null {
  const s = process.env.SESSION_SECRET;
  return s && s.length >= 32 ? s : null;
}

/** Login needs Google credentials and a session secret; without them the site simply stays in no-account mode. */
export function authConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && secret());
}

/** Names (never values) of the login settings that are missing or unusable, so a misconfiguration is easy to spot. */
export function authMissing(): string[] {
  const out: string[] = [];
  if (!process.env.GOOGLE_CLIENT_ID) out.push('GOOGLE_CLIENT_ID');
  if (!process.env.GOOGLE_CLIENT_SECRET) out.push('GOOGLE_CLIENT_SECRET');
  if (!process.env.SESSION_SECRET) out.push('SESSION_SECRET');
  else if (!secret()) out.push('SESSION_SECRET (set, but shorter than 32 characters)');
  return out;
}

const mac = (key: string, body: string) => createHmac('sha256', key).update(body).digest('base64url');

export function signSession(uid: string, nowMs = Date.now()): string | null {
  const key = secret();
  if (!key) return null;
  const body = Buffer.from(JSON.stringify({ uid, exp: Math.floor(nowMs / 1000) + SESSION_DAYS * 86400 })).toString('base64url');
  return `${body}.${mac(key, body)}`;
}

export function verifySession(value: string | undefined, nowMs = Date.now()): string | null {
  const key = secret();
  if (!key || !value) return null;
  const [body, sig] = value.split('.');
  if (!body || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(mac(key, body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return typeof p.uid === 'string' && typeof p.exp === 'number' && p.exp * 1000 > nowMs ? p.uid : null;
  } catch {
    return null;
  }
}

export async function sessionUser(req: NextRequest): Promise<store.UserRow | null> {
  const uid = verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!uid) return null;
  try { return await store.getUser(uid); } catch { return null; }
}

/** Extra CSRF guard for cookie-authenticated writes (on top of SameSite=Lax): the Origin header, when sent, must be us. */
export function sameOrigin(req: NextRequest): boolean {
  const o = req.headers.get('origin');
  return !o || o === req.nextUrl.origin;
}
