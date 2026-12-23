import { displaySymbol } from './instruments';
import type { Inst, NewsItem } from './types';

/**
 * Why a headline is related to a symbol or to the economy, by plain keyword rules (no AI, no network).
 * The matched words are shown to the reader, so a wrong match can be spotted.
 */
const US_STOCKS = [/\bS&P 500\b/, /\bWall (?:Street|St)\b/, /\b(?:US|U\.S\.) stocks?\b/i, /\bstock futures\b/i, /\bstock markets?\b/i];
const FED = [/\bFed\b/, /\bFederal Reserve\b/i, /\bFOMC\b/, /\b(?:US|U\.S\.) (?:inflation|jobs|CPI|PCE|payrolls)\b/i, /\bnonfarm payrolls\b/i, /\bcore PCE\b/i];
const YIELDS = [/\bTreasuries\b/, /\bTreasury (?:yields?|bonds?|notes?|bills?|auctions?)\b/i, /\b(?:US|U\.S\.) Treasury\b/, /\b(?:10|5|2|30)-year (?:yields?|notes?|bonds?)\b/i, /\bbond yields?\b/i, ...FED];
const OIL = [/\boil\b/i, /\bcrude\b/i, /\bOPEC\+?/, /\bBrent\b/, /\bWTI\b/];
const CRYPTO = [/\bcrypto(?:currency|currencies)?\b/i];
const SMALL = [/\bRussell 2000\b/, /\bsmall[- ]caps?\b/i];

const RULES: Record<string, RegExp[]> = {
  SPX: US_STOCKS, SPY: US_STOCKS, RSP: US_STOCKS,
  NDX: [/\bNasdaq\b(?!-listed| (?:minimum|listing|compliance|notice|delist|deficiency|bid|rule))/, /\btech stocks?\b/i],
  DJI: [/\bDow\b(?! (?:Inc|Chemical|Corning))/, /\bWall (?:Street|St)\b/],
  RUT: SMALL, IWM: SMALL,
  VIX: [/\bVIX\b/, /\bmarket volatility\b/i],
  US10Y: YIELDS, US05Y: YIELDS, US13W: YIELDS,
  HYG: [/\bjunk[- ]bonds?\b/i, /\bhigh[- ]yield (?:bonds?|debt|credit)\b/i, /\bcredit spreads?\b/i, /\bcorporate (?:bonds?|debt)\b/i], IEI: YIELDS,
  DXY: [/\bdollar index\b/i, /\b(?:US|U\.S\.) dollar\b/i, /\bgreenback\b/i, /\bdollar (?:falls|rises|slips|gains|weakens|strengthens|edges|steady|steadies|firms|eases)\b/i, /\b(?:EUR|GBP|AUD)\/USD\b/, /\bUSD\/[A-Z]{3}\b/, ...FED],
  GOLD: [/\bgold\b(?! medal)/i, /\bbullion\b/i],
  SILVER: [/\bsilver\b(?! (?:lake|spring|medal))/i],
  WTI: OIL, BRENT: OIL, XLE: [...OIL, /\benergy stocks?\b/i],
  BTC: [/\bbitcoin\b/i, /\bBTC\b/, ...CRYPTO], ETH: [/\bethereum\b/i, /\bether\b/i, /\bETH\b/, ...CRYPTO],
  XLK: [/\bsemiconductors?\b/i, /\bchip(?:s|makers?)?\b/i, /\btech stocks?\b/i],
  XLF: [/\b(?:US|U\.S\.) banks?\b/i, /\bbank stocks?\b/i],
  XLV: [/\bdrugmakers?\b/i, /\bhealth ?care stocks?\b/i, /\bFDA\b/],
  XLRE: [/\breal estate stocks?\b/i, /\bREITs?\b/], XLU: [/\butilit(?:y|ies) stocks?\b/i],
};
/** In the Fed's own releases its name is only the sender, so those are matched by what they are about. */
const FED_NAME = /\bFederal Reserve(?: Board| System| Bank)?\b/gi;
const FED_TOPICS = [/\bFederal Open Market Committee\b/i, /\bmonetary policy\b/i, /\bdiscount rate\b/i, /\beconomic (?:outlook|projections)\b/i];
const NOT_CRUDE = /\b(?:olive|palm|soybean|cooking|sunflower|essential) oil\b/gi;

