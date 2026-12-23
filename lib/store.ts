import { isOfficialActual } from './blsActuals';
import { NEWS_SOURCES } from './newsSources';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { EconEvent, NewsItem, Quote, SentimentRow } from './types';

/**
 * Persistence. Uses Supabase when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set,
 * otherwise a local JSON file (.data/store.json) so `npm run dev` works on day one.
 * Server-side only: the service-role key must never reach the browser.
 */

export type QuoteRow = Quote & { symbol: string; yahoo_symbol: string };
export interface AiFields { ai_tone: string; ai_impact: string; ai_summary: string; tickers: string[] }
export interface CandleRow { ts: number; c: number; o?: number; h?: number; l?: number; source?: string }
export interface UserRow { id: string; email: string; telegram_chat_id: number | null }
interface UserFull extends UserRow { google_sub: string; tg_link_hash: string | null; tg_link_exp: string | null }
/** null = not fired yet. Only 'pending' is ever sent. */
export type AlertDelivery = 'none' | 'pending' | 'sent' | 'failed' | 'blocked' | 'unknown';
export interface AlertRow {
  id: string; user_id: string; sym: string; y: string; cond: 'above' | 'below'; val: number; created_at: string;
  triggered_at: string | null; triggered_price: number | null; triggered_asof: string | null; notified: boolean | null;
  delivery: AlertDelivery | null; attempts: number; next_attempt_at: string | null;
}
export interface EarningsRowDb { symbol: string; report_date: string; eps_est: number | null; rev_est: number | null; source: string }

let sb: SupabaseClient | null | undefined;
function supabase(): SupabaseClient | null {
  if (sb !== undefined) return sb;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let url = process.env.SUPABASE_URL?.trim();
  if (url) {
    // supabase-js appends /rest/v1 itself, so a pasted ".../rest/v1/" would double it (PGRST125). Keep only the origin.
    try { url = new URL(url).origin; } catch { url = undefined; }
  }
  sb = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return sb;
}

/** Supabase calls return {error} instead of throwing. Never ignore it: a silent failure looks like "connected". */
function must<T extends { error: { message: string; code?: string } | null }>(res: T, what: string): T {
  if (res.error) throw new Error(`Supabase ${what} failed: ${res.error.message}${res.error.code ? ` (${res.error.code})` : ''}`);
  return res;
}

export function storeMode(): 'supabase' | 'file' {
  return supabase() ? 'supabase' : 'file';
}

// ---------- file fallback ----------
interface FileDb {
  quotes: Record<string, QuoteRow & { fetched_at: string }>;
  news: NewsItem[];
  sentiment: Record<string, SentimentRow>;
  events: Record<string, EconEvent>;
  candles: Record<string, CandleRow[]>;
  earnings?: Record<string, EarningsRowDb>;
  users?: Record<string, UserFull>;
  alerts?: Record<string, AlertRow>;
  seq: number;
}
const FILE = path.join(process.cwd(), '.data', 'store.json');
function readFile(): FileDb {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return { quotes: {}, news: [], sentiment: {}, events: {}, candles: {}, seq: 0 };
  }
}
function writeFile(db: FileDb) {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(db));
  } catch {
    /* read-only filesystem (e.g. Vercel without Supabase): ignore */
  }
}

// ---------- quotes ----------
export async function upsertQuotes(rows: QuoteRow[]): Promise<void> {
  if (!rows.length) return;
  const now = new Date().toISOString();
  const db = supabase();
  if (db) {
    must(await db.from('quotes_latest').upsert(
      rows.map((r) => ({
        symbol: r.symbol, yahoo_symbol: r.yahoo_symbol, price: r.price, change: r.change, change_pct: r.changePct,
        prev_close: r.prevClose, day_low: r.dayLow, day_high: r.dayHigh, wk52_low: r.wk52Low, wk52_high: r.wk52High,
        market_state: r.marketState, source: r.source, as_of: r.asOf, fetched_at: now,
      })),
    ), 'quotes upsert');
    return;
  }
  const f = readFile();
  for (const r of rows) f.quotes[r.symbol] = { ...r, fetched_at: now };
  writeFile(f);
}

