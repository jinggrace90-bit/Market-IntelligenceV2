import type { ChartPoint, EconEvent } from './types';

/** Pure calculations and storage for the "read this chart" section. No network, no database. */

export function dayKey(ts: number, tz: string | null): string {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz ?? 'America/New_York' }).format(ts); } catch { return new Date(ts).toISOString().slice(0, 10); }
}

/** Move of a yield in basis points: 4.000 -> 4.031 is 3.1. */
export const bp = (from: number, to: number) => (to - from) * 100;

export interface Series { points: ChartPoint[]; tz: string | null }
export interface Window { from: number; to: number; a: [number, number]; b: [number, number] } // a/b: [first, last] close

/** Intraday points from the US regular session only. A few thin after-hours trades can move a bond ETF's last price of the day. */
export function regularHours(s: Series): Series {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: s.tz ?? 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return { ...s, points: s.points.filter((p) => { const t = f.format(p[0]); return t >= '09:30' && t < '16:00'; }) };
}

/** First and last closes of both series inside the time span they share, so neither covers extra days. */
export function commonWindow(a: Series, b: Series): Window | null {
  if (a.points.length < 2 || b.points.length < 2) return null;
  const days = (s: Series) => new Map(s.points.map((p) => [dayKey(p[0], s.tz), p])); // last point of each day
  const da = days(a), db = days(b);
  const shared = [...da.keys()].filter((d) => db.has(d)).sort();
  if (shared.length < 2) return null;
  const f = shared[0], l = shared[shared.length - 1];
  return { from: da.get(f)![0], to: Math.max(da.get(l)![0], db.get(l)![0]), a: [da.get(f)![1], da.get(l)![1]], b: [db.get(f)![1], db.get(l)![1]] };
}

export interface DayMove { day: string; a: number; b: number; same: boolean } // a: bp, b: %

/** Daily moves on the first `n` finished trading days after `afterDay`, on days both markets traded. */
export function movesAfter(y: Series, idx: Series, afterDay: string, today: string, n = 5): DayMove[] {
  const days = (s: Series) => new Map(s.points.map((p) => [dayKey(p[0], s.tz), p[1]]));
  const da = days(y), db = days(idx);
  const shared = [...da.keys()].filter((d) => db.has(d) && d < today).sort(); // today's bar is still moving
  const out: DayMove[] = [];
  for (let i = 1; i < shared.length && out.length < n; i++) {
    if (shared[i] <= afterDay) continue;
    const a = bp(da.get(shared[i - 1])!, da.get(shared[i])!);
    const b = (db.get(shared[i])! / db.get(shared[i - 1])! - 1) * 100;
    out.push({ day: shared[i], a, b, same: Math.abs(a) > 1e-6 && Math.abs(b) > 1e-6 && a > 0 === b > 0 });
  }
  return out;
}

/** Released US events of medium or high importance inside a window, most important and latest first. */
export function eventsIn(events: EconEvent[], from: number, to: number, max = 4): EconEvent[] {
  return events
    .filter((e) => { const t = Date.parse(e.ts); return e.country === 'US' && e.impact >= 2 && t >= from && t <= to; })
    .sort((x, z) => z.impact - x.impact || z.ts.localeCompare(x.ts))
    .slice(0, max);
}

/** Upcoming US releases and Fed events that often change what traders expect from the next Fed meeting. */
const RATE_EVENT = /\b(?:FOMC|Fed|Federal Funds|CPI|PCE|PPI|Non-Farm|Unemployment Rate|Average Hourly Earnings|Employment Change|Retail Sales|GDP)\b/i;
export function rateEventsAhead(events: EconEvent[], now: number, max = 4): EconEvent[] {
  return events
    .filter((e) => e.country === 'US' && e.impact >= 2 && Date.parse(e.ts) > now && RATE_EVENT.test(e.name))
    .sort((x, z) => x.ts.localeCompare(z.ts))
    .slice(0, max);
}

/* ---------- observations: kept in this browser only ---------- */
export type Verdict = 'held' | 'failed' | 'unclear';
export interface Note {
  id: string; createdAt: string; day: string; sym: string; range: string;
  price: number | null; priceAsOf: string | null; source: string | null; // what the chart showed when it was written
  fact: string; view: string; question: string; unclear: boolean; reviewOn: string;
  review?: { at: string; verdict: Verdict; counter: string; fix: string };
}
const KEY = 'mi.notes.v1';
const isNote = (n: unknown): n is Note => {
  const x = n as Note;
  return !!x && ['id', 'createdAt', 'day', 'sym', 'fact', 'view', 'question', 'reviewOn'].every((k) => typeof (x as unknown as Record<string, unknown>)[k] === 'string');
};

/** null = storage holds something we cannot read. Callers must then not write, or they would destroy it. */
export function readNotes(): Note[] | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const v = JSON.parse(raw);
    return Array.isArray(v) && v.every(isNote) ? v : null;
  } catch { return null; }
}

/** Re-reads first, so another open tab's notes survive. Returns the new list, or null if nothing was saved. */
export function updateNotes(fn: (n: Note[]) => Note[]): Note[] | null {
  const cur = readNotes();
  if (!cur) return null;
  try {
    const next = fn(cur);
    window.localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  } catch { return null; } // full or blocked storage
}
export const NOTES_KEY = KEY;
