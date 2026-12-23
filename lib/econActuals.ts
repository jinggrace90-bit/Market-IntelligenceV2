import type { ReleasedValue } from './sources/mql5';
import type { EconEvent } from './types';

/*
 * Adds released values from a second source to ForexFactory events. A wrong number is worse than none, so a
 * value is used only when country, time and name all match and its unit agrees with the forecast / previous.
 */
const CCY: Record<string, string> = { US: 'USD', EU: 'EUR', GB: 'GBP', JP: 'JPY', AU: 'AUD', NZ: 'NZD', CA: 'CAD', CH: 'CHF', CN: 'CNY' };
/** EUR rows cover the whole euro area and single members; ForexFactory puts the member in the name. */
const MEMBER: Record<string, string> = { germany: 'german', france: 'french', spain: 'spanish', italy: 'italian' };

/** ForexFactory name -> MQL5 name, where they differ by more than the wording handled in norm(). Checked against both sites. */
const ALIAS: Record<string, string> = {
  'US|Unemployment Claims': 'Initial Jobless Claims',
  'US|Non-Farm Employment Change': 'Nonfarm Payrolls',
  'US|Federal Funds Rate': 'Fed Interest Rate Decision',
  'US|ISM Services PMI': 'ISM Non-Manufacturing PMI',
  'US|Prelim UoM Consumer Sentiment': 'Michigan Consumer Sentiment',
  'US|Revised UoM Consumer Sentiment': 'Michigan Consumer Sentiment',
  'US|Philly Fed Manufacturing Index': 'Philadelphia Fed Manufacturing Index',
  'US|Empire State Manufacturing Index': 'NY Fed Empire State Manufacturing Index',
  'US|Richmond Manufacturing Index': 'Richmond Fed Manufacturing Index',
  'US|Crude Oil Inventories': 'EIA Crude Oil Stocks Change',
  'GB|Official Bank Rate': 'BoE Interest Rate Decision',
  'EU|Main Refinancing Rate': 'ECB Interest Rate Decision',
  'JP|BOJ Policy Rate': 'BoJ Interest Rate Decision',
  'JP|SPPI y/y': 'BoJ Corporate Services Price Index y/y',
  'CA|Overnight Rate': 'BoC Interest Rate Decision',
  'NZ|Credit Card Spending y/y': 'RBNZ Credit Card Spending y/y',
  'CN|GDP q/y': 'GDP y/y',
};

function norm(name: string): string {
  return name.toLowerCase()
    .replace(/s&p global(\/cips)?|au jibun bank/g, ' ')
    .replace(/\b(final|revised|prelim|preliminary|flash|advance|second estimate|index)\b/g, ' ')
    .replace(/[^a-z0-9/&. ]/g, ' ').replace(/\s+/g, ' ').trim();
}

const UNIT: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };
const parse = (s: string) => {
  const m = /^[<>]?\s*[^\d.<>-]*(-?)\s*[^\d.-]*(-?[\d,]*\.?\d+)\s*([%KMBT]?)$/.exec(s.trim());
  if (!m) return null;
  const v = m[2].replace(/,/g, '');
  return { n: Number(m[1] + v), dp: v.split('.')[1]?.length ?? 0, unit: m[3] };
};

/** "0.767 M" next to a "655K" forecast -> "767K". Null when the units cannot describe the same thing. */
export function sameUnit(actual: string, ref: string | null): string | null {
  const a = parse(actual);
  if (!a || !Number.isFinite(a.n)) return null;
  const r = ref ? parse(ref) : null;
  if (!r || r.unit === a.unit) return UNIT[a.unit] && r ? a.n.toFixed(Math.min(a.dp, r.dp)) + a.unit : a.n.toFixed(a.dp) + a.unit;
  if (!UNIT[a.unit] || !UNIT[r.unit]) return null;
  return ((a.n * UNIT[a.unit]) / UNIT[r.unit]).toFixed(r.dp) + r.unit;
}

const MAX_GAP = 10 * 60000;

export function withActuals(events: EconEvent[], released: ReleasedValue[], source: string): EconEvent[] {
  return events.map((e) => {
    const t = Date.parse(e.ts), want = norm(ALIAS[`${e.country}|${e.name}`] ?? e.name);
    const hit = released
      .filter((r) => r.currency === CCY[e.country] && Math.abs(r.ts - t) <= MAX_GAP)
      .filter((r) => norm(e.country !== 'EU' || r.area === 'european-union' ? r.name : `${MEMBER[r.area] ?? r.area} ${r.name}`) === want)
      .sort((a, b) => Math.abs(a.ts - t) - Math.abs(b.ts - t))[0];
    const actual = hit ? sameUnit(hit.actual, e.forecast ?? e.prior) : null;
    return actual ? { ...e, actual, source: `${e.source} · actual: ${source}` } : e;
  });
}