export async function getQuotes(): Promise<Record<string, Quote & { fetchedAt: string }>> {
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('quotes_latest').select('*'), 'quotes read');
    const out: Record<string, Quote & { fetchedAt: string }> = {};
    for (const r of data ?? []) {
      out[r.symbol] = {
        price: Number(r.price), change: Number(r.change ?? 0), changePct: Number(r.change_pct ?? 0),
        prevClose: r.prev_close == null ? null : Number(r.prev_close),
        dayLow: r.day_low == null ? null : Number(r.day_low), dayHigh: r.day_high == null ? null : Number(r.day_high),
        wk52Low: r.wk52_low == null ? null : Number(r.wk52_low), wk52High: r.wk52_high == null ? null : Number(r.wk52_high),
        marketState: r.market_state, asOf: r.as_of, source: r.source, fetchedAt: r.fetched_at,
      };
    }
    return out;
  }
  const f = readFile();
  const out: Record<string, Quote & { fetchedAt: string }> = {};
  for (const [k, r] of Object.entries(f.quotes)) out[k] = { ...r, fetchedAt: r.fetched_at };
  return out;
}

// ---------- news ----------
type NewRow = Pick<NewsItem, 'url' | 'title' | 'summary' | 'source' | 'published_at'>;

/** Inserts only unseen URLs and returns just those new rows (so Groq runs once per item). */
export async function insertNews(items: NewRow[]): Promise<NewsItem[]> {
  if (!items.length) return [];
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('news').upsert(items, { onConflict: 'url', ignoreDuplicates: true }).select(), 'news insert');
    return (data ?? []) as NewsItem[];
  }
  const f = readFile();
  const have = new Set(f.news.map((n) => n.url));
  const added: NewsItem[] = [];
  for (const it of items) {
    if (have.has(it.url)) continue;
    const row: NewsItem = { id: ++f.seq, ...it, tickers: null, ai_tone: null, ai_impact: null, ai_summary: null };
    f.news.push(row);
    added.push(row);
  }
  f.news.sort((a, b) => b.published_at.localeCompare(a.published_at));
  f.news = f.news.slice(0, 300);
  writeFile(f);
  return added;
}

export async function setNewsAi(id: number, ai: AiFields): Promise<void> {
  const db = supabase();
  if (db) {
    must(await db.from('news').update({ ...ai, analyzed_at: new Date().toISOString() }).eq('id', id), 'news AI update');
    return;
  }
  const f = readFile();
  const n = f.news.find((x) => x.id === id);
  if (n) Object.assign(n, ai, { analyzed_at: new Date().toISOString() });
  writeFile(f);
}

const NEWS_COLS = 'id,url,title,summary,source,published_at,tickers,ai_tone,ai_impact,ai_summary,analyzed_at';

export async function getNewsById(id: number): Promise<NewsItem | null> {
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('news').select(NEWS_COLS).eq('id', id).maybeSingle(), 'news read by id');
    return (data as NewsItem | null) ?? null;
  }
  return readFile().news.find((n) => n.id === id) ?? null;
}

/** How many AI analyses ran since `iso` — the shared rate limit for the public analyze endpoint. */
export async function countAnalyzedSince(iso: string): Promise<number> {
  const db = supabase();
  if (db) return must(await db.from('news').select('id', { count: 'exact', head: true }).gte('analyzed_at', iso), 'analysis count').count ?? 0;
  return readFile().news.filter((n) => n.analyzed_at && n.analyzed_at >= iso).length;
}

export async function getNews(limit = 40): Promise<NewsItem[]> {
  const db = supabase();
  if (db) {
    const { data } = must(await db
      .from('news')
      .select('id,url,title,summary,source,published_at,tickers,ai_tone,ai_impact,ai_summary')
      .order('published_at', { ascending: false })
      .limit(limit), 'news read');
    return (data ?? []) as NewsItem[];
  }
  return readFile().news.slice(0, limit);
}

