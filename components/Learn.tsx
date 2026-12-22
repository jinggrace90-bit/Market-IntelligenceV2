'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { lsGet, lsSet } from '@/lib/client';
import { fmt, pctStr, signed } from '@/lib/format';
import { displaySymbol } from '@/lib/instruments';
import { bp, commonWindow, dayKey, eventsIn, movesAfter, NOTES_KEY, readNotes, updateNotes, type Note, type Verdict } from '@/lib/learn';
import type { RangeId } from '@/lib/ranges';
import type { ChartResponse, EconEvent, Inst, Quote } from '@/lib/types';

/**
 * "Read this chart" (US10Y first) plus "My observations" (every symbol).
 * Interface labels stay English like the rest of the site; the teaching text is Chinese.
 */
const LS_OPEN = 'mi.learn.open.v1';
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

export default function Learn(p: Props) {
  const [open, setOpen] = useState(() => lsGet<boolean>(LS_OPEN, true));
  const toggle = () => { setOpen(!open); lsSet(LS_OPEN, !open); };
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [p.inst.id]);
  return (
    <section aria-labelledby="mi-learn-h" className="mi-learnbox" data-open={open}>
      <h2 id="mi-learn-h" style={{ margin: 0, padding: '6px 20px', flexShrink: 0, fontSize: 15, fontWeight: 600 }}>
        <button onClick={toggle} aria-expanded={open} aria-controls="mi-learn" className="btn" style={{ minHeight: 40, padding: 0, border: 'none', background: 'none', color: 'var(--fg)', font: 'inherit', display: 'flex', alignItems: 'center', gap: 10 }}>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', transform: open ? 'rotate(90deg)' : undefined }}><path d="M6 3l5 5-5 5" /></svg>
          Read this chart <span lang="zh-CN" style={{ fontWeight: 400, color: 'var(--soft)' }}>读懂这张图 · {displaySymbol(p.inst.id)}</span>
        </button>
      </h2>
      {open && (
        <div id="mi-learn" ref={body} lang="zh-CN" className="mi-learn">
          {p.inst.id === LESSON ? <Lesson {...p} /> : (
            <div style={box}>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.7, color: 'var(--soft)' }}>{p.inst.name} 的讲解还没写，目前先从美国 10 年期国债收益率开始。你仍可以在这里记录对 {displaySymbol(p.inst.id)} 的观察。</p>
              <button onClick={() => p.onPick(LESSON)} className="btn" style={{ ...button, alignSelf: 'flex-start' }}>打开 US10Y 讲解</button>
            </div>
          )}
          <Notes {...p} />
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ lesson */
function Item({ title, children }: { title: string; children: React.ReactNode }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><h3 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{title}</h3><div style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--soft)', display: 'flex', flexDirection: 'column', gap: 6 }}>{children}</div></div>;
}
const P = ({ children }: { children: React.ReactNode }) => <p style={{ margin: 0 }}>{children}</p>;
const N = ({ children }: { children: React.ReactNode }) => <span className="num" style={{ color: 'var(--fg)' }}>{children}</span>;

