'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmt, pctStr, signed } from '@/lib/format';
import { displaySymbol } from '@/lib/instruments';
import { bp, commonWindow, dayKey, eventsIn, movesAfter, NOTES_KEY, readNotes, updateNotes, type Note, type Verdict } from '@/lib/learn';
import type { RangeId } from '@/lib/ranges';
import type { ChartResponse, EconEvent, Inst, Quote } from '@/lib/types';

/**
 * "Read this chart" (US10Y first) plus "My observations" (every symbol).
 * English only, like the rest of the site. Text next to changing numbers sits in its own element so browser translation keeps working.
 */
const LESSON = 'US10Y', PEER = 'NDX'; // NDX here is the Nasdaq Composite (^IXIC)
const box = { display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0, padding: '18px 20px' } as const;
const small = { margin: 0, fontSize: 12, lineHeight: 1.6, color: 'var(--muted)' } as const;
const field = { width: '100%', minHeight: 40, padding: '9px 12px', background: 'var(--bg)', border: '1px solid var(--line4)', borderRadius: 8, color: 'var(--fg)', fontSize: 14, fontFamily: 'inherit', lineHeight: 1.5, resize: 'vertical' } as const;
const button = { minHeight: 40, padding: '0 14px', borderRadius: 8, border: '1px solid var(--line4)', background: 'transparent', color: 'var(--fg)', fontSize: 13 } as const;
const primary = { ...button, border: 'none', background: 'var(--fg)', color: 'var(--bg)', fontWeight: 600 } as const;

const when = (ts: number | string) => new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
const arrow = (v: number) => (v > 1e-6 ? '↑' : v < -1e-6 ? '↓' : '→');
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plusDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return localDay(d); };

async function loadChart(symbol: string, range: string, signal: AbortSignal): Promise<ChartResponse> {
  const r = await fetch(`/api/chart?symbol=${encodeURIComponent(symbol)}&range=${range}`, { signal });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

interface Props {
  inst: Inst;
  range: RangeId;
  chart: ChartResponse | null;
  quotes: Record<string, Quote>;
  events: EconEvent[];
  onPick: (id: string) => void;
}

export default function Learn({ open, onClose, ...p }: Props & { open: boolean; onClose: () => void }) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [p.inst.id]);
  // Closed = hidden, not removed, so half-written observations are kept.
  return (
    <section id="mi-learnbox" aria-labelledby="mi-learn-h" className="mi-learnbox" hidden={!open}>
      <div className="mi-learnhead">
        <h2 id="mi-learn-h" tabIndex={-1} className="serif">Read this chart</h2>
        <span className="num" translate="no">{displaySymbol(p.inst.id)}</span>
        <button onClick={onClose} aria-label="Close Read this chart" className="btn">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }}><path d="M17 7 7 17M7 7l10 10" /></svg>
        </button>
      </div>
      <div id="mi-learn" ref={body} className="mi-learn">
        {p.inst.id === LESSON ? <Lesson {...p} /> : (
          <div style={box}>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.7, color: 'var(--soft)' }}>There is no guide for this symbol yet. The first one covers the US 10-year Treasury yield. You can still record observations here.</p>
            <button onClick={() => p.onPick(LESSON)} className="btn" style={{ ...button, alignSelf: 'flex-start' }}>Open the US10Y guide</button>
          </div>
        )}
        <Notes {...p} />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ lesson */
function Item({ title, children }: { title: string; children: React.ReactNode }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><h3 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{title}</h3><div style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--soft)', display: 'flex', flexDirection: 'column', gap: 6 }}>{children}</div></div>;
}
const P = ({ children }: { children: React.ReactNode }) => <p style={{ margin: 0 }}>{children}</p>;
const N = ({ children }: { children: React.ReactNode }) => <span className="num" translate="no" style={{ color: 'var(--fg)' }}>{children}</span>;

