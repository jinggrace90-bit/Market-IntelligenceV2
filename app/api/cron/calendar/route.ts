import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/auth';
import { getEconCalendar } from '@/lib/sources/forexfactory';
import { getReleasedValues } from '@/lib/sources/mql5';
import { withActuals } from '@/lib/econActuals';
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
  const [base, released] = await Promise.all([getEconCalendar(), getReleasedValues()]);
  if (!base) return NextResponse.json({ ok: false, error: 'calendar source unreachable' }, { status: 502 });
  const events = released ? withActuals(base, released.rows, released.source) : base; // without it, saved values are kept
  const { removed } = await store.replaceEvents(events);
  return NextResponse.json({ ok: true, events: events.length, removed, actuals: released ? events.filter((e) => e.actual).length : 'source unreachable', store: store.storeMode() });
}
export const GET = run;
export const POST = run;