function Lesson({ range, chart, quotes, events }: Props) {
  const q = quotes[LESSON];
  const live = q?.prevClose != null ? bp(q.prevClose, q.price) : null;
  return (
    <div style={box}>
      <Item title="是什么">
        <P>US10Y 是美国 10 年期国债收益率：按现在的价格买入并持有到期，大约每年能得到的回报率。</P>
        <P>图上的高低用百分比（%）表示，变动通常用基点（bp）表示。<N>1 bp = 0.01</N> 个百分点。</P>
      </Item>
      <Item title="怎么读">
        <P>示例（不是实时报价）：收益率从 <N>4.000%</N> 升到 <N>4.031%</N>，变化是 <N>+3.1 bp</N>，也就是 <N>+0.031</N> 个百分点。</P>
        {live != null && q && <P>现在：前收盘 <N>{fmt(q.prevClose!, 3)}%</N>，最新 <N>{fmt(q.price, 3)}%</N>，变化 <N>{signed(live, 1)} bp</N>。</P>}
        {live != null && q && <p style={small}>{q.source} · 报价时间 {when(q.asOf)}</p>}
      </Item>
      <Item title="常见误解">
        <P>绿色和向上箭头只表示收益率的数字变大，<strong style={{ color: 'var(--fg)', fontWeight: 600 }}>不代表债券价格上涨</strong>。固定利率债券的价格与收益率通常反向变化：收益率上升，已发行债券的价格一般下跌。</P>
        <P>它也不说明所有资产都受益。同样是收益率上升，原因可能是经济预期变好，也可能是通胀担忧，对股票的影响并不相同。</P>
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
        label: '最近一个交易日，相对各自的前收盘', meta: `US10Y 报价 ${when(y.asOf)}；纳指报价 ${when(n.asOf)}。来源：${y.source}`,
        warn: dy !== dn ? '两个报价不在同一天，不能直接比较。' : undefined,
      };
    }
  } else if (chart?.symbol === LESSON && chart.range === range && peer?.range === range && peer.data) {
    const w = commonWindow(chart, peer.data);
    if (w) body = {
      a: bp(w.a[0], w.a[1]), b: (w.b[1] / w.b[0] - 1) * 100, from: w.from, to: w.to,
      label: `${dayKey(w.from, chart.tz)} 至 ${dayKey(w.to, chart.tz)} 的收盘`, meta: `只比较两者都有数据的日期，所以数字可能与主图略有不同。来源：${[...new Set([chart.source, peer.data.source])].join('、')}`,
    };
  } else pending = !peer?.error;

  const ev = body ? eventsIn(events, body.from, body.to) : [];
  const dir = body && !body.warn ? (Math.abs(body.a) < 0.05 || Math.abs(body.b) < 0.005 ? '其中一方几乎没有变化' : body.a > 0 === body.b > 0 ? '两者同向' : '两者反向') : null;
  return (
    <Item title="相关证据">
      {body ? (
        <>
          <P>{body.label}：</P>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li>US10Y <N>{arrow(body.a)} {signed(body.a, 1)} bp</N></li>
            <li>纳斯达克综合指数（^IXIC）<N>{arrow(body.b)} {pctStr(body.b)}</N></li>
          </ul>
          {body.warn ? <p role="note" style={{ ...small, color: 'var(--amber)' }}>{body.warn}</p> : <P>{dir}。这只是同时发生，<strong style={{ color: 'var(--fg)', fontWeight: 600 }}>不能证明谁导致了谁</strong>。</P>}
          <p style={small}>{body.meta}</p>
          <P>同一时段的美国重要数据：{ev.length === 0 && '没有找到。'}</P>
          {ev.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{ev.map((e) => <li key={e.id}>{e.name} <span style={small}>· {when(e.ts)} · 预测 {e.forecast || '—'} · 前值 {e.prior || '—'}</span></li>)}</ul>}
          <p style={small}>事件来自 ForexFactory（非官方），这里只有最近约一周的事件，且不含实际公布值。</p>
        </>
      ) : pending ? <div className="mi-skel" style={{ height: 96 }} aria-label="正在加载对比数据" /> : (
        <><P>暂时取不到对比数据。</P>{!intraday && <button onClick={() => setTick((t) => t + 1)} className="btn" style={{ ...button, alignSelf: 'flex-start' }}>重试</button>}</>
      )}
    </Item>
  );
}