function Lesson({ range, chart, quotes, events }: Props) {
  const q = quotes[LESSON];
  const live = q?.prevClose != null ? bp(q.prevClose, q.price) : null;
  return (
    <div style={box}>
      <Item title="What it is">
        <P>US10Y is the yield on the 10-year US Treasury note: roughly the yearly return you would earn by buying at today’s price and holding to maturity.</P>
        <P>The chart shows the yield in percent. Moves are usually quoted in basis points (bp). One basis point is <N>0.01</N> percentage points.</P>
      </Item>
      <Item title="How to read it">
        <P>Example, not a live quote: if the yield goes from <N>4.000%</N> to <N>4.031%</N>, it moved <N>+3.1 bp</N>, which is <N>+0.031</N> percentage points.</P>
        {live != null && q && <P><span>Now: previous close </span><N>{fmt(q.prevClose!, 3)}%</N><span>, latest </span><N>{fmt(q.price, 3)}%</N><span>, change </span><N>{signed(live, 1)} bp</N></P>}
        {live != null && q && <p style={small}><span>{q.source}</span> · <span>quote time </span><span>{when(q.asOf)}</span></p>}
      </Item>
      <Item title="Common mistakes">
        <P>Green and an up arrow only mean the yield went up. <strong style={{ color: 'var(--fg)', fontWeight: 600 }}>They do not mean bond prices rose.</strong> For fixed-rate bonds, price and yield usually move in opposite directions, so when yields rise, existing bonds generally lose value.</P>
        <P>A higher yield is not good or bad for every asset. It can come from stronger growth expectations or from inflation worries, and those affect stocks differently.</P>
      </Item>
      <Evidence range={range} chart={chart} quotes={quotes} events={events} />
    </div>
  );
}

function Evidence({ range, chart, quotes, events }: Pick<Props, 'range' | 'chart' | 'quotes' | 'events'>) {
  const [peer, setPeer] = useState<{ range: string; data: ChartResponse | null; error: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  const intraday = range === '1D'; // today's move is read from the two quotes against their previous close
  useEffect(() => {
    if (intraday) return;
    const ac = new AbortController();
    setPeer(null);
    loadChart(PEER, range, ac.signal).then((data) => setPeer({ range, data, error: false })).catch(() => { if (!ac.signal.aborted) setPeer({ range, data: null, error: true }); });
    return () => ac.abort();
  }, [range, intraday, tick]);

  const y = quotes[LESSON], n = quotes[PEER];
  let body: { a: number; b: number; from: number; to: number; label: string; meta: string; warn?: string } | null = null;
  let pending = false;
  if (intraday) {
    if (y?.prevClose && n?.prevClose) {
      const dy = dayKey(Date.parse(y.asOf), null), dn = dayKey(Date.parse(n.asOf), null);
      const to = Math.max(Date.parse(y.asOf), Date.parse(n.asOf));
      body = {
        a: bp(y.prevClose, y.price), b: (n.price / n.prevClose - 1) * 100, from: to - 12 * 3600_000, to,
        label: 'Latest trading day, each against its own previous close', meta: `US10Y quote ${when(y.asOf)}; Nasdaq Composite quote ${when(n.asOf)}. Source: ${y.source}`,
        warn: dy !== dn ? 'These two quotes are from different days, so they cannot be compared directly.' : undefined,
      };
    }
  } else if (chart?.symbol === LESSON && chart.range === range && peer?.range === range && peer.data) {
    const w = commonWindow(chart, peer.data);
    if (w) body = {
      a: bp(w.a[0], w.a[1]), b: (w.b[1] / w.b[0] - 1) * 100, from: w.from, to: w.to,
      label: `Closes from ${dayKey(w.from, chart.tz)} to ${dayKey(w.to, chart.tz)}`, meta: `Only days with data for both are compared, so figures can differ slightly from the main chart. Source: ${[...new Set([chart.source, peer.data.source])].join(', ')}`,
    };
  } else pending = !peer?.error;

  const ev = body ? eventsIn(events, body.from, body.to) : [];
  const dir = body && !body.warn ? (Math.abs(body.a) < 0.05 || Math.abs(body.b) < 0.005 ? 'At least one of them barely moved' : body.a > 0 === body.b > 0 ? 'They moved in the same direction' : 'They moved in opposite directions') : null;
  return (
    <Item title="Related evidence">
      {body ? (
        <>
          <P><span>{body.label}</span></P>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li><span>US10Y </span><N>{arrow(body.a)} {signed(body.a, 1)} bp</N></li>
            <li><span>Nasdaq Composite </span><N>{arrow(body.b)} {pctStr(body.b)}</N></li>
          </ul>
          {body.warn ? <p role="note" style={{ ...small, color: 'var(--amber)' }}>{body.warn}</p> : <P><span>{dir}. </span><strong style={{ color: 'var(--fg)', fontWeight: 600 }}>Moving at the same time does not prove one caused the other.</strong></P>}
          <p style={small}>{body.meta}</p>
          <P>Important US releases in the same period:</P>
          {ev.length === 0 ? <P>None found.</P> : <ul style={{ margin: 0, paddingLeft: 18 }}>{ev.map((e) => <li key={e.id}><span>{e.name}</span> <span style={small}>{`· ${when(e.ts)} · forecast ${e.forecast || '—'} · prior ${e.prior || '—'}`}</span></li>)}</ul>}
          <p style={small}>Events come from ForexFactory (unofficial). Only about the last week is available, without the actual released values.</p>
        </>
      ) : pending ? <div className="mi-skel" style={{ height: 96 }} aria-label="Loading comparison" /> : (
        <><P>The comparison is unavailable right now.</P>{!intraday && <button onClick={() => setTick((t) => t + 1)} className="btn" style={{ ...button, alignSelf: 'flex-start' }}>Retry</button>}</>
      )}
    </Item>
  );
}

/* ------------------------------------------------------------------ observations */
interface Draft { fact: string; view: string; question: string; unclear: boolean; reviewOn: string }
const SAMPLE = 'Over the next five trading days, will US10Y and the Nasdaq Composite move in the same direction on at least three days?';

function Label({ text, hint, children }: { text: string; hint?: string; children: React.ReactNode }) {
  return <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}><span>{text}{hint && <span style={{ color: 'var(--muted)' }}> {hint}</span>}</span>{children}</label>;
}

