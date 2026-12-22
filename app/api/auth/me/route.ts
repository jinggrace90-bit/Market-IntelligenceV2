import { NextRequest, NextResponse } from 'next/server';
import { authConfigured, authMissing, sessionUser } from '@/lib/session';
import { telegramConfigured } from '@/lib/sources/telegram';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/** Who is signed in (if anyone) and what the account can do. Reads only our own cookie + database. */
export async function GET(req: NextRequest) {
  const enabled = authConfigured();
  const u = enabled ? await sessionUser(req) : null;
  return NextResponse.json(
    { enabled, ...(enabled ? {} : { missing: authMissing() }), telegramEnabled: telegramConfigured(), user: u ? { email: u.email, telegram: u.telegram_chat_id != null } : null },
    { headers: NO_STORE },
  );
}
