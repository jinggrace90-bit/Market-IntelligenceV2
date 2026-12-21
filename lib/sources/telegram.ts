/**
 * Telegram Bot API (free). Used by the alert cron job and the bot's webhook reply — never by page rendering.
 * Rule #3: 5s timeout, never throws, null on failure, result carries source + as_of.
 * The bot token is read from the server environment only and never logged.
 */
export interface TelegramSent { source: 'Telegram'; as_of: string }

const base = () => process.env.TELEGRAM_API_BASE || 'https://api.telegram.org'; // override only for local tests

export function telegramConfigured(): boolean {
  return !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME && process.env.TELEGRAM_WEBHOOK_SECRET);
}

export function telegramDeepLink(token: string): string | null {
  const u = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, '');
  return u && /^[A-Za-z0-9_]{3,64}$/.test(u) ? `https://t.me/${u}?start=${token}` : null;
}

export async function sendTelegram(chatId: number, text: string): Promise<TelegramSent | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch(`${base()}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? { source: 'Telegram', as_of: new Date().toISOString() } : null;
  } catch {
    return null;
  }
}
