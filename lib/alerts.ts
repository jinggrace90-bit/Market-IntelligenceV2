import { ALL_STATIC } from './instruments';
import { sendTelegram } from './sources/telegram';
import { getQuotes } from './sources/yahoo';
import * as store from './store';
import type { Quote } from './types';

export const MAX_ALERTS_PER_USER = 20;

// Delivery is at-least-once: a rare duplicate is better than a lost alert.
export const MAX_ATTEMPTS = 4;
const GIVE_UP_MS = 30 * 60_000; // an older price alert would mislead
const LEASE_MS = 2 * 60_000; // longer than a cron run can live, so a send still reserved after this was cut off
const RETRY_MS = 60_000;
const SENDS_AT_ONCE = 10;
const BATCH_MS = 400; // at most 25 messages/s; Telegram allows about 30
const CLAIM_BUDGET_MS = 20_000; // of the 60s the cron route may run
const SEND_BUDGET_MS = 40_000; // no new batch after this: the last one needs up to 5s plus database writes

const num = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 4 });

type Fired = Pick<store.AlertRow, 'sym' | 'cond' | 'val' | 'triggered_price' | 'triggered_asof' | 'attempts'>;

/** Always quotes the price that triggered the alert, also on a retry minutes later. */
export function alertMessage(a: Fired): string {
  const delayed = ALL_STATIC.find((x) => x.id === a.sym)?.delayed;
  return [
    a.attempts > 0 ? '(Sent again: the first try may not have arrived. You may see this twice.)' : null,
    `🔔 ${a.sym} is ${a.cond === 'above' ? 'above' : 'below'} ${num(a.val)}`,
    `${a.attempts > 0 ? 'Price then' : 'Now'} ${num(a.triggered_price ?? NaN)} · Yahoo Finance · quote time ${new Date(a.triggered_asof ?? NaN).toISOString().replace('T', ' ').slice(0, 16)} UTC`,
    delayed ? 'Futures/FX quote: about 10 minutes delayed.' : null,
    'Prices are checked every 5 minutes, so this can lag the real move.',
  ].filter(Boolean).join('\n');
}

async function inBatches<T>(items: T[], stopAt: number, gapMs: number, fn: (x: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += SENDS_AT_ONCE) {
    if (Date.now() >= stopAt) return; // the rest waits for the next run
    const t = Date.now();
    await Promise.all(items.slice(i, i + SENDS_AT_ONCE).map((x) => fn(x).catch((e) => console.error('[alerts]', (e as Error).message))));
    const rest = gapMs - (Date.now() - t);
    if (rest > 0 && i + SENDS_AT_ONCE < items.length) await new Promise((r) => setTimeout(r, rest));
  }
}

/** Fires each matching alert once. `known` holds the quotes the cron job just fetched, keyed by Yahoo symbol. */
export async function checkAlerts(known: Record<string, Quote>, startedAt = Date.now()): Promise<{ active: number; fired: number; skipped: number }> {
  const active = await store.listActiveAlerts();
  const out = { active: active.length, fired: 0, skipped: 0 };
  if (!active.length) return out;

  // Symbols the user added themselves are not in the cron's fixed list: price them in one extra batch.
  const prices: Record<string, Quote> = { ...known };
  const missing = [...new Set(active.map((a) => a.y).filter((y) => !prices[y]))];
  if (missing.length) Object.assign(prices, (await getQuotes(missing)) ?? {});

  const hits = active.filter((a) => {
    const q = prices[a.y];
    if (!q) { out.skipped++; return false; }
    return a.cond === 'above' ? q.price >= a.val : q.price <= a.val;
  });
  await inBatches(hits, startedAt + CLAIM_BUDGET_MS, 0, async (a) => {
    if (await store.claimAlert(a.id, prices[a.y].price, prices[a.y].asOf, a.chat_id != null)) out.fired++;
  });
  return out;
}

/** Sends every message that is due. Runs even when prices could not be fetched, so retries do not depend on Yahoo. */
export async function deliverAlerts(startedAt = Date.now()): Promise<{ sent: number; retry: number; blocked: number; failed: number }> {
  const out = { sent: 0, retry: 0, blocked: 0, failed: 0 };
  const due = await store.listDueDeliveries(500);
  await inBatches(due, startedAt + SEND_BUDGET_MS, BATCH_MS, async (a) => {
    const n = a.attempts;
    if (a.chat_id == null) { await store.updateDelivery(a.id, n, { delivery: 'none', next_attempt_at: null }); return; } // disconnected since
    const expires = Date.parse(a.triggered_at!) + GIVE_UP_MS;
    const giveUp = (attempts: number) => store.updateDelivery(a.id, attempts, { delivery: 'failed', notified: false, next_attempt_at: null });
    if (n >= MAX_ATTEMPTS || Date.now() >= expires) { if (await giveUp(n)) out.failed++; return; }

    // Reserve before sending. If this run dies, the reservation runs out and a later run tries again.
    if (!(await store.updateDelivery(a.id, n, { attempts: n + 1, next_attempt_at: new Date(Date.now() + LEASE_MS).toISOString() }))) return;
    const r = await sendTelegram(a.chat_id, alertMessage(a));
    if (r.outcome !== 'sent') console.error(`[alerts] Telegram ${r.outcome} (try ${n + 1}): ${r.error}`);

    if (r.outcome === 'sent') { await store.updateDelivery(a.id, n + 1, { delivery: 'sent', notified: true, next_attempt_at: null }); out.sent++; return; }
    if (r.outcome === 'blocked') { await store.updateDelivery(a.id, n + 1, { delivery: 'blocked', notified: false, next_attempt_at: null }); out.blocked++; return; }
    const next = Date.now() + Math.max(RETRY_MS, (r.retryAfterSec ?? 0) * 1000);
    if (r.outcome === 'rejected' || n + 1 >= MAX_ATTEMPTS || next >= expires) { await giveUp(n + 1); out.failed++; return; }
    await store.updateDelivery(a.id, n + 1, { next_attempt_at: new Date(next).toISOString() });
    out.retry++;
  });
  return out;
}
