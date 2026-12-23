'use client';
import { useEffect, useMemo, useState } from 'react';
import { fmt, pctStr, signed, when } from '@/lib/format';
import { displaySymbol } from '@/lib/instruments';
import { dayKey, moveBetween } from '@/lib/learn';
import { isDay, viewStore, webLink, type Verdict, type View } from '@/lib/notebook';
import type { ChartResponse, Inst, Quote } from '@/lib/types';
import { arrow, box, button, dateField, field, Label, loadChart, localDay, newId, NOT_SAVED, Out, plusDays, primary, Row, small, useKept, useList, VERDICT } from './learnUi';

/** Views from analysts, videos or articles, typed in by hand and checked later. Nothing is fetched from the link. */
const HORIZON: Record<string, number | null> = { 'Not stated': null, '1 week': 7, '1 month': 30, '3 months': 91, '6 months': 182, '1 year': 365 };
interface Draft { id?: string; author: string; link: string; published: string; view: string; evidence: string; horizon: string; question: string; reviewOn: string }
const empty = (): Draft => ({ author: '', link: '', published: '', view: '', evidence: '', horizon: 'Not stated', question: '', reviewOn: plusDays(30) });
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);

export default function Views({ inst, quotes, onPick }: { inst: Inst; quotes: Record<string, Quote>; onPick: (id: string) => void }) {
  const views = useList(viewStore);
  const [drafts, setDrafts] = useKept<Record<string, Draft>>('views', {}); // per symbol; present = the form is open
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  useEffect(() => setMsg(null), [inst.id]);
  const today = localDay(), q = quotes[inst.id], d = drafts[inst.id];

  const close = () => setDrafts(({ [inst.id]: _done, ...rest }) => rest);
  const set = (x: Partial<Draft>) => setDrafts((a) => {
    const n = { ...a[inst.id], ...x }, days = HORIZON[n.horizon];
    if (('horizon' in x || 'published' in x) && days && n.published) n.reviewOn = addDays(n.published, days);
    return { ...a, [inst.id]: n };
  });
  const change = (fn: (n: View[]) => View[], done: string): boolean => {
    const ok = viewStore.update(fn);
    setMsg(ok ? { text: done, bad: false } : { text: NOT_SAVED, bad: true });
    return ok;
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = (text: string) => setMsg({ text, bad: true });
    if (!d.author.trim() || !d.view.trim() || !isDay(d.published)) return bad('Fill in the author, the date it was published and the view.');
    if (d.published > today) return bad('The published date is in the future.');
    if (!isDay(d.reviewOn) || d.reviewOn <= d.published) return bad('The check date must be after the published date.');
    const link = d.link.trim() ? webLink(d.link) : '';
    if (link === null) return bad('The link must be a web address, such as https://example.com/article.');
    const now = new Date().toISOString();
    const text = { author: d.author.trim(), link, published: d.published, view: d.view.trim(), evidence: d.evidence.trim(), horizon: d.horizon, question: d.question.trim(), reviewOn: d.reviewOn };
    const ok = d.id
      ? change((a) => a.map((x) => (x.id === d.id ? { ...x, ...text, updatedAt: now } : x)), 'Changes saved in this browser.')
      : change((a) => [{ id: newId(), createdAt: now, sym: inst.id, price: q?.price ?? null, priceAsOf: q?.asOf ?? null, source: q?.source ?? null, ...text }, ...a], 'Saved in this browser.');
    if (ok) close();
  };
  const edit = (v: View) => {
    if (d) { setMsg({ text: 'Save or cancel the open form first.', bad: true }); return; }
    setMsg(null);
    setDrafts((a) => ({ ...a, [inst.id]: { id: v.id, author: v.author, link: v.link, published: v.published, view: v.view, evidence: v.evidence, horizon: v.horizon in HORIZON ? v.horizon : 'Not stated', question: v.question, reviewOn: v.reviewOn } }));
  };

  if (!views) return <div style={box}><p role="alert" style={{ ...small, color: 'var(--amber)' }}>The views saved in this browser could not be read. Recording is paused so nothing gets overwritten.</p></div>;
  const mine = views.filter((v) => v.sym === inst.id);
  const elsewhere = [...new Set(views.filter((v) => v.sym !== inst.id).map((v) => v.sym))].map((s) => ({ s, n: views.filter((v) => v.sym === s).length, due: views.some((v) => v.sym === s && !v.review && v.reviewOn <= today) }));
  return (
    <div style={box}>
      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--soft)' }}>Record what someone else said about this symbol, then check later whether it held up.</p>
      {elsewhere.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 13 }}><span style={{ color: 'var(--muted)' }}>Also saved for:</span>{elsewhere.map((e) => <button key={e.s} onClick={() => onPick(e.s)} className="btn" style={button}><span className="num" translate="no">{displaySymbol(e.s)} {e.n}</span>{e.due && <span style={{ color: 'var(--amber)' }}> · ready to check</span>}</button>)}</div>}
      {!d ? <button onClick={() => { setMsg(null); setDrafts((a) => ({ ...a, [inst.id]: empty() })); }} className="btn" style={primary}>Add a view</button> : (
        <form onSubmit={save} noValidate aria-label={d.id ? 'Edit view' : 'New view'} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Label text="Author" hint="Person, channel or firm"><input type="text" maxLength={200} value={d.author} onChange={(e) => set({ author: e.target.value })} style={field} /></Label>
          <Label text="Link" hint="Optional"><input type="url" inputMode="url" maxLength={2000} value={d.link} onChange={(e) => set({ link: e.target.value })} style={field} /></Label>
          <Label text="Published on"><input type="date" max={today} value={d.published} onChange={(e) => set({ published: e.target.value })} style={dateField} /></Label>
          <Label text="Their view" hint="In your own words, specific enough to check"><textarea rows={3} maxLength={2000} value={d.view} onChange={(e) => set({ view: e.target.value })} style={field} /></Label>
          <Label text="Their evidence" hint="Data or reasons they gave"><textarea rows={2} maxLength={2000} value={d.evidence} onChange={(e) => set({ evidence: e.target.value })} style={field} /></Label>
          <Label text="Time horizon" hint="As the author stated it"><select value={d.horizon} onChange={(e) => set({ horizon: e.target.value })} style={{ ...dateField, resize: 'none' }}>{Object.keys(HORIZON).map((h) => <option key={h}>{h}</option>)}</select></Label>
          <Label text="Check on"><input type="date" value={d.reviewOn} onChange={(e) => set({ reviewOn: e.target.value })} style={dateField} /></Label>
          <Label text="My doubts" hint="What is missing, or what would prove it wrong"><textarea rows={2} maxLength={2000} value={d.question} onChange={(e) => set({ question: e.target.value })} style={field} /></Label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><button type="submit" className="btn" style={primary}>{d.id ? 'Save changes' : 'Save view'}</button><button type="button" onClick={() => { close(); setMsg(null); }} className="btn" style={button}>Cancel</button></div>
        </form>
      )}
      <p role="status" style={{ ...small, color: msg?.bad ? 'var(--amber)' : 'var(--muted)' }}>{msg?.text}</p>
      {mine.length > 0 && <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{mine.map((v) => <ViewItem key={v.id} v={v} inst={inst} due={!v.review && v.reviewOn <= today} change={change} onEdit={() => edit(v)} />)}</ul>}
    </div>
  );
}

