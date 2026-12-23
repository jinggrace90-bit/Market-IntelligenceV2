/** Notebook storage: my observations and other people's views. Kept in this browser only. No network, no database. */
export type Verdict = 'held' | 'failed' | 'unclear';
interface Saved { id: string; createdAt: string; updatedAt?: string; sym: string; reviewOn: string; price: number | null; priceAsOf: string | null; source: string | null } // price: what the chart showed when it was written
export interface Note extends Saved {
  day: string; range: string; fact: string; view: string; question: string; unclear: boolean;
  review?: { at: string; verdict: Verdict; counter: string; fix: string };
}
export interface View extends Saved {
  author: string; link: string; published: string; view: string; evidence: string; horizon: string; question: string;
  review?: { at: string; verdict: Verdict; result: string };
}

type Obj = Record<string, unknown>;
const MAX_TEXT = 5000;
const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_TEXT;
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const isTime = (v: unknown): v is string => typeof v === 'string' && v.length < 40 && Number.isFinite(Date.parse(v));
const isVerdict = (v: unknown): v is Verdict => v === 'held' || v === 'failed' || v === 'unclear';

/** "example.com/a" -> "https://example.com/a". Only web links; null when it is not one. */
export function webLink(raw: string): string | null {
  const s = raw.trim();
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s}`);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') && u.href.length <= 2000 ? u.href : null;
  } catch { return null; }
}

/* Items are rebuilt from known fields only, because an imported file can contain anything. */
function saved(x: Obj): Saved | null {
  if (!isText(x.id) || !x.id || !isTime(x.createdAt) || typeof x.sym !== 'string' || !/^[A-Za-z0-9.^=\-]{1,15}$/.test(x.sym) || !isDay(x.reviewOn)) return null;
  const priced = typeof x.price === 'number' && Number.isFinite(x.price) && isTime(x.priceAsOf);
  return {
    id: x.id, createdAt: x.createdAt, ...(isTime(x.updatedAt) ? { updatedAt: x.updatedAt } : {}), sym: x.sym, reviewOn: x.reviewOn,
    price: priced ? (x.price as number) : null, priceAsOf: priced ? (x.priceAsOf as string) : null, source: isText(x.source) ? x.source : null,
  };
}
export function cleanNote(v: unknown): Note | null {
  const x = (v ?? {}) as Obj, s = saved(x), r = x.review as Obj | undefined;
  if (!s || !isDay(x.day) || !isText(x.fact) || !isText(x.view) || !isText(x.question)) return null;
  if (r && !(isTime(r.at) && isVerdict(r.verdict) && isText(r.counter) && isText(r.fix))) return null;
  return {
    ...s, day: x.day, range: isText(x.range) ? x.range : '', fact: x.fact, view: x.view, question: x.question, unclear: x.unclear === true,
    ...(r ? { review: { at: r.at as string, verdict: r.verdict as Verdict, counter: r.counter as string, fix: r.fix as string } } : {}),
  };
}
export function cleanView(v: unknown): View | null {
  const x = (v ?? {}) as Obj, s = saved(x), r = x.review as Obj | undefined;
  if (!s || !isText(x.author) || !isText(x.link) || (x.link && webLink(x.link) !== x.link) || !isDay(x.published) || !isText(x.view) || !isText(x.evidence) || !isText(x.horizon) || !isText(x.question)) return null;
  if (r && !(isTime(r.at) && isVerdict(r.verdict) && isText(r.result))) return null;
  return {
    ...s, author: x.author, link: x.link, published: x.published, view: x.view, evidence: x.evidence, horizon: x.horizon, question: x.question,
    ...(r ? { review: { at: r.at as string, verdict: r.verdict as Verdict, result: r.result as string } } : {}),
  };
}

export const CHANGED = 'mi-notebook'; // tells the other lists on this page to read again; other tabs get the browser's own "storage" event
export interface Store<T> { key: string; read: () => T[] | null; update: (fn: (n: T[]) => T[]) => boolean }
function makeStore<T>(key: string, clean: (v: unknown) => T | null): Store<T> {
  /** null = storage holds something we cannot read. Nothing may then be written, or it would be destroyed. */
  const read = (): T[] | null => {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return [];
      const v = JSON.parse(raw);
      const out = Array.isArray(v) ? v.map(clean) : [null];
      return out.every((x) => x !== null) ? (out as T[]) : null;
    } catch { return null; }
  };
  /** Reads again first, so items from another open tab survive. False = nothing was saved. */
  const update = (fn: (n: T[]) => T[]): boolean => {
    const cur = read();
    if (!cur) return false;
    try { window.localStorage.setItem(key, JSON.stringify(fn(cur))); } catch { return false; } // full or blocked storage
    window.dispatchEvent(new Event(CHANGED));
    return true;
  };
  return { key, read, update };
}
export const noteStore = makeStore('mi.notes.v1', cleanNote);
export const viewStore = makeStore('mi.views.v1', cleanView);

/* ---------- backup file ---------- */
export const backupText = (observations: Note[], views: View[]) => JSON.stringify({ app: 'market-intelligence', version: 1, exportedAt: new Date().toISOString(), observations, views }, null, 2);

const stamp = (x: Saved & { review?: { at: string } }) => Math.max(...[x.createdAt, x.updatedAt, x.review?.at].map((t) => (t ? Date.parse(t) : 0)));
function merge<T extends Saved>(cur: T[], incoming: T[]): { list: T[]; added: number; updated: number } {
  const byId = new Map(cur.map((x) => [x.id, x]));
  let added = 0, updated = 0;
  for (const x of incoming) {
    const old = byId.get(x.id);
    if (!old) added++; else if (stamp(x) > stamp(old)) updated++; else continue;
    byId.set(x.id, x);
  }
  return { list: [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), added, updated };
}

export type ImportResult = { added: number; updated: number; unreadable: number } | { error: string };
/** Adds a backup to what is here: nothing is deleted, and of two copies of one item the newer stays. Also accepts the older observations-only file. */
export function importBackup(text: string): ImportResult {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return { error: 'This is not a backup file from this site.' }; }
  const o = (Array.isArray(v) ? { observations: v } : v) as { observations?: unknown; views?: unknown } | null;
  const rawN = o?.observations ?? [], rawV = o?.views ?? [];
  if (!o || typeof o !== 'object' || (!o.observations && !o.views) || !Array.isArray(rawN) || !Array.isArray(rawV)) return { error: 'This is not a backup file from this site.' };
  const n = rawN.map(cleanNote).filter((x) => x !== null), w = rawV.map(cleanView).filter((x) => x !== null);
  const curN = noteStore.read(), curV = viewStore.read();
  if (!curN || !curV) return { error: 'Nothing imported: the notes already in this browser could not be read.' };
  const a = merge(curN, n), b = merge(curV, w);
  if (!noteStore.update(() => a.list)) return { error: 'Nothing imported: this browser’s storage is blocked or full.' };
  if (!viewStore.update(() => b.list)) { noteStore.update(() => curN); return { error: 'Nothing imported: this browser’s storage is blocked or full.' }; }
  return { added: a.added + b.added, updated: a.updated + b.updated, unreadable: rawN.length + rawV.length - n.length - w.length };
}
