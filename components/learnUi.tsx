import { useEffect, useState } from 'react';
import { CHANGED, type Store, type Verdict } from '@/lib/notebook';
import type { ChartResponse } from '@/lib/types';

/** Styles and small parts shared by the guides and the notebook. */
export const box = { display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0, padding: '18px 20px' } as const;
export const small = { margin: 0, fontSize: 12, lineHeight: 1.6, color: 'var(--muted)' } as const;
export const field = { width: '100%', minHeight: 44, padding: '9px 12px', background: 'var(--bg)', border: '1px solid var(--line4)', borderRadius: 8, color: 'var(--fg)', fontSize: 14, fontFamily: 'inherit', lineHeight: 1.5, resize: 'vertical' } as const;
export const dateField = { ...field, colorScheme: 'dark', maxWidth: 200 } as const;
export const button = { minHeight: 44, padding: '0 14px', borderRadius: 8, border: '1px solid var(--line4)', background: 'transparent', color: 'var(--fg)', fontSize: 13 } as const;
export const primary = { ...button, border: 'none', background: 'var(--fg)', color: 'var(--bg)', fontWeight: 600 } as const;

export const VERDICT: Record<Verdict, string> = { held: 'Held up', failed: 'Did not hold up', unclear: 'Not enough evidence' };
export const NOT_SAVED = 'Not saved: this browser’s storage is blocked or full. Copy your text before leaving.';
export const arrow = (v: number) => (v > 1e-6 ? '↑' : v < -1e-6 ? '↓' : '→');
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const plusDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return localDay(d); };
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export async function loadChart(symbol: string, range: string, signal: AbortSignal): Promise<ChartResponse> {
  const r = await fetch(`/api/chart?symbol=${encodeURIComponent(symbol)}&range=${range}`, { signal });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

export function Label({ text, hint, children }: { text: string; hint?: string; children: React.ReactNode }) {
  return <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}><span>{text}{hint && <span style={{ color: 'var(--muted)' }}> {hint}</span>}</span>{children}</label>;
}
export const Out = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}<span className="sr-only"> (opens in a new tab)</span> <span aria-hidden="true">↗</span></a>;
export const Row = ({ k, v }: { k: string; v: string }) => (v ? <p style={{ margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}><span style={{ color: 'var(--muted)' }}>{k}: </span><span>{v}</span></p> : null);

const kept = new Map<string, unknown>();
/** State that survives closing and reopening a panel, so half-written text is not lost. Gone after a reload. */
export function useKept<T>(key: string, initial: T) {
  const [v, set] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial));
  useEffect(() => { kept.set(key, v); }, [key, v]);
  return [v, set] as const;
}

/** A saved list that follows changes made here, by an import, or in another tab. */
export function useList<T>(store: Store<T>): T[] | null {
  const [list, setList] = useState<T[] | null>(() => store.read());
  useEffect(() => {
    const own = () => setList(store.read());
    const other = (e: StorageEvent) => { if (e.key === store.key || e.key === null) own(); };
    window.addEventListener(CHANGED, own);
    window.addEventListener('storage', other);
    return () => { window.removeEventListener(CHANGED, own); window.removeEventListener('storage', other); };
  }, [store]);
  return list;
}
