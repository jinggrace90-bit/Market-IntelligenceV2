import { fetchText } from './http';

// MQL5 / Tradays economic calendar (ARCHITECTURE §2). Unofficial: read from the public page, which lists the
// current week as plain text rows in UTC. Used only for the released ("actual") values ForexFactory lacks.
const URL = 'https://www.mql5.com/en/economic-calendar';
export const ACTUALS_SOURCE = 'MQL5';

export interface ReleasedValue { ts: number; currency: string; area: string; name: string; actual: string }

const text = (s: string) =>
  s.replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/g, ' ').replace(/&#?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();

export function parseReleased(html: string): ReleasedValue[] {
  const out: ReleasedValue[] = [];
  const row = /ec-table__item_inline">(\d{4})\.(\d\d)\.(\d\d) (\d\d):(\d\d), ([A-Z]{3}), <a href="\/en\/economic-calendar\/([a-z-]+)\/[^"]*">([\s\S]*?)<\/a>([\s\S]*?)<\/div>/g;
  for (const m of html.matchAll(row)) {
    const actual = /Actual: (.+?)(?:, (?:Forecast|Previous): |$)/.exec(text(m[9]))?.[1];
    if (!actual) continue;
    out.push({ ts: Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), currency: m[6], area: m[7], name: text(m[8]), actual });
  }
  return out;
}

export async function getReleasedValues(): Promise<{ source: string; as_of: string; rows: ReleasedValue[] } | null> {
  const html = await fetchText(URL, { headers: { 'user-agent': 'node' } }); // the shared browser UA gets HTTP 403 here
  if (!html || !html.includes('ec-table__item_inline')) return null; // blocked, or the page layout changed
  return { source: ACTUALS_SOURCE, as_of: new Date().toISOString(), rows: parseReleased(html) };
}