/** News for the page: the latest stories of each source up to its own `search` limit, newest first. */
export async function getNewsMix(): Promise<NewsItem[]> {
  const db = supabase();
  const lists = await Promise.all(NEWS_SOURCES.map(async ({ name, show, search = show }) => {
    if (!db) return readFile().news.filter((n) => n.source === name).slice(0, search);
    const { data } = must(await db.from('news').select(NEWS_COLS).eq('source', name).order('published_at', { ascending: false }).limit(search), 'news read');
    return (data ?? []) as NewsItem[];
  }));
  return lists.flat().sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
}

// ---------- sentiment ----------
export async function setSentiment(kind: string, r: Omit<SentimentRow, 'kind' | 'fetched_at'>): Promise<void> {
  const row = { kind, ...r, fetched_at: new Date().toISOString() };
  const db = supabase();
  if (db) {
    must(await db.from('sentiment').upsert(row), 'sentiment upsert');
    return;
  }
  const f = readFile();
  f.sentiment[kind] = row;
  writeFile(f);
}

export async function getSentiment(): Promise<Record<string, SentimentRow>> {
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('sentiment').select('*'), 'sentiment read');
    return Object.fromEntries((data ?? []).map((r: SentimentRow) => [r.kind, r]));
  }
  return readFile().sentiment;
}

// ---------- economic events ----------
/**
 * Saves a full calendar feed. An event's id contains its time, so when the source moves an event the old
 * row would stay next to the new one: rows inside the feed's own time span that it no longer lists are removed.
 * A released value already saved is kept when this run did not get one, and an official one is never replaced.
 */
export async function replaceEvents(rows: EconEvent[]): Promise<{ removed: number }> {
  if (!rows.length) return { removed: 0 };
  const ids = new Set(rows.map((r) => r.id));
  const times = rows.map((r) => Date.parse(r.ts));
  const from = Math.min(...times), to = Math.max(...times);
  const keep = (saved: Map<string, EconEvent>) => rows.map((r) => {
    const old = saved.get(r.id);
    return old?.actual && (!r.actual || isOfficialActual(old)) ? { ...r, actual: old.actual, source: old.source } : r;
  });
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('econ_events').select('*').gte('ts', new Date(from).toISOString()).lte('ts', new Date(to).toISOString()), 'events read');
    const saved = new Map(((data ?? []) as EconEvent[]).map((e) => [e.id, e]));
    must(await db.from('econ_events').upsert(keep(saved)), 'events upsert');
    const stale = [...saved.keys()].filter((id) => !ids.has(id));
    for (let i = 0; i < stale.length; i += 100) must(await db.from('econ_events').delete().in('id', stale.slice(i, i + 100)), 'events cleanup');
    return { removed: stale.length };
  }
  const f = readFile();
  const next = keep(new Map(Object.entries(f.events)));
  let removed = 0;
  for (const e of Object.values(f.events)) {
    const t = Date.parse(e.ts);
    if (t >= from && t <= to && !ids.has(e.id)) { delete f.events[e.id]; removed++; }
  }
  for (const r of next) f.events[r.id] = r;
  writeFile(f);
  return { removed };
}

/** Saves the released value of one event. */
export async function setEventActual(e: EconEvent): Promise<void> {
  const db = supabase();
  if (db) {
    must(await db.from('econ_events').update({ actual: e.actual, source: e.source }).eq('id', e.id), 'event result save');
    return;
  }
  const f = readFile();
  if (f.events[e.id]) Object.assign(f.events[e.id], { actual: e.actual, source: e.source });
  writeFile(f);
}

export async function getEvents(fromIso: string, toIso: string): Promise<EconEvent[]> {
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('econ_events').select('*').gte('ts', fromIso).lt('ts', toIso).order('ts'), 'events read');
    return (data ?? []) as EconEvent[];
  }
  return Object.values(readFile().events)
    .filter((e) => e.ts >= fromIso && e.ts < toIso)
    .sort((a, b) => a.ts.localeCompare(b.ts));
}

