'use client';
import { useEffect, useMemo, useState } from 'react';
import { AMBER, colorOf, dirMark, DOWN, fmt, hhmm, inMin, pctStr, UP } from '@/lib/format';
import { useSymbolSearch } from './useSymbolSearch';
import { displaySymbol, GROUPS } from '@/lib/instruments';
import { isOfficialActual } from '@/lib/blsActuals';
import { balanced, isOfficial, NEWS_SOURCES } from '@/lib/newsSources';
import { matchMacro, matchSymbol } from '@/lib/newsMatch';
import type { AccountState, EarningsEvent, EconEvent, Inst, NewsItem, Quote } from '@/lib/types';
import { Ago, useNow } from './hooks';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pill = (on: boolean) => ({ height: 32, padding: '0 14px', borderRadius: 22, border: `1px solid ${on ? 'var(--fg)' : 'var(--line4)'}`, background: on ? 'var(--fg)' : 'transparent', color: on ? 'var(--bg)' : 'var(--fg)', fontSize: 13, cursor: 'pointer' }) as const;
const xIcon = <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }}><path d="M17 7 7 17M7 7l10 10" /></svg>;

/* ------------------------------------------------------------------ Watchlist */
interface WatchProps {
  list: Inst[];
  addedIds: Set<string>;
  quotes: Record<string, Quote>;
  currentId: string;
  onPick: (inst: Inst) => void;
  onAdd: (inst: Inst) => void;
  onRemove: (id: string) => void;
}