function ViewItem({ v, inst, due, change, onEdit }: { v: View; inst: Inst; due: boolean; change: (fn: (n: View[]) => View[], done: string) => boolean; onEdit: () => void }) {
  const [mode, setMode] = useKept<'view' | 'review' | 'delete'>(`${v.id}.mode`, 'view');
  const [verdict, setVerdict] = useKept<Verdict | null>(`${v.id}.verdict`, null);
  const [result, setResult] = useKept(`${v.id}.result`, '');
  const save = () => {
    if (verdict && change((a) => a.map((x) => (x.id === v.id ? { ...x, review: { at: new Date().toISOString(), verdict, result: result.trim() } } : x)), 'Result saved.')) setMode('view');
  };
  return (
    <li style={{ padding: '14px 0', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, lineHeight: 1.6 }}>
      <p style={{ margin: 0, fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}><span>{v.author}</span></p>
      <p style={small}><span>{`Published ${v.published} · horizon: ${v.horizon.toLowerCase()} · saved ${when(v.createdAt)}`}</span>{v.price != null && v.priceAsOf && <span>{` · ${fmt(v.price, inst.dp)}${inst.unit === '%' ? '%' : ''} when saved (${v.source}, quote time ${when(v.priceAsOf)})`}</span>}</p>
      {v.link && <p style={{ margin: 0, overflowWrap: 'anywhere' }}><Out href={v.link}>{new URL(v.link).hostname}</Out></p>}
      <Row k="View" v={v.view} /><Row k="Evidence" v={v.evidence} /><Row k="My doubts" v={v.question} />
      <p style={{ margin: 0, color: due ? 'var(--amber)' : 'var(--muted)' }}>{v.review ? `Checked ${when(v.review.at)}: ${VERDICT[v.review.verdict]}` : due ? `Ready to check (${v.reviewOn})` : `Check on ${v.reviewOn}`}</p>
      {v.review && <Row k="What happened" v={v.review.result} />}
      {mode === 'review' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14, background: 'var(--bg)', borderRadius: 8 }}>
          <PriceSince v={v} inst={inst} />
          <div role="group" aria-label="Result" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(VERDICT) as Verdict[]).map((k) => <button key={k} type="button" onClick={() => setVerdict(k)} aria-pressed={verdict === k} className="btn" style={verdict === k ? primary : button}>{VERDICT[k]}</button>)}
          </div>
          <Label text="What happened" hint="And whether their reasons were right"><textarea rows={3} maxLength={2000} value={result} onChange={(e) => setResult(e.target.value)} style={field} /></Label>
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {mode === 'view' && <>{!v.review && <><button onClick={() => setMode('review')} className="btn" style={button}>{due ? 'Check now' : 'Check early'}</button><button onClick={onEdit} className="btn" style={button}>Edit</button></>}<button onClick={() => setMode('delete')} className="btn" style={button}>Delete</button></>}
        {mode === 'review' && <><button onClick={save} disabled={!verdict} className="btn" style={{ ...primary, opacity: verdict ? 1 : 0.5 }}>Save result</button><button onClick={() => setMode('view')} className="btn" style={button}>Cancel</button></>}
        {mode === 'delete' && <><button onClick={() => change((a) => a.filter((x) => x.id !== v.id), 'Deleted.')} className="btn" style={{ ...button, color: 'var(--amber)' }}>Confirm delete</button><button onClick={() => setMode('view')} className="btn" style={button}>Keep</button></>}
      </div>
    </li>
  );
}

