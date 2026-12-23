'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmt, pctStr, signed, when } from '@/lib/format';
import { displaySymbol } from '@/lib/instruments';
import { bp, commonWindow, dayKey, eventsIn, movesAfter, NOTES_KEY, rateEventsAhead, readNotes, regularHours, updateNotes, type Note, type Verdict } from '@/lib/learn';
import type { RangeId } from '@/lib/ranges';
import type { ChartResponse, EconEvent, Inst, Quote } from '@/lib/types';

/**
 * "Read this chart" (three guides, each on the chart it explains) plus "My observations" (every symbol).
 * English only, like the rest of the site. Text next to changing numbers sits in its own element so browser translation keeps working.
 */
const LESSON = 'US10Y', PEER = 'NDX'; // NDX here is the Nasdaq Composite (^IXIC)
interface Guide { id: string; label: string; name: string; bp: boolean; peer: string; peerName: string; peerBp: boolean; sample: string }
const GUIDES: Record<string, Guide> = {
  US10Y: { id: LESSON, label: '10-year yield', name: 'US10Y', bp: true, peer: PEER, peerName: 'Nasdaq Composite', peerBp: false, sample: 'Over the next five trading days, will US10Y and the Nasdaq Composite move in the same direction on at least three days?' },
  HYG: { id: 'HYG', label: 'Credit spreads', name: 'HYG (high-yield bonds)', bp: false, peer: 'IEI', peerName: 'IEI (3-7 year Treasuries)', peerBp: false, sample: 'Over the next five trading days, will HYG do better than IEI by more than 0.3 points?' },
  US13W: { id: 'US13W', label: 'Fed meeting odds', name: '13-week yield', bp: true, peer: LESSON, peerName: '10-year yield', peerBp: true, sample: 'On the day of the next US inflation report, will the 13-week yield move by more than 5 bp?' },
};
const box = { display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0, padding: '18px 20px' } as const;
const small = { margin: 0, fontSize: 12, lineHeight: 1.6, color: 'var(--muted)' } as const;
const field = { width: '100%', minHeight: 44, padding: '9px 12px', background: 'var(--bg)', border: '1px solid var(--line4)', borderRadius: 8, color: 'var(--fg)', fontSize: 14, fontFamily: 'inherit', lineHeight: 1.5, resize: 'vertical' } as const;
const button = { minHeight: 44, padding: '0 14px', borderRadius: 8, border: '1px solid var(--line4)', background: 'transparent', color: 'var(--fg)', fontSize: 13 } as const;
const primary = { ...button, border: 'none', background: 'var(--fg)', color: 'var(--bg)', fontWeight: 600 } as const;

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
        <div role="group" aria-label="Guides" className="mi-guides">
          {Object.values(GUIDES).map((g) => <button key={g.id} onClick={() => p.onPick(g.id)} aria-pressed={p.inst.id === g.id} className="btn">{g.label}</button>)}
        </div>
        {p.inst.id === 'US10Y' ? <Lesson {...p} /> : p.inst.id === 'HYG' ? <CreditLesson {...p} /> : p.inst.id === 'US13W' ? <FedLesson {...p} /> : (
          <div style={box}>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.7, color: 'var(--soft)' }}>There is no guide for this symbol yet. Choose one above to switch to its chart, or record your observations here.</p>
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
const strong = { color: 'var(--fg)', fontWeight: 600 } as const;
const Out = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}<span className="sr-only"> (opens in a new tab)</span> <span aria-hidden="true">↗</span></a>;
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
        <P>Green and an up arrow only mean the yield went up. <strong style={strong}>They do not mean bond prices rose.</strong> For fixed-rate bonds, price and yield usually move in opposite directions, so when yields rise, existing bonds generally lose value.</P>
        <P>A higher yield is not good or bad for every asset. It can come from stronger growth expectations or from inflation worries, and those affect stocks differently.</P>
      </Item>
      <Evidence g={GUIDES.US10Y} range={range} chart={chart} quotes={quotes} events={events} />
    </div>
  );
}

