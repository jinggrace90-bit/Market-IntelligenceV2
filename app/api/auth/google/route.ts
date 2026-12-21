import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { googleAuthUrl } from '@/lib/sources/google';
import { authConfigured } from '@/lib/session';

const OAUTH_COOKIE = 'mi_oauth';

/** Step 1 of Google sign-in: remember a random `state` in a short-lived cookie and send the visitor to Google. */
export async function GET(req: NextRequest) {
  if (!authConfigured()) return NextResponse.redirect(new URL('/?login=off', req.nextUrl.origin));
  const state = randomBytes(16).toString('hex');
  const url = googleAuthUrl(`${req.nextUrl.origin}/api/auth/callback`, state);
  if (!url) return NextResponse.redirect(new URL('/?login=off', req.nextUrl.origin));
  const res = NextResponse.redirect(url);
  res.cookies.set(OAUTH_COOKIE, state, { httpOnly: true, secure: req.nextUrl.protocol === 'https:', sameSite: 'lax', path: '/api/auth', maxAge: 600 });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
