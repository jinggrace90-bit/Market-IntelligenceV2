/**
 * Telegram Bot API (free). Used by the alert cron job and the bot's webhook reply — never by page rendering.
 * Rule #3: 5s timeout, never throws, result carries source + as_of. Failures are not a bare null here:
 * the caller must know why, or it would retry people who blocked the bot and drop messages that only timed out.
 * The bot token is read from the server environment only and never logged.
 */
export type TelegramOutcome =
  | 'sent'
  | 'retry' // timeout, network, 429, 5xx, bad bot token. After a timeout the message may still have arrived.
  | 'blocked' // the person blocked the bot or the chat is gone
  | 'rejected'; // Telegram refuses this message; sending it again cannot help
export interface TelegramResult { outcome: TelegramOutcome; retryAfterSec?: number; error?: string; source: 'Telegram'; as_of: string }

const base = () => process.env.TELEGRAM_API_BASE || 'https://api.telegram.org'; // override only for local tests

export function telegramConfigured(): boolean {
  return !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME && process.env.TELEGRAM_WEBHOOK_SECRET);
}

export function telegramDeepLink(token: string): string | null {
  const u = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, '');
  return u && /^[A-Za-z0-9_]{3,64}$/.test(u) ? `https://t.me/${u}?start=${token}` : null;
}

export async function sendTelegram(chatId: number, text: string): Promise<TelegramResult> {
  const result = (outcome: TelegramOutcome, extra: Partial<TelegramResult> = {}): TelegramResult => ({ outcome, ...extra, source: 'Telegram', as_of: new Date().toISOString() });
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return result('retry', { error: 'no bot token' });
  try {
    const res = await fetch(`${base()}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) return result('sent');
    const body = (await res.json().catch(() => null)) as { description?: string; parameters?: { retry_after?: number } } | null;
    const error = `HTTP ${res.status} ${body?.description ?? ''}`.trim().slice(0, 120);
    if (res.status === 403 || (res.status === 400 && /chat not found|user is deactivated|PEER_ID_INVALID/i.test(error))) return result('blocked', { error });
    if (res.status === 400) return result('rejected', { error });
    return result('retry', { error, retryAfterSec: Number(body?.parameters?.retry_after) || undefined });
  } catch (e) {
    return result('retry', { error: (e as Error).name === 'TimeoutError' ? 'timeout' : 'network' }); // never include the URL: it holds the token
  }
}