/** Credit spreads, on the HYG chart. */
function CreditLesson({ range, chart, quotes, events }: Props) {
  return (
    <div style={box}>
      <Item title="What it is">
        <P>A credit spread is the extra yield investors ask for to hold a company’s bond instead of a US Treasury of similar maturity. It is quoted in basis points (bp).</P>
        <P>When spreads widen, lenders want more pay for risk: they may expect more defaults, find bonds harder to sell, or simply be less willing to hold risk.</P>
      </Item>
      <Item title="How to read it">
        <P>Example, not live figures: a high-yield bond yields <N>7.50%</N> and a similar Treasury <N>4.00%</N>, so the spread is <N>350 bp</N>.</P>
        <P>If the bond moves to <N>8.25%</N> and the Treasury stays, the spread widens to <N>425 bp</N>. If both rise by <N>0.75</N> points, it is still <N>350 bp</N>: borrowing got more expensive, but not because of credit risk.</P>
      </Item>
      <Item title="Simple spread or OAS?">
        <P>Subtracting one yield from another gives a simple spread. Many high-yield bonds can be repaid early by the company, which distorts that number.</P>
        <P>The option-adjusted spread (OAS) corrects for this and compares against the whole Treasury curve. The two give different numbers, so never mix them in one comparison.</P>
        <P><Out href="https://fred.stlouisfed.org/series/BAMLH0A0HYM2">See the ICE BofA high-yield OAS on FRED</Out></P>
      </Item>
      <Item title="Common mistakes">
        <P><strong style={strong}>This chart is a fund price, not a spread.</strong> HYG holds high-yield bonds. Its price can fall because spreads widened, because Treasury yields rose, or both.</P>
        <P>Wider spreads are a warning sign, not a recession forecast. They have also widened and then recovered without one.</P>
      </Item>
      <Evidence g={GUIDES.HYG} range={range} chart={chart} quotes={quotes} events={events} />
    </div>
  );
}

/** Odds for the next Fed meeting, on the 13-week T-bill chart. */
function FedLesson({ range, chart, quotes, events }: Props) {
  const ahead = rateEventsAhead(events, Date.now());
  return (
    <div style={box}>
      <Item title="What it is">
        <P>News often says “markets see a 40% chance of a rate cut”. That number is worked out from the prices of fed funds futures, contracts on the average overnight rate in a given month. It is not a poll, and it does not come from the Fed.</P>
        <P>This chart is not that number. It shows the 13-week Treasury bill yield, which tends to follow the policy rate traders expect over about the next three months.</P>
      </Item>
      <Item title="How the odds are worked out">
        <P>Example, not live figures: the rate is <N>4.00%</N> and futures imply <N>3.90%</N> after the meeting. The expected change is <N>−0.10</N> points. Divide by a normal step of <N>0.25</N>: about <N>40%</N> odds of a cut and <N>60%</N> of no change.</P>
        <P>If futures then move to imply <N>3.80%</N>, the odds of a cut become <N>80%</N>. Hikes work the same way. The real method also allows for the day of the month the meeting falls on.</P>
        <P><Out href="https://www.cmegroup.com/markets/interest-rates/cme-fedwatch-tool.html">See the current odds on CME FedWatch</Out></P>
      </Item>
      <Item title="Why the odds change">
        <P>Futures prices move when traders change their minds: after inflation or jobs data, after Fed officials speak, or when markets are under stress. What matters is the surprise, not whether the number was high or low.</P>
        {ahead.length > 0 && <><P>Coming up that could move them:</P><ul style={{ margin: 0, paddingLeft: 18 }}>{ahead.map((e) => <li key={e.id}><span>{e.name}</span> <span style={small}>{`· ${when(e.ts)}`}</span></li>)}</ul><p style={small}>Events come from ForexFactory (unofficial) and cover only the coming days.</p></>}
        <P><Out href="https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm">See the Fed’s official meeting dates</Out></P>
      </Item>
      <Item title="Common mistakes">
        <P><strong style={strong}>Odds are not a promise from the Fed.</strong> Even at 80%, the other outcome should happen about one time in five, and the odds can change until the decision.</P>
        <P>Check which meeting a number is for. “By June” adds up several meetings and is not the same as “at the June meeting”.</P>
      </Item>
      <Evidence g={GUIDES.US13W} range={range} chart={chart} quotes={quotes} events={events} />
    </div>
  );
}

const move = (from: number, to: number, isBp: boolean) => (isBp ? bp(from, to) : (to / from - 1) * 100);
const moveStr = (v: number, isBp: boolean) => `${arrow(v)} ${isBp ? `${signed(v, 1)} bp` : pctStr(v)}`;
const flat = (v: number, isBp: boolean) => Math.abs(v) < (isBp ? 0.05 : 0.005);

/** HYG against IEI. Prices leave out HYG's higher monthly income, so small gaps and long ranges say nothing about spreads. */
const GAP = 0.3;
function CreditRead({ gap, range }: { gap: number; range: RangeId }) {
  const long = !['1D', '5D', '1M'].includes(range);
  return (
    <>
      <P><span>HYG minus IEI: </span><N>{signed(gap, 2)} pts</N></P>
      <P>{long ? 'This range is too long to say anything about spreads, because the two funds pay different income. Choose 1D, 5D or 1M.'
        : Math.abs(gap) < GAP ? `A gap under ${GAP} points is too small to say anything about spreads.`
        : gap < 0 ? 'HYG did worse than Treasuries. That often happens when spreads widen.' : 'HYG did better than Treasuries. That often happens when spreads narrow.'}</P>
      <P><strong style={strong}>This is a rough clue, not a spread and not OAS.</strong> It uses prices only, without the income the funds pay, and the two do not react equally to interest rates.</P>
    </>
  );
}