// ---------- candles (fallback when Yahoo is down) ----------
export async function saveCandles(symbol: string, interval: string, rows: CandleRow[], source = 'Yahoo Finance'): Promise<void> {
  if (!rows.length) return;
  const db = supabase();
  if (db) {
    const payload = rows.map((r) => ({ symbol, interval, ts: new Date(r.ts).toISOString(), o: r.o ?? null, h: r.h ?? null, l: r.l ?? null, c: r.c, source }));
    for (let i = 0; i < payload.length; i += 500) must(await db.from('candles').upsert(payload.slice(i, i + 500)), 'candles upsert');
    return;
  }
  const f = readFile();
  f.candles[`${symbol}|${interval}`] = rows.map((r) => ({ ...r, source }));
  writeFile(f);
}

export async function loadCandles(symbol: string, interval: string, sinceMs: number): Promise<CandleRow[]> {
  const db = supabase();
  if (db) {
    const { data } = must(await db
      .from('candles').select('ts,o,h,l,c,source').eq('symbol', symbol).eq('interval', interval)
      .gte('ts', new Date(sinceMs).toISOString()).order('ts').limit(5000), 'candles read');
    return (data ?? []).map((r) => ({ ts: new Date(r.ts).getTime(), c: Number(r.c), o: r.o == null ? undefined : Number(r.o), h: r.h == null ? undefined : Number(r.h), l: r.l == null ? undefined : Number(r.l), source: r.source as string }));
  }
  return (readFile().candles[`${symbol}|${interval}`] ?? []).filter((r) => r.ts >= sinceMs);
}

// ---------- earnings calendar (Eulerpool, daily job) ----------
export async function upsertEarnings(rows: EarningsRowDb[]): Promise<void> {
  if (!rows.length) return;
  const db = supabase();
  if (db) {
    for (let i = 0; i < rows.length; i += 500) must(await db.from('earnings_events').upsert(rows.slice(i, i + 500)), 'earnings upsert');
    return;
  }
  const f = readFile();
  f.earnings = f.earnings ?? {};
  for (const r of rows) f.earnings[`${r.symbol}|${r.report_date}`] = r;
  writeFile(f);
}

export async function countEarnings(): Promise<number> {
  const db = supabase();
  if (db) return must(await db.from('earnings_events').select('*', { count: 'exact', head: true }), 'earnings count').count ?? 0;
  return Object.keys(readFile().earnings ?? {}).length;
}

export async function getEarnings(fromDate: string, toDate: string): Promise<EarningsRowDb[]> {
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('earnings_events').select('*').gte('report_date', fromDate).lte('report_date', toDate).order('report_date').limit(3000), 'earnings read');
    return (data ?? []).map((r) => ({
      symbol: r.symbol, report_date: r.report_date, source: r.source,
      eps_est: r.eps_est == null ? null : Number(r.eps_est), rev_est: r.rev_est == null ? null : Number(r.rev_est),
    }));
  }
  return Object.values(readFile().earnings ?? {}).filter((r) => r.report_date >= fromDate && r.report_date <= toDate);
}

// ---------- accounts (Google login) ----------
function userOf(r: UserFull | Record<string, unknown>): UserRow {
  const u = r as UserFull;
  return { id: u.id, email: u.email, telegram_chat_id: u.telegram_chat_id == null ? null : Number(u.telegram_chat_id) };
}

export async function upsertUser(sub: string, email: string): Promise<UserRow> {
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('app_users').upsert({ google_sub: sub, email }, { onConflict: 'google_sub' }).select('id,email,telegram_chat_id').single(), 'user upsert');
    return userOf(data!);
  }
  const f = readFile();
  f.users = f.users ?? {};
  let u = Object.values(f.users).find((x) => x.google_sub === sub);
  if (u) u.email = email;
  else {
    u = { id: randomUUID(), google_sub: sub, email, telegram_chat_id: null, tg_link_hash: null, tg_link_exp: null };
    f.users[u.id] = u;
  }
  writeFile(f);
  return userOf(u);
}

