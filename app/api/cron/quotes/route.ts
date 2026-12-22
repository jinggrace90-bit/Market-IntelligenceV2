import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/auth';
import { checkAlerts, deliverAlerts } from '@/lib/alerts';
import { ALL_STATIC } from '@/lib/instruments';
import { getQuotes } from '@/lib/sources/yahoo';
import * as store from '@/lib/store';

export const maxDuration = 60;

async function run(req: Request) {
  if (!isCronAuthorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    return await job();
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

// Alerts must never make the quote refresh fail: report their problems instead of throwing.
async function safely<T>(what: string, fn: () => Promise<T>): Promise<T | { error: string }> {
  try { return await fn(); } catch (e) { console.error(`[cron/quotes] ${what} failed:`, (e as Error).message); return { error: (e as Error).message }; }
}

async function job() {
  const startedAt = Date.now();
  const q = await getQuotes(ALL_STATIC.map((x) => x.y));
  if (!q) {
    const delivery = await safely('delivery', () => deliverAlerts(startedAt)); // messages already queued do not need prices
    return NextResponse.json({ ok: false, error: 'Yahoo unreachable', delivery }, { status: 502 });
  }
  const rows = ALL_STATIC.filter((x) => q[x.y]).map((x) => ({ ...q[x.y], symbol: x.id, yahoo_symbol: x.y }));
  await store.upsertQuotes(rows);
  const alerts = await safely('alerts', () => checkAlerts(q, startedAt));
  const delivery = await safely('delivery', () => deliverAlerts(startedAt));
  return NextResponse.json({ ok: true, saved: rows.length, store: store.storeMode(), alerts, delivery });
}
export const GET = run;
export const POST = run;
