import { createHash, randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { sameOrigin, sessionUser } from '@/lib/session';
import { telegramConfigured, telegramDeepLink } from '@/lib/sources/telegram';
import * as store from '@/lib/store';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/** Start linking: returns a t.me deep link carrying a one-time token (valid 15 minutes). Only its hash is stored. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403, headers: NO_STORE });
  const u = await sessionUser(req);
  if (!u) return NextResponse.json({ error: 'sign in first' }, { status: 401, headers: NO_STORE });
  if (!telegramConfigured()) return NextResponse.json({ error: 'Telegram is not set up on this site.' }, { status: 503, headers: NO_STORE });
  const token = randomBytes(24).toString('base64url');
  const url = telegramDeepLink(token);
  if (!url) return NextResponse.json({ error: 'Telegram is not set up on this site.' }, { status: 503, headers: NO_STORE });
  try {
    await store.setTelegramLink(u.id, createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 15 * 60_000).toISOString());
    return NextResponse.json({ url }, { headers: NO_STORE });
  } catch (e) {
    console.error('[telegram] link failed:', (e as Error).message);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500, headers: NO_STORE });
  }
}

export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403, headers: NO_STORE });
  const u = await sessionUser(req);
  if (!u) return NextResponse.json({ error: 'sign in first' }, { status: 401, headers: NO_STORE });
  try {
    await store.clearTelegram(u.id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    console.error('[telegram] unlink failed:', (e as Error).message);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500, headers: NO_STORE });
  }
}