/** What the price did from before publication to the check date, from daily closes. */
function PriceSince({ v, inst }: { v: View; inst: Inst }) {
  const age = (Date.now() - Date.parse(v.published)) / 86400000;
  const range = age <= 170 ? '6M' : age <= 355 ? '1Y' : null; // longer ranges have weekly closes, too coarse for a start date
  const [s, setS] = useState<ChartResponse | 'error' | null>(null);
  useEffect(() => {
    if (!range) return;
    const ac = new AbortController();
    loadChart(v.sym, range, ac.signal).then(setS).catch(() => { if (!ac.signal.aborted) setS('error'); });
    return () => ac.abort();
  }, [v.sym, range]);
  const m = useMemo(() => (s && s !== 'error' ? moveBetween(s, v.published, v.reviewOn, dayKey(Date.now(), s.tz)) : null), [s, v.published, v.reviewOn]);
  if (!range) return <p style={small}>Published about a year ago or more, so daily closes are out of range. Use the main chart.</p>;
  if (!s) return <div className="mi-skel" style={{ height: 60 }} aria-label="Loading daily closes" />;
  if (s === 'error') return <p style={small}>Daily closes are unavailable right now. Use the main chart.</p>;
  if (!m) return <p style={small}>There is no finished trading day to compare yet.</p>;
  const pct = inst.unit === '%', f = (x: number) => fmt(x, inst.dp) + (pct ? '%' : '');
  const move = pct ? (m.end - m.start) * 100 : (m.end / m.start - 1) * 100;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <p style={{ margin: 0 }}><span>{`Close before publication (${m.from}): `}</span><span className="num" translate="no">{f(m.start)}</span></p>
      <p style={{ margin: 0 }}><span>{`Last close up to the check date (${m.to}): `}</span><span className="num" translate="no">{f(m.end)}</span></p>
      <p style={{ margin: 0 }}><span>Change: </span><span className="num" translate="no">{arrow(move)} {pct ? `${signed(move, 1)} bp` : pctStr(move)}</span></p>
      <p style={small}>{`Price only, without dividends or interest. A right price move does not prove the reasons were right. Source: ${s.source}, data up to ${when(s.asOf)}.`}</p>
    </div>
  );
}
