import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/auth';
import { checkAlerts } from '@/lib/alerts';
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

async function job() {
  const q = await getQuotes(ALL_STATIC.map((x) => x.y));
  if (!q) return NextResponse.json({ ok: false, error: 'Yahoo unreachable' }, { status: 502 });
  const rows = ALL_STATIC.filter((x) => q[x.y]).map((x) => ({ ...q[x.y], symbol: x.id, yahoo_symbol: x.y }));
  await store.upsertQuotes(rows);
  // Alerts must never make the quote refresh fail: report their problems instead of throwing.
  let alerts: Awaited<ReturnType<typeof checkAlerts>> | { error: string };
  try { alerts = await checkAlerts(q); } catch (e) { console.error('[cron/quotes] alerts failed:', (e as Error).message); alerts = { error: (e as Error).message }; }
  return NextResponse.json({ ok: true, saved: rows.length, store: store.storeMode(), alerts });
}
export const GET = run;
export const POST = run;