function Evidence({ g, range, chart, quotes, events }: Pick<Props, 'range' | 'chart' | 'quotes' | 'events'> & { g: Guide }) {
  const [peer, setPeer] = useState<{ range: string; data: ChartResponse | null; error: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  const intraday = range === '1D'; // today's move is read from the two quotes against their previous close
  useEffect(() => {
    if (intraday) return;
    const ac = new AbortController();
    setPeer(null);
    loadChart(g.peer, range, ac.signal).then((data) => setPeer({ range, data, error: false })).catch(() => { if (!ac.signal.aborted) setPeer({ range, data: null, error: true }); });
    return () => ac.abort();
  }, [g.peer, range, intraday, tick]);

  const y = quotes[g.id], n = quotes[g.peer];
  let body: { a: number; b: number; from: number; to: number; label: string; meta: string; warn?: string } | null = null;
  let pending = false;
  if (intraday) {
    if (y?.prevClose && n?.prevClose) {
      const dy = dayKey(Date.parse(y.asOf), null), dn = dayKey(Date.parse(n.asOf), null);
      const to = Math.max(Date.parse(y.asOf), Date.parse(n.asOf));
      body = {
        a: move(y.prevClose, y.price, g.bp), b: move(n.prevClose, n.price, g.peerBp), from: to - 12 * 3600_000, to,
        label: 'Latest trading day, each against its own previous close', meta: `${g.name} quote ${when(y.asOf)}; ${g.peerName} quote ${when(n.asOf)}. Source: ${y.source}`,
        warn: dy !== dn ? 'These two quotes are from different days, so they cannot be compared directly.' : undefined,
      };
    }
  } else if (chart?.symbol === g.id && chart.range === range && peer?.range === range && peer.data?.symbol === g.peer) {
    const cut = g.id === 'HYG' && (range === '5D' || range === '1M') ? regularHours : (s: ChartResponse) => s; // longer ranges have daily or longer bars
    const w = commonWindow(cut(chart), cut(peer.data));
    if (w) body = {
      a: move(w.a[0], w.a[1], g.bp), b: move(w.b[0], w.b[1], g.peerBp), from: w.from, to: w.to,
      label: `Closes from ${dayKey(w.from, chart.tz)} to ${dayKey(w.to, chart.tz)}`, meta: `Only days with data for both are compared, so figures can differ slightly from the main chart. Source: ${[...new Set([chart.source, peer.data.source])].join(', ')}`,
    };
  } else pending = !peer?.error;

  const credit = g.id === 'HYG';
  const ev = body && !credit ? eventsIn(events, body.from, body.to) : [];
  const dir = body && !body.warn ? (flat(body.a, g.bp) || flat(body.b, g.peerBp) ? 'At least one of them barely moved' : body.a > 0 === body.b > 0 ? 'They moved in the same direction' : 'They moved in opposite directions') : null;
  return (
    <Item title="Related evidence">
      {body ? (
        <>
          <P><span>{body.label}</span></P>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li><span>{g.name}</span> <N>{moveStr(body.a, g.bp)}</N></li>
            <li><span>{g.peerName}</span> <N>{moveStr(body.b, g.peerBp)}</N></li>
          </ul>
          {body.warn ? <p role="note" style={{ ...small, color: 'var(--amber)' }}>{body.warn}</p>
            : credit ? <CreditRead gap={body.a - body.b} range={range} />
            : <P><span>{dir}. </span><strong style={strong}>Moving at the same time does not prove one caused the other.</strong></P>}
          {g.id === 'US13W' && <P>The 13-week yield mostly reflects the policy rate expected soon. The 10-year also depends on growth, inflation and demand for long bonds, so the two can part ways.</P>}
          <p style={small}>{body.meta}</p>
          {!credit && (
            <>
              <P>Important US releases in the same period:</P>
              {ev.length === 0 ? <P>None found.</P> : <ul style={{ margin: 0, paddingLeft: 18 }}>{ev.map((e) => <li key={e.id}><span>{e.name}</span> <span style={small}>{`· ${when(e.ts)} · forecast ${e.forecast || '—'} · prior ${e.prior || '—'}`}</span></li>)}</ul>}
              <p style={small}>Events come from ForexFactory (unofficial). Only about the last week is available; released values are in the calendar panel when known.</p>
            </>
          )}
        </>
      ) : pending ? <div className="mi-skel" style={{ height: 96 }} aria-label="Loading comparison" /> : (
        <><P>The comparison is unavailable right now.</P>{!intraday && <button onClick={() => setTick((t) => t + 1)} className="btn" style={{ ...button, alignSelf: 'flex-start' }}>Retry</button>}</>
      )}
    </Item>
  );
}

/* ------------------------------------------------------------------ observations */
interface Draft { fact: string; view: string; question: string; unclear: boolean; reviewOn: string }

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
        {GUIDES[inst.id] && !d.question && <button type="button" onClick={() => set({ question: GUIDES[inst.id].sample })} className="btn" style={{ ...button, alignSelf: 'flex-start' }}>Use the sample question</button>}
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
