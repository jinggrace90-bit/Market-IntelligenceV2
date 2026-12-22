import { useEffect, useState } from 'react';
import { instFromHit } from '@/lib/client';
import { ALL_STATIC } from '@/lib/instruments';
import type { SearchHit } from '@/lib/sources/yahoo-types';
import type { Inst } from '@/lib/types';

export function useSymbolSearch(query: string, extra: Inst[]) {
  const qq = query.trim();
  const [response, setResponse] = useState<{ query: string; hits: SearchHit[]; failed: boolean }>();
  useEffect(() => {
    setResponse(undefined);
    if (!qq) return;
    const ac = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await fetch('/api/search?q=' + encodeURIComponent(qq), { signal: ac.signal });
        if (!r.ok) throw new Error();
        const { results } = await r.json();
        if (!ac.signal.aborted) setResponse({ query: qq, hits: results, failed: false });
      } catch {
        if (!ac.signal.aborted) setResponse({ query: qq, hits: [], failed: true });
      }
    }, 250);
    return () => { clearTimeout(timer); ac.abort(); };
  }, [qq]);

  const current = response?.query === qq ? response : undefined;
  const term = qq.toLowerCase();
  const known = [...ALL_STATIC, ...extra];
  const local = known.filter(x => [x.id, x.y, x.name].some(v => v.toLowerCase().includes(term)));
  const remote = (current?.hits ?? []).map(h => known.find(x => x.y === h.symbol) ?? instFromHit(h));
  const results = [...local, ...remote].filter((x, i, all) => all.findIndex(y => y.y === x.y) === i)
    .sort((a, b) => Number(b.y.toLowerCase() === term) - Number(a.y.toLowerCase() === term)).slice(0, 10);
  return { qq, results, searching: !!qq && !current, searchFailed: current?.failed };
}
