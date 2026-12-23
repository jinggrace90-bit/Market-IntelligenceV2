import { fetchJson } from './http';

// US Bureau of Labor Statistics public data API v1: official, free, no key. At most 25 requests a day per
// address and 25 series per request (https://www.bls.gov/developers/api_faqs.htm), so callers ask only when needed.
const URL = 'https://api.bls.gov/publicAPI/v1/timeseries/data/';
export const BLS_SOURCE = 'BLS';

export interface BlsPoint { period: string; value: number | null } // "2026-M11" or "2026-Q03"; null = not published
export type BlsSeries = Record<string, BlsPoint[]>; // newest first

interface Reply { status: string; Results?: { series?: { seriesID: string; data: { year: string; period: string; value: string }[] }[] } }

export async function getBlsSeries(ids: string[], now = new Date()): Promise<{ source: string; as_of: string; series: BlsSeries } | null> {
  const year = now.getUTCFullYear();
  const j = await fetchJson<Reply>(URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ seriesid: ids, startyear: String(year - 2), endyear: String(year) }), // yearly changes in January need 13 months back
  });
  if (j?.status !== 'REQUEST_SUCCEEDED' || !Array.isArray(j.Results?.series)) return null; // also when the daily limit is used up
  const series: BlsSeries = {};
  for (const s of j.Results.series) {
    series[s.seriesID] = (s.data ?? []).filter((d) => /^(M(0[1-9]|1[0-2])|Q0[1-4])$/.test(d.period))
      .map((d) => { const v = d.value.trim() === '' ? NaN : Number(d.value); return { period: `${d.year}-${d.period}`, value: Number.isFinite(v) ? v : null }; })
      .sort((a, b) => b.period.localeCompare(a.period));
  }
  return { source: BLS_SOURCE, as_of: now.toISOString(), series };
}
