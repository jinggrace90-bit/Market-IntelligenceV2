import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { exchangeGoogleCode } from '@/lib/sources/google';
import { authConfigured, SESSION_COOKIE, SESSION_DAYS, signSession } from '@/lib/session';
import * as store from '@/lib/store';

const OAUTH_COOKIE = 'mi_oauth'; // set by ../google/route.ts (a route file may only export handlers, so the name is repeated)

function done(req: NextRequest, to: string) {
  const res = NextResponse.redirect(new URL(to, req.nextUrl.origin));
  res.cookies.set(OAUTH_COOKIE, '', { path: '/api/auth', maxAge: 0 });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

/** Step 2: Google sends the visitor back here with ?code&state. Check state, fetch identity, start our own session. */
export async function GET(req: NextRequest) {
  if (!authConfigured()) return done(req, '/?login=off');
  const state = req.nextUrl.searchParams.get('state') ?? '';
  const code = req.nextUrl.searchParams.get('code') ?? '';
  const mine = req.cookies.get(OAUTH_COOKIE)?.value ?? '';
  const a = Buffer.from(state), b = Buffer.from(mine);
  if (!code || !mine || a.length !== b.length || !timingSafeEqual(a, b)) return done(req, '/?login=failed'); // includes "user pressed Cancel"

  const who = await exchangeGoogleCode(code, `${req.nextUrl.origin}/api/auth/callback`);
  if (!who) return done(req, '/?login=failed');
  try {
    const user = await store.upsertUser(who.sub, who.email);
    const token = signSession(user.id);
    if (!token) return done(req, '/?login=failed');
    const res = done(req, '/?login=ok');
    res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: req.nextUrl.protocol === 'https:', sameSite: 'lax', path: '/', maxAge: SESSION_DAYS * 86400 });
    return res;
  } catch (e) {
    console.error('[auth] sign-in failed:', (e as Error).message);
    return done(req, '/?login=failed');
  }
}