const MACRO = [
  /\bFed\b/, /\bFederal Reserve\b/i, /\bFOMC\b/, /\bcentral banks?\b/i, /\bECB\b(?!.{0,30}\bapprov)/, /\b(?:BOE|BoE|BOJ|BoJ|PBOC|RBA|SNB)\b/, /\bRiksbank\b/, /\bBank of (?:England|Japan|Canada|Korea)\b/,
  /\bmonetary policy\b/i, /\bFederal Open Market Committee\b/i, /\bdiscount rate\b/i, /\btankan\b/i, /\bprice index\b/i, /\bpersonal income\b/i,
  /\binflation\b/i, /\b(?:CPI|PPI|PCE|GDP|PMI)\b/, /\bpayrolls\b/i, /\b(?:un)?employment\b/i, /\bjobless\b/i, /\bjobs report\b/i,
  /\b(?:interest )?rate (?:hikes?|cuts?|rises?|decisions?)\b/i, /\binterest rates?\b/i, /\braises? rates\b/i, /\bcuts? rates\b/i, /\btariffs?\b/i, /\brecession\b/i, /\bretail sales\b/i, /\beconom(?:y|ies|ic|ists?)\b/i,
  /\b(?:government|UK|US) borrowing\b/i, /\bbudget deficit\b/i, /\bTreasury yields?\b/i, /\bbond yields?\b/i, /\btrade deficit\b/i,
];

/** Common names that differ from what Yahoo calls the company. */
const ALIAS: Record<string, string[]> = {
  GOOGL: ['Alphabet', 'Google'], GOOG: ['Alphabet', 'Google'], META: ['Meta Platforms', 'Meta', 'Facebook', 'Instagram'], AMZN: ['Amazon'], NVDA: ['Nvidia', 'NVIDIA'], TSLA: ['Tesla'], AAPL: ['Apple'],
  MSFT: ['Microsoft'], JPM: ['JPMorgan', 'JP Morgan'], BAC: ['Bank of America', 'BofA'], GS: ['Goldman'], MS: ['Morgan Stanley'], DIS: ['Disney'], KO: ['Coca-Cola'], BA: ['Boeing'], WMT: ['Walmart'], IBM: ['IBM'],
};
/** Capitals that are words or abbreviations far more often than tickers. */
const NOT_TICKER = new Set(['CEO', 'CFO', 'COO', 'CAO', 'IPO', 'ETF', 'USA', 'FDA', 'SEC', 'GDP', 'CPI', 'PCE', 'ECB', 'BOE', 'BOJ', 'IMF', 'NYC', 'ALL', 'NEW', 'ICE', 'USD', 'EUR', 'VAT', 'DOJ', 'FTC', 'FBI', 'NYSE', 'OPEC']);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "NVIDIA Corporation" -> "NVIDIA", "Amazon.com, Inc." -> "Amazon". */
export function companyName(name: string): string {
  let s = name.replace(/\(.*?\)/g, ' ').replace(/\.com\b/i, '').replace(/^The /i, '').trim();
  for (;;) {
    const t = s.replace(/[\s,&]+(?:incorporated|inc|corporation|corp|company|co|limited|ltd|plc|n\.?v|s\.?a|a\.?g|s\.?e|holdings?|group|markets|platforms|technolog(?:y|ies)|class [a-c]|common stock|adr)\.?$/i, '').trim();
    if (t === s || !t) return s;
    s = t;
  }
}

function rulesFor(inst: Inst): RegExp[] {
  if (RULES[inst.id]) return RULES[inst.id];
  const out: RegExp[] = [];
  const ticker = displaySymbol(inst.id);
  if (/^[A-Z][A-Z.\-]*$/.test(ticker)) {
    out.push(new RegExp(`(?:\\(|\\$|(?:NASDAQ|NYSE): ?)${esc(ticker)}\\b`));
    if (ticker.length >= 3 && !NOT_TICKER.has(ticker)) out.push(new RegExp(`\\b${esc(ticker)}\\b`));
  }
  const names = [...(ALIAS[inst.id] ?? [])];
  const co = companyName(inst.name);
  if (inst.group !== 'ETFs' && inst.group !== 'Sector ETFs' && co.length >= 3 && co.toUpperCase() !== ticker) names.push(co);
  for (const n of names) out.push(new RegExp(`(?<![\\w-])${esc(n)}(?![\\w])`)); // names are matched with their capitals
  return out;
}

function find(n: NewsItem, base: RegExp[]): string | null {
  const own = n.source === 'Federal Reserve';
  const rules = own && base.includes(FED[0]) ? [...base, ...FED_TOPICS] : base;
  for (const [text, where] of [[n.title, 'headline'], [n.summary ?? '', 'summary']] as const) {
    const t = (own ? text.replace(FED_NAME, ' ') : text).replace(NOT_CRUDE, ' ');
    for (const r of rules) { const m = t.match(r); if (m) return `“${m[0].replace(/^[($]/, '')}” in the ${where}`; }
  }
  return null;
}

/** Reason this story relates to the symbol, or null. */
export function matchSymbol(n: NewsItem, inst: Inst): string | null {
  const hit = find(n, rulesFor(inst));
  if (hit) return hit;
  const ids = [inst.id, inst.y, displaySymbol(inst.id)];
  return (n.tickers ?? []).some((t) => ids.includes(t)) ? `AI tagged ${displaySymbol(inst.id)}` : null;
}
export function matchMacro(n: NewsItem): string | null {
  return find(n, MACRO) ?? (n.ai_impact === 'macro' ? 'AI tagged macro' : null);
}