export function WatchlistPanel({ list, addedIds, quotes, currentId, onPick, onAdd, onRemove }: WatchProps) {
  const [query, setQuery] = useState('');
  const { qq, results, searching, searchFailed } = useSymbolSearch(query, list);

  return (
    <>
      <div style={{ padding: '14px 16px 10px' }}>
        <label htmlFor="mi-wl-search" style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>Add a symbol</label>
        <input id="mi-wl-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search Yahoo Finance — AAPL, NVDA, ^HSI…" autoComplete="off"
          style={{ width: '100%', height: 40, padding: '0 12px', background: 'var(--bg)', border: '1px solid var(--line4)', borderRadius: 8, color: 'var(--fg)', fontSize: 14 }} />
      </div>
      <div style={{ flexGrow: 1, overflowY: 'auto', padding: '0 8px 16px' }}>
        {qq ? (
          <>
            {results.map((x) => {
              const inList = list.some((y) => y.id === x.id);
              return (
                <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 4px 4px 12px', borderRadius: 8 }}>
                  <button onClick={() => onPick(x)} className="btn" style={{ flexGrow: 1, minWidth: 0, minHeight: 44, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2, background: 'none', border: 'none', color: 'var(--fg)', textAlign: 'left', padding: 0 }}>
                    <span style={{ fontSize: 14, fontWeight: 500 }}>{displaySymbol(x.id)}</span>
                    <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name} · {x.exch || x.kind}</span>
                  </button>
                  <button onClick={() => { onAdd(x); setQuery(''); }} disabled={inList} aria-label={inList ? `${displaySymbol(x.id)} is already in your watchlist` : `Add ${displaySymbol(x.id)} to watchlist`}
                    style={{ height: 32, padding: '0 12px', borderRadius: 6, border: `1px solid ${inList ? 'var(--line2)' : 'var(--line4)'}`, background: 'none', color: inList ? 'var(--muted)' : 'var(--fg)', fontSize: 13, cursor: inList ? 'default' : 'pointer' }}>
                    {inList ? 'In list' : 'Add'}
                  </button>
                </div>
              );
            })}
            {searching && results.length === 0 && <p style={{ margin: 0, padding: '20px 12px', fontSize: 13, color: 'var(--soft)' }}>Searching…</p>}
            {!searching && results.length === 0 && <p style={{ margin: 0, padding: '20px 12px', fontSize: 13, color: 'var(--soft)' }}>{searchFailed ? 'Search is unavailable right now.' : `No match for “${qq}”. Try a ticker such as MSFT or a Yahoo code such as ^HSI.`}</p>}
          </>
        ) : (
          <>
            {GROUPS.map((g) => {
              const rows = list.filter((x) => x.group === g);
              if (!rows.length) return null;
              return (
                <div key={g}>
                  <h3 style={{ margin: 0, padding: '14px 12px 6px', fontSize: 12, fontWeight: 500, color: 'var(--muted)' }}>{g}</h3>
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                    {rows.map((x) => {
                      const q = quotes[x.id], sel = x.id === currentId;
                      return (
                        <li key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button onClick={() => onPick(x)} aria-current={sel} className="btn"
                            style={{ flexGrow: 1, minWidth: 0, height: 44, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 88px 84px', gap: 8, alignItems: 'center', padding: '0 12px', background: sel ? 'var(--line)' : 'transparent', border: 'none', borderRadius: 8, color: 'var(--fg)', textAlign: 'left' }}>
                            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                              <span style={{ fontSize: 13, fontWeight: 500 }}>{displaySymbol(x.id)}</span>
                              <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name}</span>
                            </span>
                            <span className="num" style={{ fontSize: 13, textAlign: 'right' }}>{q ? fmt(q.price, x.dp) : '—'}</span>
                            <span className="num" style={{ fontSize: 13, textAlign: 'right', color: q ? colorOf(q.change) : 'var(--muted)' }}>{q ? `${dirMark(q.change)} ${pctStr(q.changePct)}` : '—'}</span>
                          </button>
                          {addedIds.has(x.id) && (
                            <button onClick={() => onRemove(x.id)} aria-label={`Remove ${displaySymbol(x.id)} from watchlist`} className="btn" style={{ width: 36, height: 36, flexShrink: 0, border: 'none', background: 'none', borderRadius: 6, color: 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{xIcon}</button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            <p style={{ margin: '16px 12px 0', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>Added symbols are saved in this browser.</p>
          </>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Calendar */
function dayStart(d: Date): number { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

export function CalendarPanel({ events }: { events: EconEvent[] }) {
  const now = useNow(30000);
  const [day, setDay] = useState<number | null>(null);
  const [impact, setImpact] = useState<'all' | 'med' | 'high'>('all');

  const dNow = new Date(now);
  const todayIdx = dNow.getDay(), selDay = day === null ? todayIdx : day;
  const monday = dayStart(dNow) - ((todayIdx + 6) % 7) * 86400000;
  const tzOff = -dNow.getTimezoneOffset() / 60;
  const tzLabel = 'GMT' + (tzOff >= 0 ? '+' : '−') + Math.abs(tzOff);

  const byDay = useMemo(() => {
    const out: EconEvent[][] = [[], [], [], [], [], [], []];
    for (const e of events) {
      const t = new Date(e.ts).getTime();
      const i = Math.floor((dayStart(new Date(t)) - monday) / 86400000);
      if (i >= 0 && i < 7) out[i].push(e);
    }
    return out;
  }, [events, monday]);

  const dows = [1, 2, 3, 4, 5, 6, 0];
  const minImp = impact === 'high' ? 3 : impact === 'med' ? 2 : 1;
  const selIdx = dows.indexOf(selDay);
  const evs = byDay[selIdx].filter((e) => e.impact >= minImp);
  const isToday = selDay === todayIdx;
  const hasActual = events.some((e) => e.actual);
  const nowMin = dNow.getHours() * 60 + dNow.getMinutes();

  const rows: ({ now: true } | { now?: false; e: EconEvent })[] = [];
  let placed = !isToday;
  for (const e of evs) {
    if (!placed && new Date(e.ts).getTime() > now) { rows.push({ now: true }); placed = true; }
    rows.push({ e });
  }
  if (!placed && evs.length) rows.push({ now: true });

  return (
    <>
      <div role="group" aria-label="Day" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0,1fr))', gap: 4, padding: '14px 16px 10px' }}>
        {dows.map((dow, i) => {
          const dt = new Date(monday + i * 86400000), on = dow === selDay, n = byDay[i].length;
          return (
            <button key={dow} onClick={() => setDay(dow)} aria-pressed={on} className="btn"
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, position: 'relative', minHeight: 60, padding: '6px 0', borderRadius: 8, background: on ? 'var(--line)' : 'transparent', border: `1px solid ${dow === todayIdx ? 'var(--line4)' : 'var(--line)'}`, color: 'var(--fg)' }}>
              <span style={{ fontSize: 12, color: dow === todayIdx ? 'var(--fg)' : 'var(--soft)', fontWeight: dow === todayIdx ? 600 : 400 }}>{dow === todayIdx ? 'Today' : DOW[dow]}</span>
              <span className="num" style={{ fontSize: 15, fontWeight: 500 }}>{dt.getDate()}</span>
              <span className="num" style={{ fontSize: 11, color: 'var(--muted)' }}>{n || '—'}</span>
              <span className="sr-only">{` events, ${DOW[dow]} ${MONTHS[dt.getMonth()]}`}</span>
            </button>
          );
        })}
      </div>
      <div role="group" aria-label="Impact filter" style={{ display: 'flex', gap: 6, padding: '0 16px 12px' }}>
        {([['all', 'All'], ['med', 'Medium +'], ['high', 'High']] as const).map(([k, label]) => (
          <button key={k} onClick={() => setImpact(k)} aria-pressed={impact === k} style={pill(impact === k)}>{label}</button>
        ))}
      </div>
      <div role="table" tabIndex={0} aria-label={`Economic events, ${DOW[selDay]}`} style={{ flexGrow: 1, overflowY: 'auto', fontSize: 13 }}>
        <div role="rowgroup" style={{ position: 'sticky', top: 0, background: 'var(--raised)' }}>
          <div role="row" className="mi-evhead" style={{ display: 'grid', gridTemplateColumns: '64px minmax(0,1fr) 58px 58px 58px', gap: 8, padding: '8px 16px', fontSize: 12, color: 'var(--soft)', borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)' }}>
            <span role="columnheader">Time</span><span role="columnheader">Event</span>
            <span role="columnheader" style={{ textAlign: 'right' }}>Actual</span><span role="columnheader" style={{ textAlign: 'right' }}>Fcst</span><span role="columnheader" style={{ textAlign: 'right' }}>Prior</span>
          </div>
        </div>
        <div role="rowgroup">
          {rows.map((r, i) => {
            if (r.now) {
              return (
                <div key={'now' + i} role="row" aria-label={`Now, ${hhmm(nowMin)}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px', height: 22 }}>
                  <span role="cell" className="num" style={{ fontSize: 12, fontWeight: 600 }}>{hhmm(nowMin)}</span>
                  <span aria-hidden="true" style={{ flexGrow: 1, height: 1, background: 'var(--fg)', opacity: 0.7 }} />
                </div>
              );
            }
            const e = r.e, t = new Date(e.ts), tMin = t.getHours() * 60 + t.getMinutes();
            const past = t.getTime() <= now, diff = Math.round((t.getTime() - now) / 60000), soon = !past && diff <= 180;
            const act = e.actual || '—';
            const lit = AMBER, dim = '#3a4048';
            return (
              <div key={e.id} role="row" className="mi-evrow" style={{ display: 'grid', gridTemplateColumns: '64px minmax(0,1fr) 58px 58px 58px', columnGap: 8, rowGap: 6, alignItems: 'center', padding: '10px 16px', borderBottom: '1px solid #1d2126', opacity: past && !e.actual ? 0.82 : 1 }}>
                <span role="cell" className="num mi-evtime" style={{ gridRow: '1 / 3', alignSelf: 'start', color: 'var(--soft)' }}>{hhmm(tMin)}{soon && <span style={{ display: 'block', fontSize: 11, color: AMBER, whiteSpace: 'nowrap' }}>{inMin(diff)}</span>}</span>
                <span role="cell" className="mi-evname" title={e.name} style={{ gridColumn: '2 / 6', fontSize: 14, lineHeight: 1.35 }}><span>{e.name}</span>{isOfficialActual(e) && <> <span title="Result from the US Bureau of Labor Statistics" style={{ fontSize: 11, border: '1px solid var(--line4)', borderRadius: 4, padding: '0 4px', whiteSpace: 'nowrap' }}>Official</span></>}</span>
                <span role="cell" className="mi-evmeta" style={{ gridColumn: 2, display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span className="num" style={{ fontSize: 11, border: '1px solid var(--line4)', borderRadius: 4, padding: '0 4px', flexShrink: 0 }}>{e.country}</span>
                  <span role="img" aria-label={['Low', 'Medium', 'High'][e.impact - 1] + ' impact'} style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 10, flexShrink: 0 }}>
                    <span style={{ width: 3, height: 4, background: lit }} /><span style={{ width: 3, height: 7, background: e.impact >= 2 ? lit : dim }} /><span style={{ width: 3, height: 10, background: e.impact >= 3 ? lit : dim }} />
                  </span>
                </span>
                <span role="cell" className="num" style={{ textAlign: 'right', fontWeight: e.actual ? 500 : 400, color: e.actual ? 'var(--fg)' : 'var(--muted)' }}>{act}</span>
                <span role="cell" className="num" style={{ textAlign: 'right', color: 'var(--soft)' }}>{e.forecast || '—'}</span>
                <span role="cell" className="num" style={{ textAlign: 'right', color: 'var(--soft)' }}>{e.prior || '—'}</span>
              </div>
            );
          })}
        </div>
          {rows.length === 0 && (
            <p style={{ margin: 0, padding: '28px 16px', color: 'var(--soft)' }}>
              {events.length === 0 ? 'No calendar data yet. It fills in after the calendar job runs.' : selDay === 0 || selDay === 6 ? 'Weekend — no scheduled releases.' : 'No events at this impact level.'}
            </p>
          )}
      </div>
      <p style={{ margin: 0, padding: '10px 16px', fontSize: 12, color: 'var(--muted)', borderTop: '1px solid var(--line)' }}>
        {events.length ? 'ForexFactory (unofficial mirror)' : 'Economic calendar'} · times in {tzLabel} · Fcst = forecast, Prior = previous reading · {hasActual ? 'Actual from MQL5 (unofficial), or from the US Bureau of Labor Statistics where marked Official; can appear hours after the release; — = not available' : 'actual results are not available right now'}
      </p>
    </>
  );
}

/** Local "20:30" for an event. Browser only. */
export const clock = (ts: string) => { const t = new Date(ts); return hhmm(t.getHours() * 60 + t.getMinutes()); };

/** Today's medium and high impact events for the symbol's home market, in time order. */
export function eventsToday(events: EconEvent[], now: number, sess: Inst['sess']): EconEvent[] {
  const day = dayStart(new Date(now)), home = sess === 'hk' ? ['CN', 'HK'] : ['US'];
  return events.filter((e) => e.impact >= 2 && home.includes(e.country) && dayStart(new Date(e.ts)) === day).sort((a, b) => a.ts.localeCompare(b.ts));
}

/** Next medium/high event for the "Next:" button in the header. */
export function nextEvent(events: EconEvent[], now: number): { name: string; when: string; impact: number } | null {
  const e = events.filter((x) => x.impact >= 2 && new Date(x.ts).getTime() > now).sort((a, b) => a.ts.localeCompare(b.ts))[0];
  if (!e) return null;
  const mins = Math.round((new Date(e.ts).getTime() - now) / 60000);
  return { name: `${e.name} (${e.country})`, when: mins < 60 * 48 ? inMin(mins) : new Date(e.ts).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), impact: e.impact };
}

/* ------------------------------------------------------------------ News */
interface AiRead { ai_tone: string; ai_impact: string; ai_summary: string; tickers: string[] }
type AiState = { status: 'loading' } | { status: 'error'; message: string };

export type NewsFilter = 'symbol' | 'macro' | 'official' | 'all';

export function NewsPanel({ news, account, inst, filter, onFilter }: { news: NewsItem[]; account: AccountState; inst: Inst; filter: NewsFilter; onFilter: (f: NewsFilter) => void }) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [reads, setReads] = useState<Record<number, AiRead>>({}); // results fetched in this session
  const [ai, setAi] = useState<Record<number, AiState>>({});

  // Merge: what the database already has + what this visitor just requested.
  const items = news.map((n) => (reads[n.id] ? { ...n, ...reads[n.id] } : n));
  const bySymbol = items.flatMap((n) => { const why = matchSymbol(n, inst); return why ? [{ n, why }] : []; });
  const byMacro = items.flatMap((n) => { const why = matchMacro(n); return why ? [{ n, why }] : []; });
  const all = balanced(items);
  const byOfficial = items.filter((n) => isOfficial(n.source));
  const list: { n: NewsItem; why: string | null }[] = filter === 'symbol' ? bySymbol : filter === 'macro' ? byMacro : (filter === 'official' ? byOfficial : all).map((n) => ({ n, why: null }));
  const sym = displaySymbol(inst.id);

  const analyze = async (id: number) => {
    setAi((s) => ({ ...s, [id]: { status: 'loading' } }));
    try {
      const r = await fetch('/api/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Could not analyse this headline.');
      setReads((s) => ({ ...s, [id]: { ai_tone: j.ai_tone, ai_impact: j.ai_impact, ai_summary: j.ai_summary, tickers: j.tickers ?? [] } }));
      setAi((s) => { const { [id]: _drop, ...rest } = s; return rest; });
    } catch (e) {
      setAi((s) => ({ ...s, [id]: { status: 'error', message: (e as Error).message } }));
    }
  };

  return (
    <>
      <div role="group" aria-label="News filter" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '14px 16px 10px' }}>
        {([['symbol', sym, bySymbol.length], ['macro', 'Macro', byMacro.length], ['official', 'Official', byOfficial.length], ['all', 'All', all.length]] as const).map(([k, label, count]) => (
          <button key={k} onClick={() => onFilter(k)} aria-pressed={filter === k} aria-label={k === 'symbol' ? `Related to ${label}, ${count} stories` : `${label}, ${count} stories`} style={{ ...pill(filter === k), padding: '0 10px' }}><span>{label}</span> <span className="num" style={{ opacity: 0.7 }}>{count}</span></button>
        ))}
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, flexGrow: 1, overflowY: 'auto' }}>
        {list.map(({ n, why }) => {
          const isOpen = !!open[n.id], st = ai[n.id];
          const toneColor = n.ai_tone === 'Bullish' ? UP : n.ai_tone === 'Bearish' ? DOWN : 'var(--soft)';
          return (
            <li key={n.id} style={{ padding: '14px 16px', borderBottom: '1px solid #1d2126', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button onClick={() => setOpen((o) => ({ ...o, [n.id]: !o[n.id] }))} aria-expanded={isOpen} className="btn" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 0, border: 'none', background: 'none', color: 'var(--fg)', textAlign: 'left' }}>
                <span style={{ fontSize: 14, lineHeight: 1.4 }}>{n.title}</span>
                <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 10px', fontSize: 12, color: 'var(--muted)' }}>
                  <span>{n.source}</span>{isOfficial(n.source) && <span style={{ color: 'var(--fg)', border: '1px solid var(--line4)', borderRadius: 4, padding: '0 6px' }}>Official</span>}<span aria-hidden="true">·</span><span><Ago ts={n.published_at} /></span>
                  {n.ai_tone && <span style={{ color: toneColor, border: `1px solid ${toneColor}`, borderRadius: 4, padding: '0 6px' }} title="AI-generated">AI · {n.ai_tone}</span>}
                  {(n.tickers ?? []).slice(0, 4).map((t) => <span key={t} className="num" style={{ color: 'var(--fg)' }}>{t}</span>)}
                </span>
                {why && <span style={{ fontSize: 12, color: 'var(--soft)' }}>{`Matched: ${why}`}</span>}
              </button>
              {isOpen && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 12px', background: 'var(--bg)', borderRadius: 8, fontSize: 13, lineHeight: 1.5 }}>
                  {n.summary && <span style={{ color: 'var(--soft)' }}>{n.summary}</span>}
                  {n.ai_summary ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: n.summary ? 8 : 0, borderTop: n.summary ? '1px solid var(--line)' : 'none' }}>
                      <span style={{ fontSize: 12, color: 'var(--muted)' }}>AI read (Groq) · generated by AI, may be wrong, not advice</span>
                      <span>{n.ai_summary}</span>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {account.user ? (
                      <button onClick={() => analyze(n.id)} disabled={st?.status === 'loading'} className="btn"
                        style={{ alignSelf: 'flex-start', height: 32, padding: '0 14px', borderRadius: 6, border: '1px solid var(--line4)', background: 'var(--panel)', color: 'var(--fg)', fontSize: 13, cursor: st?.status === 'loading' ? 'default' : 'pointer' }}>
                        {st?.status === 'loading' ? 'Analyzing…' : 'Analyze with AI'}
                      </button>
                      ) : account.enabled ? (
                        <a href="/api/auth/google" className="btn" style={{ ...linkBtn, alignSelf: 'flex-start', height: 32 }}>Sign in to analyze with AI</a>
                      ) : null}
                      <span style={{ fontSize: 12, color: st?.status === 'error' ? AMBER : 'var(--muted)' }} role={st?.status === 'error' ? 'alert' : undefined}>
                        {st?.status === 'error' ? st.message
                          : account.user ? 'Sends this headline to Groq, an AI service. Free but limited; the result is saved and shared.'
                          : account.enabled ? 'AI analysis needs an account. Results already generated are visible to everyone.'
                          : account.loaded ? 'AI analysis needs sign-in, which is not set up on this site.' : ''}
                      </span>
                    </div>
                  )}
                  <a href={n.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>Open on {n.source} ↗</a>
                </div>
              )}
            </li>
          );
        })}
        {list.length === 0 && (
          <li style={{ padding: '28px 16px', color: 'var(--soft)', fontSize: 13, lineHeight: 1.5 }}>
            {news.length === 0 ? 'No news yet. It fills in after the news job runs.' : (
              <>
                <p style={{ margin: '0 0 12px' }}>{filter === 'symbol' ? `None of the latest ${items.length} headlines mention ${sym} or its usual topics.` : filter === 'official' ? 'No official releases available right now.' : `None of the latest ${items.length} headlines are about the economy.`}</p>
                <button onClick={() => onFilter('all')} className="btn" style={linkBtn}>View all news</button>
              </>
            )}
          </li>
        )}
      </ul>
      <p style={{ margin: 0, padding: '10px 16px', fontSize: 12, color: 'var(--muted)', borderTop: '1px solid var(--line)' }}>
        RSS · {NEWS_SOURCES.map((s) => s.name).join(', ')} · Official = published by the institution itself · checked every 10 min · All is limited per source · filters match keywords, so some stories can be missed · AI runs only when a signed-in user clicks “Analyze with AI”
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ Alerts */
export interface AlertRule {
  id?: string; // present once saved on the server (signed-in users)
  sym: string;
  y?: string; // Yahoo symbol, needed so the server can price it
  cond: 'above' | 'below';
  val: number;
  triggered_at?: string | null;
  triggered_price?: number | null;
  delivery?: 'none' | 'pending' | 'sent' | 'failed' | 'blocked' | 'unknown' | null;
}

interface AlertProps {
  inst: Inst;
  price: number | null;
  alerts: AlertRule[];
  priceOf: (id: string) => { price: number | null; dp: number };
  account: AccountState;
  error: string | null;
  onCreate: (r: AlertRule) => void;
  onDelete: (r: AlertRule, idx: number) => void;
  onRefreshAccount: () => void;
  signingOut: boolean;
  onSignOut: () => void;
}

const SMALL = { fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' } as const;
const linkBtn = { height: 36, padding: '0 12px', borderRadius: 8, border: '1px solid var(--line4)', background: 'transparent', color: 'var(--fg)', fontSize: 13, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' } as const;

function AccountBox({ account, onRefreshAccount, signingOut, onSignOut }: Pick<AlertProps, 'account' | 'onRefreshAccount' | 'signingOut' | 'onSignOut'>) {
  const [tgUrl, setTgUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const linked = !!account.user?.telegram;

  // While the Telegram link is open, check every 3s whether the bot has seen it.
  useEffect(() => {
    if (!tgUrl || linked) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') onRefreshAccount(); }, 3000);
    const stop = setTimeout(() => setTgUrl(null), 15 * 60_000);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [tgUrl, linked, onRefreshAccount]);
  useEffect(() => { if (linked) setTgUrl(null); }, [linked]);

  const call = async (method: 'POST' | 'DELETE') => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch('/api/telegram/link', { method });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Something went wrong.');
      if (method === 'POST') setTgUrl(j.url); else onRefreshAccount();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const box = { margin: '0 16px 4px', padding: 14, border: '1px solid var(--line2)', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 10 } as const;

  if (!account.loaded || !account.enabled) return null;
  if (!account.user) {
    return (
      <div style={box}>
        <div style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.5 }}>Sign in to keep alerts on our server. They then keep running when this page is closed, and sync across your devices.</div>
        <a href="/api/auth/google" className="btn" style={{ ...linkBtn, alignSelf: 'flex-start', background: 'var(--fg)', color: 'var(--bg)', fontWeight: 600 }}>Sign in with Google</a>
      </div>
    );
  }
  return (
    <div style={box}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
        <span style={{ fontSize: 13, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.user.email}</span>
        <button disabled={signingOut} onClick={onSignOut} className="btn" style={{ ...linkBtn, height: 32, flexShrink: 0 }}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
      </div>
      {account.telegramEnabled ? (
        linked ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
            <span style={{ fontSize: 13, color: UP }}>Telegram connected</span>
            <button onClick={() => call('DELETE')} disabled={busy} className="btn" style={{ ...linkBtn, height: 32 }}>Disconnect</button>
          </div>
        ) : tgUrl ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <a href={tgUrl} target="_blank" rel="noopener noreferrer" className="btn" style={{ ...linkBtn, alignSelf: 'flex-start', background: 'var(--fg)', color: 'var(--bg)', fontWeight: 600 }}>Open Telegram and press Start</a>
            <span style={SMALL} role="status">Waiting for you to press Start in Telegram. This link works once and expires in 15 minutes.</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={SMALL}>Get a Telegram message when an alert triggers.</span>
            <button onClick={() => call('POST')} disabled={busy} className="btn" style={{ ...linkBtn, alignSelf: 'flex-start' }}>Connect Telegram</button>
          </div>
        )
      ) : <span style={SMALL}>Telegram notifications are not set up on this site yet. Triggered alerts still show here.</span>}
      {err && <span role="alert" style={{ ...SMALL, color: AMBER }}>{err}</span>}
    </div>
  );
}

const VIA: Record<NonNullable<AlertRule['delivery']>, string> = {
  none: '', // no Telegram linked when it fired
  pending: ' · sending to Telegram…',
  sent: ' · Telegram sent',
  failed: ' · Telegram not confirmed, gave up',
  blocked: ' · Telegram blocked: unblock the bot or reconnect',
  unknown: ' · Telegram delivery unknown',
};

function stateOf(a: AlertRule, hit: boolean, user: boolean): { text: string; color: string } {
  if (a.triggered_at) {
    const when = new Date(a.triggered_at).toISOString().replace('T', ' ').slice(5, 16) + ' UTC';
    const via = a.delivery ? VIA[a.delivery] : '';
    return { text: `Triggered ${when}${a.triggered_price != null ? ` at ${a.triggered_price}` : ''}${via}`, color: AMBER };
  }
  if (!user && hit) return { text: 'Triggered', color: AMBER };
  return { text: user ? 'Watching (checked every 5 min)' : 'Watching', color: 'var(--muted)' };
}

export function AlertsPanel({ inst, price, alerts, priceOf, account, error, onCreate, onDelete, onRefreshAccount, signingOut, onSignOut }: AlertProps) {
  const [cond, setCond] = useState<'above' | 'below'>('above');
  const [val, setVal] = useState('');
  const dflt = price == null ? '' : fmt(price * (cond === 'above' ? 1.01 : 0.99), inst.dp).replace(/,/g, '');
  const signedIn = !!account.user;
  return (
    <>
      <div style={{ paddingTop: 16 }}><AccountBox account={account} onRefreshAccount={onRefreshAccount} signingOut={signingOut} onSignOut={onSignOut} /><p style={{ ...SMALL, marginInline: 16 }}>When signed in, alerts sync across devices. Your watchlist stays in this browser.</p></div>
      <form onSubmit={(e) => { e.preventDefault(); const v = parseFloat(val === '' ? dflt : val); if (!isFinite(v)) return; onCreate({ sym: inst.id, y: inst.y, cond, val: v }); setVal(''); }} style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}>
        <div style={{ fontSize: 13, color: 'var(--soft)' }}>Alert me when <strong style={{ color: 'var(--fg)' }}>{displaySymbol(inst.id)}</strong> is</div>
        <div role="group" aria-label="Condition" style={{ display: 'flex', gap: 6 }}>
          {(['above', 'below'] as const).map((c) => (
            <button type="button" key={c} onClick={() => setCond(c)} aria-pressed={cond === c} className="btn"
              style={{ flexGrow: 1, height: 40, borderRadius: 8, border: `1px solid ${cond === c ? 'var(--fg)' : 'var(--line4)'}`, background: cond === c ? 'var(--fg)' : 'transparent', color: cond === c ? 'var(--bg)' : 'var(--fg)', fontSize: 14 }}>
              {c === 'above' ? 'Above' : 'Below'}
            </button>
          ))}
        </div>
        <label htmlFor="mi-alert-val" style={{ fontSize: 12, color: 'var(--muted)' }}>Price ({displaySymbol(inst.id)} now {price == null ? '—' : fmt(price, inst.dp)})</label>
        <input id="mi-alert-val" type="number" step="any" value={val === '' ? dflt : val} onChange={(e) => setVal(e.target.value)} className="num" style={{ height: 40, padding: '0 12px', background: 'var(--bg)', border: '1px solid var(--line4)', borderRadius: 8, color: 'var(--fg)', fontSize: 15 }} />
        <button type="submit" className="btn" style={{ height: 44, borderRadius: 8, border: 'none', background: 'var(--fg)', color: 'var(--bg)', fontSize: 14, fontWeight: 600 }}>Create alert</button>
        {error && <span role="alert" style={{ ...SMALL, color: AMBER }}>{error}</span>}
      </form>
      <div role="region" aria-label="Your alerts" tabIndex={0} style={{ flexGrow: 1, overflowY: 'auto', borderTop: '1px solid var(--line)' }}>
        {alerts.length === 0 && <p style={{ margin: 0, padding: '20px 16px', fontSize: 13, lineHeight: 1.5, color: 'var(--soft)' }}>No alerts yet.{signedIn ? ' Each alert fires once, then stays here as a record until you delete it.' : ' Without an account, alerts are saved in this browser only and are checked while this page is open. They don’t sync and nothing is sent.'}</p>}
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {alerts.map((a, idx) => {
            const { price: p, dp } = priceOf(a.sym);
            const hit = p != null && (a.cond === 'above' ? p >= a.val : p <= a.val);
            const st = stateOf(a, hit, signedIn);
            return (
              <li key={a.id ?? idx} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 8px 12px 16px', borderBottom: '1px solid #1d2126' }}>
                <span style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className="num" style={{ fontSize: 14 }}>{displaySymbol(a.sym)} {a.cond === 'above' ? '≥' : '≤'} {fmt(a.val, dp)}</span>
                  <span style={{ fontSize: 12, color: st.color }}>{st.text}{!a.triggered_at && <> · now {p == null ? '—' : fmt(p, dp)}</>}</span>
                </span>
                <button onClick={() => onDelete(a, idx)} aria-label={`Delete alert ${displaySymbol(a.sym)}`} className="btn" style={{ width: 36, height: 36, border: 'none', background: 'none', borderRadius: 6, color: 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{xIcon}</button>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Earnings */
function fmtRev(v: number | null): string {
  if (v == null) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return '$' + (v / 1e9).toFixed(a >= 1e11 ? 0 : 1) + 'B';
  if (a >= 1e6) return '$' + (v / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
  return '$' + Math.round(v).toLocaleString('en-US');
}
function fmtEps(v: number | null): string {
  return v == null ? '—' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
}
function localIso(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Parse YYYY-MM-DD as a local date so the weekday never shifts with the viewer's time zone. */
function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

type EarnFilter = 'all' | 'big' | 'est' | 'mine';

interface EarnProps {
  earnings: EarningsEvent[];
  myIds: Set<string>;
  currentId: string;
  onPick: (symbol: string) => void;
}

export function EarningsPanel({ earnings, myIds, currentId, onPick }: EarnProps) {
  const now = useNow(60000);
  const today = localIso(now);
  const [day, setDay] = useState<string | null>(null);
  const [filter, setFilter] = useState<EarnFilter>('big');
  const [query, setQuery] = useState('');

  const byDate = useMemo(() => {
    const m = new Map<string, EarningsEvent[]>();
    for (const e of earnings) {
      if (e.report_date < today) continue;
      const wd = parseIso(e.report_date).getDay();
      if (wd === 0 || wd === 6) continue;
      (m.get(e.report_date) ?? m.set(e.report_date, []).get(e.report_date)!).push(e);
    }
    return m;
  }, [earnings, today]);
  const dates = [...byDate.keys()].sort().slice(0, 10);
  const selDay = day && byDate.has(day) ? day : dates[0] ?? null;

  const passes = (e: EarningsEvent) =>
    filter === 'all' ? true : filter === 'big' ? (e.rev_est ?? 0) >= 1e9 : filter === 'est' ? e.eps_est != null || e.rev_est != null : myIds.has(e.symbol);
  const q = query.trim().toUpperCase();
  const pool = q ? dates.flatMap((d) => byDate.get(d)!) : selDay ? byDate.get(selDay)! : [];
  const matching = pool.filter((e) => (q ? e.symbol.includes(q) : passes(e)));
  const rows = [...matching]
    .sort((a, b) => a.report_date.localeCompare(b.report_date) || (b.rev_est ?? -1) - (a.rev_est ?? -1) || a.symbol.localeCompare(b.symbol))
    .slice(0, 300);
  const dayTotal = selDay ? byDate.get(selDay)!.length : 0, hidden = dayTotal - matching.length;

  const filters: [EarnFilter, string][] = [['big', 'Revenue ≥ $1B'], ['est', 'Has estimates'], ['mine', 'My symbols'], ['all', 'All']];

  return (
    <>
      <div style={{ padding: '14px 16px 6px' }}>
        <label htmlFor="mi-earn-search" className="sr-only">Find a ticker in the next two weeks</label>
        <input id="mi-earn-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a ticker, e.g. JPM" autoComplete="off"
          style={{ width: '100%', height: 40, padding: '0 12px', background: 'var(--bg)', border: '1px solid var(--line4)', borderRadius: 8, color: 'var(--fg)', fontSize: 14 }} />
      </div>
      {!q && (
        <>
          <div role="group" aria-label="Report day" style={{ display: 'flex', flexShrink: 0, gap: 4, padding: '8px 16px 10px', overflowX: 'auto', scrollbarWidth: 'thin' }}>
            {dates.map((d) => {
              const dt = parseIso(d), on = d === selDay, n = byDate.get(d)!.length;
              return (
                <button key={d} onClick={() => setDay(d)} aria-pressed={on} className="btn"
                  style={{ flex: '0 0 auto', minWidth: 52, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, position: 'relative', minHeight: 60, padding: '6px 4px', borderRadius: 8, background: on ? 'var(--line)' : 'transparent', border: `1px solid ${d === today ? 'var(--line4)' : 'var(--line)'}`, color: 'var(--fg)' }}>
                  <span style={{ fontSize: 12, color: 'var(--soft)' }}>{DOW[dt.getDay()]}</span>
                  <span className="num" style={{ fontSize: 15, fontWeight: 500 }}>{dt.getDate()}</span>
                  <span className="num" style={{ fontSize: 11, color: 'var(--muted)' }}>{n}</span>
                  <span className="sr-only">{` reports, ${MONTHS[dt.getMonth()]}${d === today ? ', today' : ''}`}</span>
                </button>
              );
            })}
          </div>
          <div role="group" aria-label="Filter" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 16px 12px' }}>
            {filters.map(([k, label]) => <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} style={pill(filter === k)}>{label}</button>)}
          </div>
          {selDay && (
            <div role="status" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', minHeight: 32, padding: '0 16px 10px', fontSize: 13, color: 'var(--soft)' }}>
              <span>{`${dayTotal} ${dayTotal === 1 ? 'report' : 'reports'} this day${hidden ? `, ${hidden} hidden by this filter` : ''}${matching.length > rows.length ? `, first ${rows.length} shown` : ''}`}</span>
              {hidden > 0 && <button onClick={() => setFilter('all')} className="btn" style={{ ...linkBtn, height: 32 }}>Show all</button>}
            </div>
          )}
        </>
      )}
      <div role="table" tabIndex={0} aria-label={q ? `Earnings matching ${q}` : `Earnings reports on ${selDay ?? ''}`} style={{ flexGrow: 1, overflowY: 'auto', fontSize: 13 }}>
        <div role="rowgroup" style={{ position: 'sticky', top: 0, background: 'var(--raised)' }}>
          <div role="row" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 72px 84px', gap: 8, padding: '8px 16px', fontSize: 12, color: 'var(--soft)', borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)' }}>
            <span role="columnheader">{q ? 'Ticker · report day' : 'Ticker'}</span>
            <span role="columnheader" style={{ textAlign: 'right' }}>EPS est.</span><span role="columnheader" style={{ textAlign: 'right' }}>Rev est.</span>
          </div>
        </div>
        <div role="rowgroup">
          {rows.map((e) => {
            const sel = e.symbol === currentId, mine = myIds.has(e.symbol), dt = parseIso(e.report_date);
            return (
              <button key={e.symbol + e.report_date} role="row" onClick={() => onPick(e.symbol)} aria-current={sel} className="btn"
                style={{ width: '100%', display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 72px 84px', gap: 8, alignItems: 'center', minHeight: 44, padding: '0 16px', background: sel ? 'var(--line)' : 'transparent', border: 'none', borderBottom: '1px solid #1d2126', color: 'var(--fg)', textAlign: 'left' }}>
                <span role="cell" style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
                  <span className="num" style={{ fontSize: 13, fontWeight: 500 }}>{e.symbol}</span>
                  {mine && <span title="In your watchlist" aria-label="In your watchlist" style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--fg)', alignSelf: 'center' }} />}
                  {q && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{DOW[dt.getDay()]} {dt.getDate()} {MONTHS[dt.getMonth()]}</span>}
                </span>
                <span role="cell" className="num" style={{ textAlign: 'right', color: e.eps_est == null ? 'var(--muted)' : 'var(--fg)' }}>{fmtEps(e.eps_est)}</span>
                <span role="cell" className="num" style={{ textAlign: 'right', color: e.rev_est == null ? 'var(--muted)' : 'var(--soft)' }}>{fmtRev(e.rev_est)}</span>
              </button>
            );
          })}
        </div>
          {rows.length === 0 && (
            <p style={{ margin: 0, padding: '28px 16px', color: 'var(--soft)', lineHeight: 1.5 }}>
              {earnings.length === 0 ? 'No earnings data yet. It fills in after the daily job runs (needs the Eulerpool key).'
                : dates.length === 0 ? 'No upcoming reports in the loaded window.'
                : q ? `No report matching “${q}” in the next two weeks.`
                : filter === 'mine' ? 'None of your watchlist symbols report on this day.'
                : 'Nothing matches this filter on this day.'}
            </p>
          )}
      </div>
      <p style={{ margin: 0, padding: '10px 16px', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)', borderTop: '1px solid var(--line)' }}>
        {earnings[0]?.source ?? 'Eulerpool'} · EPS = earnings per share, Rev = revenue, est. = analyst estimate · report day only, time of day not provided · estimates can be missing for small caps · refreshed daily · click a ticker to chart it (some non-US tickers have no Yahoo price)
      </p>
    </>
  );
}
