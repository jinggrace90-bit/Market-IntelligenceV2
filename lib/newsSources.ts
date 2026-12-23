/**
 * News sources and how many of the latest stories from each one the "All" list shows.
 * The limits stop a source that publishes every few minutes from pushing out the others.
 * search = how many are loaded for the symbol and macro filters, where more stories mean fewer misses.
 * official = published by the institution itself, not reported by a news company.
 */
export const NEWS_SOURCES: { name: string; show: number; search?: number; official?: true }[] = [
  { name: 'Federal Reserve', show: 12, official: true },
  { name: 'ECB', show: 12, official: true },
  { name: 'Bank of Japan', show: 8, official: true },
  { name: 'US BEA', show: 8, official: true }, // Bureau of Economic Analysis: GDP, PCE, trade
  { name: 'CNBC', show: 25 },
  { name: 'FT', show: 20 },
  { name: 'MarketWatch', show: 15 },
  { name: 'Investing.com', show: 30, search: 90 },
];

const OFFICIAL = new Set(NEWS_SOURCES.filter((s) => s.official).map((s) => s.name));
/** Newest-first stories, cut to each source's `show` limit. */
export function balanced<T extends { source: string }>(news: T[]): T[] {
  const left = new Map(NEWS_SOURCES.map((s) => [s.name, s.show]));
  return news.filter((n) => { const k = left.get(n.source) ?? 0; left.set(n.source, k - 1); return k > 0; });
}
export const isOfficial = (source: string) => OFFICIAL.has(source);