function Notes({ inst, range, quotes, onPick }: Props) {
  const [notes, setNotes] = useState<Note[] | null>(() => readNotes());
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}); // per symbol, so switching charts keeps what was typed
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  useEffect(() => {
    const f = (e: StorageEvent) => { if (e.key === NOTES_KEY || e.key === null) setNotes(readNotes()); };
    window.addEventListener('storage', f);
    return () => window.removeEventListener('storage', f);
  }, []);
  useEffect(() => setMsg(null), [inst.id]);

  const d: Draft = drafts[inst.id] ?? { fact: '', view: '', question: '', unclear: false, reviewOn: plusDays(7) };
  const set = (x: Partial<Draft>) => setDrafts((a) => ({ ...a, [inst.id]: { ...d, ...x } }));
  const today = localDay();
  const q = quotes[inst.id];

  const change = (fn: (n: Note[]) => Note[], done: string): boolean => {
    const next = updateNotes(fn);
    if (next) setNotes(next);
    setMsg(next ? { text: done, bad: false } : { text: 'Not saved: this browser’s storage is blocked or full. Copy your text before leaving.', bad: true });
    return !!next;
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.fact.trim() || (!d.view.trim() && !d.unclear)) { setMsg({ text: 'Write the news fact, then either your interpretation or tick “Not enough evidence”.', bad: true }); return; }
    const n: Note = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, createdAt: new Date().toISOString(), day: dayKey(Date.now(), null), sym: inst.id, range,
      price: q?.price ?? null, priceAsOf: q?.asOf ?? null, source: q?.source ?? null,
      fact: d.fact.trim(), view: d.view.trim(), question: d.question.trim(), unclear: d.unclear, reviewOn: d.reviewOn || plusDays(7),
    };
    if (change((a) => [n, ...a], 'Saved in this browser.')) setDrafts(({ [inst.id]: _saved, ...rest }) => rest);
  };
  const exportAll = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(notes, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `market-observations-${today}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!notes) return <div style={box}><h3 style={{ margin: 0, fontSize: 14 }}>My observations</h3><p role="alert" style={{ ...small, color: 'var(--amber)' }}>The observations saved in this browser could not be read. Recording is paused so nothing gets overwritten.</p></div>;
  const mine = notes.filter((n) => n.sym === inst.id);
  const dueElsewhere = [...new Set(notes.filter((n) => n.sym !== inst.id && !n.review && n.reviewOn <= today).map((n) => n.sym))];
  return (
    <div style={box}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 12px', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>My observations</h3>
        {notes.length > 0 && <button onClick={exportAll} className="btn" style={button}>{`Export all (${notes.length})`}</button>}
      </div>
      {dueElsewhere.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--amber)' }}><span>Ready to review:</span>{dueElsewhere.map((s) => <button key={s} onClick={() => onPick(s)} className="btn num" style={button}>{displaySymbol(s)}</button>)}</div>}
      <details>
        <summary className="btn" style={{ fontSize: 13, lineHeight: '32px' }}>A 10-minute daily exercise</summary>
        <ol style={{ margin: '4px 0 0', paddingLeft: 20, fontSize: 13, lineHeight: 1.8, color: 'var(--soft)' }}>
          <li>Compare two charts, such as US10Y and the Nasdaq Composite.</li>
          <li>Pick one news story. Write only the fact, then your interpretation separately.</li>
          <li>Write one question that can be checked.</li>
          <li>A week later, check it day by day and note counterexamples and what to correct.</li>
        </ol>
      </details>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Label text="News fact" hint="What happened, not why"><textarea rows={2} maxLength={1000} value={d.fact} onChange={(e) => set({ fact: e.target.value })} style={field} /></Label>
        <Label text="My interpretation" hint="Why you think it happened"><textarea rows={2} maxLength={1000} value={d.view} onChange={(e) => set({ view: e.target.value })} style={field} /></Label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, minHeight: 32 }}><input type="checkbox" checked={d.unclear} onChange={(e) => set({ unclear: e.target.checked })} style={{ width: 18, height: 18 }} />Not enough evidence for a conclusion</label>
        <Label text="Question to check" hint="Optional"><textarea rows={2} maxLength={500} value={d.question} onChange={(e) => set({ question: e.target.value })} style={field} /></Label>
        {inst.id === LESSON && !d.question && <button type="button" onClick={() => set({ question: SAMPLE })} className="btn" style={{ ...button, alignSelf: 'flex-start' }}>Use the sample question</button>}
        <Label text="Review date"><input type="date" min={today} value={d.reviewOn} onChange={(e) => set({ reviewOn: e.target.value })} style={{ ...field, colorScheme: 'dark', maxWidth: 200 }} /></Label>
        <button type="submit" className="btn" style={primary}>Save observation</button>
        <p role="status" style={{ ...small, color: msg?.bad ? 'var(--amber)' : 'var(--muted)' }}>{msg?.text ?? 'Saved only in this browser, not in your account. Clearing browser data deletes it, so export now and then.'}</p>
      </form>
      {mine.length > 0 && <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{mine.map((n) => <NoteItem key={n.id} n={n} dp={inst.dp} unit={inst.unit} due={!n.review && n.reviewOn <= today} change={change} />)}</ul>}
    </div>
  );
}

const VERDICT: Record<Verdict, string> = { held: 'Held up', failed: 'Did not hold up', unclear: 'Not enough evidence' };

function NoteItem({ n, dp, unit, due, change }: { n: Note; dp: number; unit: string; due: boolean; change: (fn: (n: Note[]) => Note[], done: string) => boolean }) {
  const [mode, setMode] = useState<'view' | 'review' | 'delete'>('view');
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [counter, setCounter] = useState('');
  const [fix, setFix] = useState('');
  const row = (k: string, v: string) => v && <p style={{ margin: 0, overflowWrap: 'anywhere' }}><span style={{ color: 'var(--muted)' }}>{k}: </span><span>{v}</span></p>;
  const save = () => {
    if (!verdict) return;
    const review = { at: new Date().toISOString(), verdict, counter: counter.trim(), fix: fix.trim() };
    if (change((a) => a.map((x) => (x.id === n.id ? { ...x, review } : x)), 'Review saved.')) setMode('view');
  };
  return (
    <li style={{ padding: '14px 0', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, lineHeight: 1.6 }}>
      <p style={small}>{when(n.createdAt)} · {n.range}{n.price != null && n.priceAsOf && <span>{` · ${fmt(n.price, dp)}${unit === '%' ? '%' : ''} at the time (${n.source}, quote time ${when(n.priceAsOf)})`}</span>}</p>
      {row('Fact', n.fact)}{row('Interpretation', n.view)}{n.unclear && <p style={{ margin: 0, color: 'var(--soft)' }}>Marked as not enough evidence</p>}{row('Question', n.question)}
      <p style={{ margin: 0, color: due ? 'var(--amber)' : 'var(--muted)' }}>{n.review ? `Reviewed: ${VERDICT[n.review.verdict]}` : due ? `Ready to review (${n.reviewOn})` : `Review on ${n.reviewOn}`}</p>
      {n.review && <>{row('Counterexample', n.review.counter)}{row('Correction', n.review.fix)}</>}
      {mode === 'review' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14, background: 'var(--bg)', borderRadius: 8 }}>
          {n.sym === LESSON && <DailyCheck day={n.day} />}
          <div role="group" aria-label="Review result" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(VERDICT) as Verdict[]).map((v) => <button key={v} type="button" onClick={() => setVerdict(v)} aria-pressed={verdict === v} className="btn" style={verdict === v ? primary : button}>{VERDICT[v]}</button>)}
          </div>
          <Label text="Counterexample" hint="Which day or event did not fit"><textarea rows={2} maxLength={1000} value={counter} onChange={(e) => setCounter(e.target.value)} style={field} /></Label>
          <Label text="What to correct"><textarea rows={2} maxLength={1000} value={fix} onChange={(e) => setFix(e.target.value)} style={field} /></Label>
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {mode === 'view' && <>{!n.review && <button onClick={() => setMode('review')} className="btn" style={button}>{due ? 'Review now' : 'Review early'}</button>}<button onClick={() => setMode('delete')} className="btn" style={button}>Delete</button></>}
        {mode === 'review' && <><button onClick={save} disabled={!verdict} className="btn" style={{ ...primary, opacity: verdict ? 1 : 0.5 }}>Save review</button><button onClick={() => setMode('view')} className="btn" style={button}>Cancel</button></>}
        {mode === 'delete' && <><button onClick={() => change((a) => a.filter((x) => x.id !== n.id), 'Deleted.')} className="btn" style={{ ...button, color: 'var(--amber)' }}>Confirm delete</button><button onClick={() => setMode('view')} className="btn" style={button}>Keep</button></>}
      </div>
    </li>
  );
}

/** Day-by-day check of the sample question, from daily closes. */
function DailyCheck({ day }: { day: string }) {
  const [s, setS] = useState<{ y: ChartResponse; n: ChartResponse } | 'error' | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    Promise.all([loadChart(LESSON, '6M', ac.signal), loadChart(PEER, '6M', ac.signal)]).then(([y, n]) => setS({ y, n })).catch(() => { if (!ac.signal.aborted) setS('error'); });
    return () => ac.abort();
  }, []);
  const moves = useMemo(() => (s && s !== 'error' ? movesAfter(s.y, s.n, day, dayKey(Date.now(), null)) : []), [s, day]);
  if (!s) return <div className="mi-skel" style={{ height: 120 }} aria-label="Loading daily data" />;
  if (s === 'error') return <p style={small}>Daily data is unavailable right now. Check against the main chart instead.</p>;
  if (day < dayKey(s.y.points[0][0], s.y.tz)) return <p style={small}>This observation is more than six months old, so its daily data is out of range.</p>;
  const same = moves.filter((m) => m.same).length;
  const cell = { padding: '4px 12px 4px 0', textAlign: 'left', fontWeight: 400 } as const;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p style={{ margin: 0 }}>{`Finished trading days since: ${moves.length}. Same direction: ${same}.${moves.length < 5 ? ' Fewer than five days so far, so this can still change.' : ''}`}</p>
      {moves.length > 0 && (
        <table className="num" style={{ borderCollapse: 'collapse', fontSize: 12 }}>
          <thead><tr style={{ color: 'var(--muted)' }}><th scope="col" style={cell}>Date</th><th scope="col" style={cell}>US10Y</th><th scope="col" style={cell}>Nasdaq Comp.</th><th scope="col" style={cell}>Same</th></tr></thead>
          <tbody>{moves.map((m) => <tr key={m.day}><td style={cell}>{m.day}</td><td style={cell}>{arrow(m.a)} {signed(m.a, 1)}bp</td><td style={cell}>{arrow(m.b)} {pctStr(m.b)}</td><td style={cell}>{m.same ? 'Yes' : 'No'}</td></tr>)}</tbody>
        </table>
      )}
      <p style={small}>{`Based on closes. Leaves out today and days when only one market traded. Source: ${[...new Set([s.y.source, s.n.source])].join(', ')}, data up to ${when(s.y.asOf)}.`}</p>
    </div>
  );
}
