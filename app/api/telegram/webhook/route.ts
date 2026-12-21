import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { sendTelegram } from '@/lib/sources/telegram';
import * as store from '@/lib/store';

/**
 * Telegram calls this when someone messages the bot. Only requests carrying our secret header are accepted
 * (set once with scripts/telegram-webhook.mjs). The only thing it does: `/start <token>` links that chat to the account.
 * Always answers 200 so Telegram never retries or reveals which tokens exist.
 */
export async function POST(req: NextRequest) {
  const want = process.env.TELEGRAM_WEBHOOK_SECRET ?? '';
  const got = req.headers.get('x-telegram-bot-api-secret-token') ?? '';
  const a = Buffer.from(got), b = Buffer.from(want);
  if (!want || a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  try {
    const m = (await req.json())?.message;
    const chatId: unknown = m?.chat?.id;
    const text: unknown = m?.text;
    if (m?.chat?.type !== 'private' || typeof chatId !== 'number' || typeof text !== 'string') return NextResponse.json({ ok: true });
    const token = /^\/start(?:@\w+)?\s+([A-Za-z0-9_-]{20,64})\s*$/.exec(text)?.[1];
    if (!token) {
      await sendTelegram(chatId, 'To get price alerts here, open Market Intelligence → Alerts → Connect Telegram.');
      return NextResponse.json({ ok: true });
    }
    const user = await store.consumeTelegramLink(createHash('sha256').update(token).digest('hex'), chatId);
    await sendTelegram(chatId, user
      ? `Connected. Price alerts for ${user.email} will arrive in this chat. They are checked every 5 minutes.`
      : 'This link has expired or was already used. Open Alerts → Connect Telegram again to get a new one.');
  } catch (e) {
    console.error('[telegram] webhook failed:', (e as Error).message);
  }
  return NextResponse.json({ ok: true });
}