/* ------------------------------------------------------------------ observations */
interface Draft { fact: string; view: string; question: string; unclear: boolean; reviewOn: string }
const SAMPLE = '未来五个交易日，US10Y 与纳斯达克综合指数的日变动是否至少三天同向？';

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
    setMsg(next ? { text: done, bad: false } : { text: '没有保存成功：浏览器禁止或已用完本地存储。请先复制你写的内容。', bad: true });
    return !!next;
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.fact.trim() || (!d.view.trim() && !d.unclear)) { setMsg({ text: '请写下新闻事实，并写你的解释或勾选“证据不足”。', bad: true }); return; }
    const n: Note = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, createdAt: new Date().toISOString(), day: dayKey(Date.now(), null), sym: inst.id, range,
      price: q?.price ?? null, priceAsOf: q?.asOf ?? null, source: q?.source ?? null,
      fact: d.fact.trim(), view: d.view.trim(), question: d.question.trim(), unclear: d.unclear, reviewOn: d.reviewOn || plusDays(7),
    };
    if (change((a) => [n, ...a], '已保存在这个浏览器。')) setDrafts(({ [inst.id]: _saved, ...rest }) => rest);
  };
  const exportAll = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(notes, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `market-observations-${today}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!notes) return <div style={box}><h3 style={{ margin: 0, fontSize: 14 }}>我的观察</h3><p role="alert" style={{ ...small, color: 'var(--amber)' }}>读不出这个浏览器里保存的观察。为避免覆盖原有内容，已暂停记录。</p></div>;
  const mine = notes.filter((n) => n.sym === inst.id);
  const dueElsewhere = [...new Set(notes.filter((n) => n.sym !== inst.id && !n.review && n.reviewOn <= today).map((n) => n.sym))];
  return (
    <div style={box}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 12px', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>我的观察 · {displaySymbol(inst.id)}</h3>
        {notes.length > 0 && <button onClick={exportAll} className="btn" style={button}>导出全部（{notes.length}）</button>}
      </div>
      {dueElsewhere.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--amber)' }}>到期待复盘：{dueElsewhere.map((s) => <button key={s} onClick={() => onPick(s)} className="btn num" style={button}>{displaySymbol(s)}</button>)}</div>}
      <details>
        <summary className="btn" style={{ fontSize: 13, lineHeight: '32px' }}>每天 10 分钟怎么练</summary>
        <ol style={{ margin: '4px 0 0', paddingLeft: 20, fontSize: 13, lineHeight: 1.8, color: 'var(--soft)' }}>
          <li>比较两张图，例如 US10Y 和纳斯达克综合指数。</li>
          <li>找一条新闻，只写事实，再另外写你的解释。</li>
          <li>写一个能验证对错的问题。</li>
          <li>一周后逐日核对，写下反例和要修正的判断。</li>
        </ol>
      </details>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Label text="新闻事实" hint="发生了什么，不写原因"><textarea rows={2} maxLength={1000} value={d.fact} onChange={(e) => set({ fact: e.target.value })} style={field} /></Label>
        <Label text="我的解释" hint="你认为为什么"><textarea rows={2} maxLength={1000} value={d.view} onChange={(e) => set({ view: e.target.value })} style={field} /></Label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, minHeight: 32 }}><input type="checkbox" checked={d.unclear} onChange={(e) => set({ unclear: e.target.checked })} style={{ width: 18, height: 18 }} />证据不足，暂不下结论</label>
        <Label text="要验证的问题" hint="可选"><textarea rows={2} maxLength={500} value={d.question} onChange={(e) => set({ question: e.target.value })} style={field} /></Label>
        {inst.id === LESSON && !d.question && <button type="button" onClick={() => set({ question: SAMPLE })} className="btn" style={{ ...button, alignSelf: 'flex-start' }}>填入示例问题</button>}
        <Label text="复盘日"><input type="date" min={today} value={d.reviewOn} onChange={(e) => set({ reviewOn: e.target.value })} style={{ ...field, colorScheme: 'dark', maxWidth: 200 }} /></Label>
        <button type="submit" className="btn" style={primary}>保存观察</button>
        <p role="status" style={{ ...small, color: msg?.bad ? 'var(--amber)' : 'var(--muted)' }}>{msg?.text ?? '只保存在这个浏览器，不会同步到账户。清除浏览器数据会一并删除，请定期导出。'}</p>
      </form>
      {mine.length > 0 && <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{mine.map((n) => <NoteItem key={n.id} n={n} dp={inst.dp} unit={inst.unit} due={!n.review && n.reviewOn <= today} change={change} />)}</ul>}
    </div>
  );
}

const VERDICT: Record<Verdict, string> = { held: '判断成立', failed: '判断不成立', unclear: '证据不足' };

function NoteItem({ n, dp, unit, due, change }: { n: Note; dp: number; unit: string; due: boolean; change: (fn: (n: Note[]) => Note[], done: string) => boolean }) {
  const [mode, setMode] = useState<'view' | 'review' | 'delete'>('view');
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [counter, setCounter] = useState('');
  const [fix, setFix] = useState('');
  const row = (k: string, v: string) => v && <p style={{ margin: 0, overflowWrap: 'anywhere' }}><span style={{ color: 'var(--muted)' }}>{k}：</span>{v}</p>;
  const save = () => {
    if (!verdict) return;
    const review = { at: new Date().toISOString(), verdict, counter: counter.trim(), fix: fix.trim() };
    if (change((a) => a.map((x) => (x.id === n.id ? { ...x, review } : x)), '复盘已保存。')) setMode('view');
  };
  return (
    <li style={{ padding: '14px 0', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, lineHeight: 1.6 }}>
      <p style={small}>{when(n.createdAt)} · {n.range}{n.price != null && n.priceAsOf && <> · 当时 <span className="num">{fmt(n.price, dp)}{unit === '%' ? '%' : ''}</span>（{n.source}，报价时间 {when(n.priceAsOf)}）</>}</p>
      {row('事实', n.fact)}{row('解释', n.view)}{n.unclear && <p style={{ margin: 0, color: 'var(--soft)' }}>标记为证据不足</p>}{row('问题', n.question)}
      <p style={{ margin: 0, color: due ? 'var(--amber)' : 'var(--muted)' }}>{n.review ? `已复盘：${VERDICT[n.review.verdict]}` : due ? `该复盘了（${n.reviewOn}）` : `复盘日 ${n.reviewOn}`}</p>
      {n.review && <>{row('反例', n.review.counter)}{row('修正', n.review.fix)}</>}
      {mode === 'review' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14, background: 'var(--bg)', borderRadius: 8 }}>
          {n.sym === LESSON && <DailyCheck day={n.day} />}
          <div role="group" aria-label="复盘结果" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(VERDICT) as Verdict[]).map((v) => <button key={v} type="button" onClick={() => setVerdict(v)} aria-pressed={verdict === v} className="btn" style={verdict === v ? primary : button}>{VERDICT[v]}</button>)}
          </div>
          <Label text="反例" hint="哪一天或哪件事不符合"><textarea rows={2} maxLength={1000} value={counter} onChange={(e) => setCounter(e.target.value)} style={field} /></Label>
          <Label text="需要修正的判断"><textarea rows={2} maxLength={1000} value={fix} onChange={(e) => setFix(e.target.value)} style={field} /></Label>
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {mode === 'view' && <>{!n.review && <button onClick={() => setMode('review')} className="btn" style={button}>{due ? '开始复盘' : '提前复盘'}</button>}<button onClick={() => setMode('delete')} className="btn" style={button}>删除</button></>}
        {mode === 'review' && <><button onClick={save} disabled={!verdict} className="btn" style={{ ...primary, opacity: verdict ? 1 : 0.5 }}>保存复盘</button><button onClick={() => setMode('view')} className="btn" style={button}>取消</button></>}
        {mode === 'delete' && <><button onClick={() => change((a) => a.filter((x) => x.id !== n.id), '已删除。')} className="btn" style={{ ...button, color: 'var(--amber)' }}>确认删除</button><button onClick={() => setMode('view')} className="btn" style={button}>保留</button></>}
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
  if (!s) return <div className="mi-skel" style={{ height: 120 }} aria-label="正在加载每日数据" />;
  if (s === 'error') return <p style={small}>暂时取不到每日数据，请对照主图自行核对。</p>;
  if (day < dayKey(s.y.points[0][0], s.y.tz)) return <p style={small}>这条观察超过六个月，每日数据已不在范围内。</p>;
  const same = moves.filter((m) => m.same).length;
  const cell = { padding: '4px 12px 4px 0', textAlign: 'left', fontWeight: 400 } as const;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p style={{ margin: 0 }}>记录后已完成 {moves.length} 个交易日，其中 {same} 天同向{moves.length < 5 && '。还不满五天，结论可能会变'}。</p>
      {moves.length > 0 && (
        <table className="num" style={{ borderCollapse: 'collapse', fontSize: 12 }}>
          <thead><tr style={{ color: 'var(--muted)' }}><th scope="col" style={cell}>日期</th><th scope="col" style={cell}>US10Y</th><th scope="col" style={cell}>纳指综合</th><th scope="col" style={cell}>同向</th></tr></thead>
          <tbody>{moves.map((m) => <tr key={m.day}><td style={cell}>{m.day}</td><td style={cell}>{arrow(m.a)} {signed(m.a, 1)}bp</td><td style={cell}>{arrow(m.b)} {pctStr(m.b)}</td><td style={cell}>{m.same ? '是' : '否'}</td></tr>)}</tbody>
        </table>
      )}
      <p style={small}>按收盘计算，不含当天未收盘的数据，也不含只有一方交易的日子。来源：{[...new Set([s.y.source, s.n.source])].join('、')}，数据到 {when(s.y.asOf)}。</p>
    </div>
  );
}
