import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/auth';
import { getEconCalendar } from '@/lib/sources/forexfactory';
import { getReleasedValues } from '@/lib/sources/mql5';
import { getBlsSeries } from '@/lib/sources/bls';
import { withActuals } from '@/lib/econActuals';
import { awaitingBls, blsIds, blsValue, withBls } from '@/lib/blsActuals';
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

/** Official results from BLS for US events of the last days. Skipped when nothing is waiting: BLS allows 25 requests a day. */
async function official(now: number) {
  const waiting = awaitingBls(await store.getEvents(new Date(now - 8 * 86400000).toISOString(), new Date(now).toISOString()), now);
  const fresh = waiting.some((e) => now - Date.parse(e.ts) < 2 * 86400000);
  if (!waiting.length || (!fresh && new Date(now).getUTCHours() % 6)) return { waiting: waiting.length, saved: 0 };
  const data = await getBlsSeries(blsIds(waiting), new Date(now));
  if (!data) return { waiting: waiting.length, saved: 0, error: 'BLS unreachable or daily limit reached' };
  let saved = 0;
  for (const e of waiting) {
    const actual = blsValue(e, data.series);
    if (actual) { await store.setEventActual(withBls(e, actual)); saved++; }
  }
  return { waiting: waiting.length, saved };
}

async function job() {
  const [base, released] = await Promise.all([getEconCalendar(), getReleasedValues()]);
  if (!base) return NextResponse.json({ ok: false, error: 'calendar source unreachable' }, { status: 502 });
  const events = released ? withActuals(base, released.rows, released.source) : base; // without it, saved values are kept
  const { removed } = await store.replaceEvents(events);
  const bls = await official(Date.now());
  return NextResponse.json({ ok: true, events: events.length, removed, actuals: released ? events.filter((e) => e.actual).length : 'source unreachable', bls, store: store.storeMode() });
}
export const GET = run;
export const POST = run;
