'use client';
import { useRef, useState } from 'react';
import { backupText, importBackup, noteStore, viewStore } from '@/lib/notebook';
import { button, box, localDay, small, useList } from './learnUi';

/** Frame around the two lists: switcher and one backup file for both. Lists are hidden, not removed, so typed text is kept. */
export default function Notebook({ observations, views }: { observations: React.ReactNode; views: React.ReactNode }) {
  const [tab, setTab] = useState<'mine' | 'others'>('mine');
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const n = useList(noteStore), v = useList(viewStore);
  const today = localDay(), total = (n?.length ?? 0) + (v?.length ?? 0);
  const due = (a: { review?: unknown; reviewOn: string }[] | null) => (a ?? []).filter((x) => !x.review && x.reviewOn <= today).length;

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
    <div id="mi-notebook">
      <div style={{ ...box, paddingBottom: 0 }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Notebook</h3>
        <div role="group" aria-label="Notebook lists" className="mi-guides" style={{ padding: 0 }}>
          {tabs.map(([id, label, list]) => <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id} className="btn"><span>{label}</span>{due(list) > 0 && <span>{` · ${due(list)} due`}</span>}</button>)}
        </div>
      </div>
      <div hidden={tab !== 'mine'}>{observations}</div>
      <div hidden={tab !== 'others'}>{views}</div>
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