export async function getUser(id: string): Promise<UserRow | null> {
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('app_users').select('id,email,telegram_chat_id').eq('id', id).maybeSingle(), 'user read');
    return data ? userOf(data) : null;
  }
  const u = readFile().users?.[id];
  return u ? userOf(u) : null;
}

/** Remember the hash of a one-time Telegram link token (replaces any earlier one). */
export async function setTelegramLink(userId: string, hash: string, expIso: string): Promise<void> {
  const db = supabase();
  if (db) {
    must(await db.from('app_users').update({ tg_link_hash: hash, tg_link_exp: expIso }).eq('id', userId), 'telegram link save');
    return;
  }
  const f = readFile();
  const u = f.users?.[userId];
  if (u) { u.tg_link_hash = hash; u.tg_link_exp = expIso; }
  writeFile(f);
}

/** Bind a Telegram chat to whoever owns this (unexpired) link token. The token is single-use. Returns the user, or null. */
export async function consumeTelegramLink(hash: string, chatId: number): Promise<UserRow | null> {
  const nowIso = new Date().toISOString();
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('app_users')
      .update({ telegram_chat_id: chatId, tg_link_hash: null, tg_link_exp: null })
      .eq('tg_link_hash', hash).gt('tg_link_exp', nowIso).select('id,email,telegram_chat_id'), 'telegram link consume');
    return data?.[0] ? userOf(data[0]) : null;
  }
  const f = readFile();
  const u = Object.values(f.users ?? {}).find((x) => x.tg_link_hash === hash && x.tg_link_exp && x.tg_link_exp > nowIso);
  if (!u) return null;
  u.telegram_chat_id = chatId; u.tg_link_hash = null; u.tg_link_exp = null;
  writeFile(f);
  return userOf(u);
}

export async function clearTelegram(userId: string): Promise<void> {
  const db = supabase();
  if (db) {
    must(await db.from('app_users').update({ telegram_chat_id: null, tg_link_hash: null, tg_link_exp: null }).eq('id', userId), 'telegram unlink');
    return;
  }
  const f = readFile();
  const u = f.users?.[userId];
  if (u) { u.telegram_chat_id = null; u.tg_link_hash = null; u.tg_link_exp = null; }
  writeFile(f);
}

// ---------- alerts ----------
const ALERT_COLS = 'id,user_id,sym,y,cond,val,created_at,triggered_at,triggered_price,triggered_asof,notified,delivery,attempts,next_attempt_at';
function alertOf(r: Record<string, unknown>): AlertRow {
  const a = r as unknown as AlertRow;
  return { ...a, val: Number(a.val), triggered_price: a.triggered_price == null ? null : Number(a.triggered_price) };
}

export async function listAlerts(userId: string): Promise<AlertRow[]> {
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('alerts').select(ALERT_COLS).eq('user_id', userId).order('created_at'), 'alerts read');
    return (data ?? []).map(alertOf);
  }
  return Object.values(readFile().alerts ?? {}).filter((a) => a.user_id === userId).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function addAlert(userId: string, a: { sym: string; y: string; cond: 'above' | 'below'; val: number }): Promise<AlertRow> {
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('alerts').insert({ user_id: userId, ...a }).select(ALERT_COLS).single(), 'alert insert');
    return alertOf(data!);
  }
  const f = readFile();
  f.alerts = f.alerts ?? {};
  const row: AlertRow = { id: randomUUID(), user_id: userId, ...a, created_at: new Date().toISOString(), triggered_at: null, triggered_price: null, triggered_asof: null, notified: null, delivery: null, attempts: 0, next_attempt_at: null };
  f.alerts[row.id] = row;
  writeFile(f);
  return row;
}

