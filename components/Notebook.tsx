'use client';
import { useRef, useState } from 'react';
import { backupText, importBackup, noteStore, viewStore } from '@/lib/notebook';
import { displaySymbol } from '@/lib/instruments';
import type { RangeId } from '@/lib/ranges';
import type { Inst, Quote } from '@/lib/types';
import { button, box, localDay, small, useKept, useList } from './learnUi';
import Observations from './Observations';
import Views from './Views';

const due = (a: { review?: unknown; reviewOn: string }[] | null) => { const today = localDay(); return (a ?? []).filter((x) => !x.review && x.reviewOn <= today).length; };

/** Mark on the notebook button while something is ready to review. */
export function DueDot({ color }: { color: string }) {
  const n = due(useList(noteStore)) + due(useList(viewStore));
  return n > 0 ? <span aria-hidden="true" className="mi-raildot" style={{ width: 7, height: 7, borderRadius: 4, background: color }} /> : null;
}

/** Side panel: my observations, other people's views, and one backup file for both. */
export default function Notebook(p: { inst: Inst; range: RangeId; quotes: Record<string, Quote>; onPick: (id: string) => void }) {
  const [tab, setTab] = useKept<'mine' | 'others'>('tab', 'mine');
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const n = useList(noteStore), v = useList(viewStore);
  const today = localDay(), total = (n?.length ?? 0) + (v?.length ?? 0);

  const exportAll = () => {
    const url = URL.createObjectURL(new Blob([backupText(n ?? [], v ?? [])], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `market-notebook-${today}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg(n && v ? null : { text: 'One of the two lists could not be read and is not in this file.', bad: true });
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    const r = f.size > 5_000_000 ? { error: 'This file is too large to be a backup from this site.' } : importBackup(await f.text().catch(() => ''));
    if (file.current) file.current.value = ''; // so the same file can be chosen again
    if ('error' in r) { setMsg({ text: r.error, bad: true }); return; }
    setMsg({ text: `Import finished: ${r.added} added, ${r.updated} updated.${r.unreadable ? ` ${r.unreadable} could not be read and were skipped.` : ''}`, bad: r.unreadable > 0 });
  };
  const tabs = [['mine', 'My observations', n], ['others', 'Others’ views', v]] as const;
  return (
    <div id="mi-notebook" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', scrollbarWidth: 'thin' }}>
      <div style={{ ...box, paddingBottom: 0 }}>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--soft)' }}><span>Notes for </span><span className="num" translate="no" style={{ color: 'var(--fg)', border: '1px solid var(--line4)', borderRadius: 6, padding: '2px 8px' }}>{displaySymbol(p.inst.id)}</span></p>
        <div role="group" aria-label="Notebook lists" className="mi-guides" style={{ padding: 0 }}>
          {tabs.map(([id, label, list]) => <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id} className="btn"><span>{label}</span>{due(list) > 0 && <span>{` · ${due(list)} due`}</span>}</button>)}
        </div>
      </div>
      <div hidden={tab !== 'mine'}><Observations {...p} /></div>
      <div hidden={tab !== 'others'}><Views inst={p.inst} quotes={p.quotes} onPick={p.onPick} /></div>
      <div style={{ ...box, borderTop: '1px solid var(--line3)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {total > 0 && <button onClick={exportAll} className="btn" style={button}>{`Export all (${total})`}</button>}
          <button onClick={() => file.current?.click()} className="btn" style={button}>Import backup</button>
          <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={(e) => importFile(e.target.files?.[0])} />
        </div>
        <p role="status" style={{ ...small, color: msg?.bad ? 'var(--amber)' : 'var(--muted)' }}>{msg?.text ?? 'Observations and views are saved only in this browser, not in your account. Clearing browser data deletes them. To move them to another device, export here and import there.'}</p>
      </div>
    </div>
  );
}
