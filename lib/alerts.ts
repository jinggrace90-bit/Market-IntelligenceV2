import { ALL_STATIC } from './instruments';
import { sendTelegram } from './sources/telegram';
import { getQuotes } from './sources/yahoo';
import * as store from './store';
import type { Quote } from './types';

export const MAX_ALERTS_PER_USER = 20;
const MAX_FIRES_PER_RUN = 40; // keeps one cron run well inside its 60s budget; leftovers fire on the next run

const num = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 4 });

export function alertMessage(a: { sym: string; cond: 'above' | 'below'; val: number }, price: number, q: Quote): string {
  const delayed = ALL_STATIC.find((x) => x.id === a.sym)?.delayed;
  return [
    `🔔 ${a.sym} is ${a.cond === 'above' ? 'above' : 'below'} ${num(a.val)}`,
    `Now ${num(price)} · ${q.source} · quote time ${q.asOf.replace('T', ' ').slice(0, 16)} UTC`,
    delayed ? 'Futures/FX quote: about 10 minutes delayed.' : null,
    'Prices are checked every 5 minutes, so this can lag the real move.',
  ].filter(Boolean).join('\n');
}

/**
 * Called by the quotes cron job with the quotes it just fetched (keyed by Yahoo symbol).
 * Fires each alert once, then tells its owner on Telegram if they linked it.
 */
export async function checkAlerts(known: Record<string, Quote>): Promise<{ active: number; fired: number; sent: number; skipped: number }> {
  const active = await store.listActiveAlerts();
  const out = { active: active.length, fired: 0, sent: 0, skipped: 0 };
  if (!active.length) return out;

  // Symbols the user added themselves are not in the cron's fixed list: price them in one extra batch.
  const prices: Record<string, Quote> = { ...known };
  const missing = [...new Set(active.map((a) => a.y).filter((y) => !prices[y]))];
  if (missing.length) Object.assign(prices, (await getQuotes(missing)) ?? {});

  for (const a of active) {
    const q = prices[a.y];
    if (!q) { out.skipped++; continue; }
    const hit = a.cond === 'above' ? q.price >= a.val : q.price <= a.val;
    if (!hit) continue;
    if (out.fired >= MAX_FIRES_PER_RUN) { out.skipped++; continue; }
    if (!(await store.claimAlert(a.id, q.price, q.asOf))) continue; // another run got it first
    out.fired++;
    if (a.chat_id == null) continue;
    const ok = !!(await sendTelegram(a.chat_id, alertMessage(a, q.price, q)));
    await store.setAlertNotified(a.id, ok);
    if (ok) out.sent++;
  }
  return out;
}