export async function deleteAlert(userId: string, id: string): Promise<void> {
  const db = supabase();
  if (db) {
    must(await db.from('alerts').delete().eq('id', id).eq('user_id', userId), 'alert delete');
    return;
  }
  const f = readFile();
  if (f.alerts?.[id]?.user_id === userId) delete f.alerts[id];
  writeFile(f);
}

async function withChats(rows: AlertRow[]): Promise<(AlertRow & { chat_id: number | null })[]> {
  const db = supabase();
  const chats = new Map<string, number | null>();
  if (db) {
    const ids = [...new Set(rows.map((r) => r.user_id))];
    for (let i = 0; i < ids.length; i += 200) {
      const u = must(await db.from('app_users').select('id,telegram_chat_id').in('id', ids.slice(i, i + 200)), 'alert owners read').data ?? [];
      for (const x of u) chats.set(x.id, x.telegram_chat_id == null ? null : Number(x.telegram_chat_id));
    }
  } else for (const u of Object.values(readFile().users ?? {})) chats.set(u.id, u.telegram_chat_id);
  return rows.map((r) => ({ ...r, chat_id: chats.get(r.user_id) ?? null }));
}

/** Alerts still watching, each with the Telegram chat of its owner (null if none linked). */
export async function listActiveAlerts() {
  const db = supabase();
  if (db) return withChats((must(await db.from('alerts').select(ALERT_COLS).is('triggered_at', null).limit(2000), 'active alerts read').data ?? []).map(alertOf));
  return withChats(Object.values(readFile().alerts ?? {}).filter((a) => !a.triggered_at));
}

/** Fired alerts whose Telegram message is due: first sends, retries, and sends that were cut off midway. */
export async function listDueDeliveries(limit: number) {
  const nowIso = new Date().toISOString();
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('alerts').select(ALERT_COLS).eq('delivery', 'pending').lte('next_attempt_at', nowIso).order('next_attempt_at').limit(limit), 'due deliveries read');
    return withChats((data ?? []).map(alertOf));
  }
  return withChats(Object.values(readFile().alerts ?? {}).filter((a) => a.delivery === 'pending' && a.next_attempt_at! <= nowIso)
    .sort((a, b) => a.next_attempt_at!.localeCompare(b.next_attempt_at!)).slice(0, limit));
}

/**
 * Atomically mark an alert as fired, and queue its message in the same write if the owner has Telegram,
 * so a crash right after this cannot lose it. Returns false if another run already did.
 */
export async function claimAlert(id: string, price: number, asOf: string, queue: boolean): Promise<boolean> {
  const now = new Date().toISOString();
  const patch = { triggered_at: now, triggered_price: price, triggered_asof: asOf, delivery: (queue ? 'pending' : 'none') as AlertDelivery, attempts: 0, next_attempt_at: queue ? now : null };
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('alerts').update(patch).eq('id', id).is('triggered_at', null).select('id'), 'alert claim');
    return (data?.length ?? 0) > 0;
  }
  const f = readFile();
  const a = f.alerts?.[id];
  if (!a || a.triggered_at) return false;
  Object.assign(a, patch);
  writeFile(f);
  return true;
}

/**
 * Change a pending delivery, but only if nobody else has since `attempts` was read. Used both to reserve a send
 * (attempts + 1, due time pushed ahead) and to record its result. Returns false if it was taken or deleted.
 */
export async function updateDelivery(id: string, attempts: number, patch: Partial<Pick<AlertRow, 'delivery' | 'attempts' | 'next_attempt_at' | 'notified'>>): Promise<boolean> {
  const db = supabase();
  if (db) {
    const { data } = must(await db.from('alerts').update(patch).eq('id', id).eq('delivery', 'pending').eq('attempts', attempts).select('id'), 'delivery update');
    return (data?.length ?? 0) > 0;
  }
  const f = readFile();
  const a = f.alerts?.[id];
  if (!a || a.delivery !== 'pending' || a.attempts !== attempts) return false;
  Object.assign(a, patch);
  writeFile(f);
  return true;
}
