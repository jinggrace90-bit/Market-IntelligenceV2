'use client';
import { useEffect, useMemo, useState } from 'react';
import { fmt, pctStr, signed, when } from '@/lib/format';
import { displaySymbol } from '@/lib/instruments';
import { dayKey, movesAfter } from '@/lib/learn';
import { isDay, noteStore, type Note, type Verdict } from '@/lib/notebook';
import type { RangeId } from '@/lib/ranges';
import type { ChartResponse, Inst, Quote } from '@/lib/types';
import { arrow, box, button, dateField, field, Label, loadChart, localDay, newId, NOT_SAVED, plusDays, primary, Row, small, useKept, useList, VERDICT } from './learnUi';

/** "My observations": a news fact, my reading of it and a question to check a week later. */
const LESSON = 'US10Y', PEER = 'NDX'; // NDX here is the Nasdaq Composite (^IXIC)
const SAMPLES: Record<string, string> = {
  US10Y: 'Over the next five trading days, will US10Y and the Nasdaq Composite move in the same direction on at least three days?',
  HYG: 'Over the next five trading days, will HYG do better than IEI by more than 0.3 points?',
  US13W: 'On the day of the next US inflation report, will the 13-week yield move by more than 5 bp?',
};
interface Draft { fact: string; view: string; question: string; unclear: boolean; reviewOn: string }

export default function Observations({ inst, range, quotes, onPick }: { inst: Inst; range: RangeId; quotes: Record<string, Quote>; onPick: (id: string) => void }) {
  const notes = useList(noteStore);
  const [drafts, setDrafts] = useKept<Record<string, Draft>>('notes', {}); // per symbol, so switching charts keeps what was typed
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  useEffect(() => setMsg(null), [inst.id]);

  const d: Draft = drafts[inst.id] ?? { fact: '', view: '', question: '', unclear: false, reviewOn: plusDays(7) };
  const set = (x: Partial<Draft>) => setDrafts((a) => ({ ...a, [inst.id]: { ...d, ...x } }));
  const today = localDay();
  const q = quotes[inst.id];

  const change = (fn: (n: Note[]) => Note[], done: string): boolean => {
    const ok = noteStore.update(fn);
    setMsg(ok ? { text: done, bad: false } : { text: NOT_SAVED, bad: true });
    return ok;
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.fact.trim() || (!d.view.trim() && !d.unclear)) { setMsg({ text: 'Write the news fact, then either your interpretation or tick “Not enough evidence”.', bad: true }); return; }
    const n: Note = {
      id: newId(), createdAt: new Date().toISOString(), day: dayKey(Date.now(), null), sym: inst.id, range,
      price: q?.price ?? null, priceAsOf: q?.asOf ?? null, source: q?.source ?? null,
      fact: d.fact.trim(), view: d.view.trim(), question: d.question.trim(), unclear: d.unclear, reviewOn: isDay(d.reviewOn) ? d.reviewOn : plusDays(7),
    };
    if (change((a) => [n, ...a], 'Saved in this browser.')) setDrafts(({ [inst.id]: _saved, ...rest }) => rest);
  };
  if (!notes) return <div style={box}><p role="alert" style={{ ...small, color: 'var(--amber)' }}>The observations saved in this browser could not be read. Recording is paused so nothing gets overwritten.</p></div>;
  const mine = notes.filter((n) => n.sym === inst.id);
  const dueElsewhere = [...new Set(notes.filter((n) => n.sym !== inst.id && !n.review && n.reviewOn <= today).map((n) => n.sym))];
  return (
    <div style={box}>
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
        {SAMPLES[inst.id] && !d.question && <button type="button" onClick={() => set({ question: SAMPLES[inst.id] })} className="btn" style={{ ...button, alignSelf: 'flex-start' }}>Use the sample question</button>}
        <Label text="Review date"><input type="date" min={today} value={d.reviewOn} onChange={(e) => set({ reviewOn: e.target.value })} style={dateField} /></Label>
        <button type="submit" className="btn" style={primary}>Save observation</button>
        <p role="status" style={{ ...small, color: msg?.bad ? 'var(--amber)' : 'var(--muted)' }}>{msg?.text}</p>
      </form>
      {mine.length > 0 && <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{mine.map((n) => <NoteItem key={n.id} n={n} dp={inst.dp} unit={inst.unit} due={!n.review && n.reviewOn <= today} change={change} />)}</ul>}
    </div>
  );
}

function NoteItem({ n, dp, unit, due, change }: { n: Note; dp: number; unit: string; due: boolean; change: (fn: (n: Note[]) => Note[], done: string) => boolean }) {
  const [mode, setMode] = useKept<'view' | 'review' | 'delete'>(`${n.id}.mode`, 'view');
  const [verdict, setVerdict] = useKept<Verdict | null>(`${n.id}.verdict`, null);
  const [counter, setCounter] = useKept(`${n.id}.counter`, '');
  const [fix, setFix] = useKept(`${n.id}.fix`, '');
  const save = () => {
    if (!verdict) return;
    const review = { at: new Date().toISOString(), verdict, counter: counter.trim(), fix: fix.trim() };
    if (change((a) => a.map((x) => (x.id === n.id ? { ...x, review } : x)), 'Review saved.')) setMode('view');
  };
  return (
    <li style={{ padding: '14px 0', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, lineHeight: 1.6 }}>
      <p style={small}>{when(n.createdAt)} · {n.range}{n.price != null && n.priceAsOf && <span>{` · ${fmt(n.price, dp)}${unit === '%' ? '%' : ''} at the time (${n.source}, quote time ${when(n.priceAsOf)})`}</span>}</p>
      <Row k="Fact" v={n.fact} /><Row k="Interpretation" v={n.view} />{n.unclear && <p style={{ margin: 0, color: 'var(--soft)' }}>Marked as not enough evidence</p>}<Row k="Question" v={n.question} />
      <p style={{ margin: 0, color: due ? 'var(--amber)' : 'var(--muted)' }}>{n.review ? `Reviewed: ${VERDICT[n.review.verdict]}` : due ? `Ready to review (${n.reviewOn})` : `Review on ${n.reviewOn}`}</p>
      {n.review && <><Row k="Counterexample" v={n.review.counter} /><Row k="Correction" v={n.review.fix} /></>}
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
