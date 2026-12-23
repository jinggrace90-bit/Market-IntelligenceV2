import { sameUnit } from './econActuals';
import type { BlsPoint, BlsSeries } from './sources/bls';
import type { EconEvent } from './types';

/*
 * Official results for US events published by the Bureau of Labor Statistics. BLS gives levels, the calendar
 * shows changes, so they are calculated here the way BLS does: from the published figures, rounded once.
 * Checked against the BLS releases for November 2026 (CPI, jobs, PPI, import prices).
 */
type Calc = 'level' | 'diff' | 'pct1' | 'pct12';
interface Rule { id: string; calc: Calc; unit: string; dp: number; lag?: number; quarter?: true } // lag = months from the measured month to the release

const RULES: Record<string, Rule> = {
  'CPI m/m': { id: 'CUSR0000SA0', calc: 'pct1', unit: '%', dp: 1 },
  'CPI y/y': { id: 'CUUR0000SA0', calc: 'pct12', unit: '%', dp: 1 },
  'Core CPI m/m': { id: 'CUSR0000SA0L1E', calc: 'pct1', unit: '%', dp: 1 },
  'Core CPI y/y': { id: 'CUUR0000SA0L1E', calc: 'pct12', unit: '%', dp: 1 },
  'Non-Farm Employment Change': { id: 'CES0000000001', calc: 'diff', unit: 'K', dp: 0 },
  'Unemployment Rate': { id: 'LNS14000000', calc: 'level', unit: '%', dp: 1 },
  'Average Hourly Earnings m/m': { id: 'CES0500000003', calc: 'pct1', unit: '%', dp: 1 },
  'PPI m/m': { id: 'WPSFD4', calc: 'pct1', unit: '%', dp: 1 },
  'Core PPI m/m': { id: 'WPSFD49104', calc: 'pct1', unit: '%', dp: 1 }, // less foods and energy (not the series that also leaves out trade)
  'Import Prices m/m': { id: 'EIUIR', calc: 'pct1', unit: '%', dp: 1 },
  'JOLTS Job Openings': { id: 'JTS000000000000000JOL', calc: 'level', unit: 'K', dp: 0, lag: 2 },
  'Employment Cost Index q/q': { id: 'CIS1010000000000I', calc: 'pct1', unit: '%', dp: 1, quarter: true },
  'Prelim Nonfarm Productivity q/q': { id: 'PRS85006092', calc: 'level', unit: '%', dp: 1, quarter: true },
  'Revised Nonfarm Productivity q/q': { id: 'PRS85006092', calc: 'level', unit: '%', dp: 1, quarter: true },
  'Prelim Unit Labor Costs q/q': { id: 'PRS85006112', calc: 'level', unit: '%', dp: 1, quarter: true },
  'Revised Unit Labor Costs q/q': { id: 'PRS85006112', calc: 'level', unit: '%', dp: 1, quarter: true },
};
const MARK = 'actual: BLS (official)';
export const isOfficialActual = (e: Pick<EconEvent, 'source'>) => e.source.includes(MARK);
const ruleOf = (e: EconEvent) => (e.country === 'US' && Object.hasOwn(RULES, e.name) ? RULES[e.name] : null);

/** Released events BLS can answer that do not have its value yet. */
export const awaitingBls = (events: EconEvent[], now: number) => events.filter((e) => ruleOf(e) && Date.parse(e.ts) <= now && !isOfficialActual(e));
export const blsIds = (events: EconEvent[]) => [...new Set(events.map((e) => ruleOf(e)!.id))];

const pad = (n: number) => String(n).padStart(2, '0');
/** The period an event reports on: last month (or two months back), or the last finished quarter. */
export function periodOf(ts: string, rule: Pick<Rule, 'lag' | 'quarter'>): string {
  const d = new Date(ts), y = d.getUTCFullYear(), m = d.getUTCMonth();
  if (rule.quarter) { const q = Math.floor(m / 3); return q ? `${y}-Q${pad(q)}` : `${y - 1}-Q04`; }
  const p = new Date(Date.UTC(y, m - (rule.lag ?? 1), 1));
  return `${p.getUTCFullYear()}-M${pad(p.getUTCMonth() + 1)}`;
}
function back(period: string, steps: number): string {
  const y = Number(period.slice(0, 4)), size = period[5] === 'Q' ? 4 : 12, i = y * size + Number(period.slice(6)) - 1 - steps;
  return `${Math.floor(i / size)}-${period[5]}${pad((i % size) + 1)}`;
}

/** Result for one event, or null. A wrong number is worse than none: the newest figure must be for the expected period. */
export function blsValue(e: EconEvent, series: BlsSeries): string | null {
  const rule = ruleOf(e);
  const points: BlsPoint[] = (rule && series[rule.id]) || [];
  if (!rule || !points.length) return null;
  const period = periodOf(e.ts, rule);
  if (points[0].period !== period) return null; // not out yet, or a release delayed or moved to another month
  const at = (p: string) => points.find((x) => x.period === p)?.value ?? null;
  const cur = at(period), base = rule.calc === 'level' ? 0 : at(back(period, rule.calc === 'pct12' ? 12 : 1));
  if (cur === null || base === null || (rule.calc.startsWith('pct') && !base)) return null;
  const v = rule.calc === 'level' ? cur : rule.calc === 'diff' ? cur - base : (cur / base - 1) * 100;
  const text = v.toFixed(rule.dp).replace(/^-(0(?:\.0+)?)$/, '$1');
  return sameUnit(text + rule.unit, e.forecast ?? e.prior);
}

export const withBls = (e: EconEvent, actual: string): EconEvent => ({ ...e, actual, source: `${e.source.split(' · actual:')[0]} · ${MARK}` });
