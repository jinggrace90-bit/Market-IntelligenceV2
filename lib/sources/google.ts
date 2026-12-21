import { fetchText } from './http';

/**
 * Google sign-in (OAuth 2.0 authorization-code flow, done on our server so no key reaches the browser).
 * Rule #3: 5s timeout, never throws, null on failure, results carry source + as_of.
 */
export interface GoogleIdentity { sub: string; email: string; source: 'Google'; as_of: string }

export function googleAuthUrl(redirectUri: string, state: string): string | null {
  const id = process.env.GOOGLE_CLIENT_ID;
  if (!id) return null;
  const q = new URLSearchParams({
    client_id: id, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email',
    state, prompt: 'select_account', access_type: 'online',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Trade the one-time code for the signed-in person's identity. */
export async function exchangeGoogleCode(code: string, redirectUri: string): Promise<GoogleIdentity | null> {
  const id = process.env.GOOGLE_CLIENT_ID, secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!id || !secret) return null;
  const text = await fetchText('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
  });
  if (!text) return null;
  try {
    // The id_token comes straight from Google's token endpoint over TLS, so reading its claims is enough (OIDC core §3.1.3.7).
    const idToken = (JSON.parse(text) as { id_token?: string }).id_token;
    const c = JSON.parse(Buffer.from((idToken ?? '').split('.')[1] ?? '', 'base64url').toString('utf8'));
    const okIss = c.iss === 'https://accounts.google.com' || c.iss === 'accounts.google.com';
    if (!okIss || c.aud !== id || typeof c.sub !== 'string' || typeof c.email !== 'string' || c.email_verified !== true) return null;
    if (typeof c.exp !== 'number' || c.exp * 1000 < Date.now()) return null;
    return { sub: c.sub, email: c.email.toLowerCase(), source: 'Google', as_of: new Date().toISOString() };
  } catch {
    return null;
  }
}
