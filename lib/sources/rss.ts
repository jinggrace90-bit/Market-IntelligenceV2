import { XMLParser } from 'fast-xml-parser';
import { fetchText } from './http';

export interface RssItem {
  url: string;
  title: string;
  summary: string | null;
  source: string;
  published_at: string;
}

// `source` must be listed in lib/newsSources.ts, or the page does not show it.
// Not used: BLS (US Bureau of Labor Statistics), whose site refuses automated readers; Bank of England and BBC, whose terms do not allow this use.
interface Feed { source: string; url: string; only?: RegExp } // only = keep links that match
const FEEDS: Feed[] = [
  { source: 'Federal Reserve', url: 'https://www.federalreserve.gov/feeds/press_all.xml' },
  { source: 'Federal Reserve', url: 'https://www.federalreserve.gov/feeds/speeches.xml' },
  { source: 'ECB', url: 'https://www.ecb.europa.eu/rss/press.html' },
  // Everything the BOJ uploads is in this feed: keep monetary policy, speeches, the Tankan survey and price indexes.
  { source: 'Bank of Japan', url: 'https://www.boj.or.jp/en/rss/whatsnew.xml', only: /\/en\/(?:mopo|about\/press|statistics\/tk|statistics\/pi)\// },
  { source: 'US BEA', url: 'https://apps.bea.gov/rss/rss.xml' },
  { source: 'CNBC', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html' },
  { source: 'CNBC', url: 'https://www.cnbc.com/id/10000664/device/rss/rss.html' },
  { source: 'Investing.com', url: 'https://www.investing.com/rss/news.rss' },
  { source: 'MarketWatch', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories' },
  { source: 'FT', url: 'https://www.ft.com/markets?format=rss' },
];

/** Fed notices about single banks or former employees: frequent, and not market news. */
const SKIP = /federalreserve\.gov\/newsevents\/pressreleases\/enforcement/;
const PER_SOURCE = 40, MAX_AGE = 45 * 86400000; // rows older than 60 days are deleted daily, so do not keep re-adding them

const parser = new XMLParser({ ignoreAttributes: false, processEntities: true, htmlEntities: true });

function text(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'object' && '#text' in (v as object)) return String((v as any)['#text']);
  return String(v);
}

function decode(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function clean(s: string): string {
  return decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

async function readFeed(feed: Feed): Promise<RssItem[]> {
  const xml = await fetchText(feed.url);
  if (!xml) return [];
  try {
    const doc = parser.parse(xml);
    const raw = doc?.rss?.channel?.item;
    const items: any[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const out: RssItem[] = [];
    for (const it of items) {
      const url = (text(it.link).trim() || text(it.guid).trim()).replace(/([^:/])\/{2,}/g, '$1/').replace('http://www.boj.or.jp/', 'https://www.boj.or.jp/'); // the ECB feed writes "europa.eu//press"
      const title = clean(text(it.title));
      const d = new Date(text(it.pubDate));
      if (!url.startsWith('http') || !title || Number.isNaN(d.getTime()) || SKIP.test(url) || (feed.only && !feed.only.test(url))) continue;
      const about = clean(text(it.description)).slice(0, 400);
      const summary = about && about !== title ? about : null; // Fed press releases repeat the title
      out.push({ url, title, summary, source: feed.source, published_at: d.toISOString() });
    }
    return out;
  } catch {
    return [];
  }
}

/** The latest stories of every feed, limited per source so that slow official sources are never crowded out. */
export async function fetchAllNews(): Promise<RssItem[]> {
  const lists = await Promise.all(FEEDS.map(readFeed));
  const seen = new Set<string>();
  const all: RssItem[] = [];
  const now = Date.now(), count: Record<string, number> = {};
  for (const it of lists.flat().sort((a, b) => b.published_at.localeCompare(a.published_at))) {
    const age = now - Date.parse(it.published_at);
    if (seen.has(it.url) || age > MAX_AGE || age < -3600000 || (count[it.source] ?? 0) >= PER_SOURCE) continue;
    count[it.source] = (count[it.source] ?? 0) + 1;
    seen.add(it.url);
    all.push(it);
  }
  return all;
}
