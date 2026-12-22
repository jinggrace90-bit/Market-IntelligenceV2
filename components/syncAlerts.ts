import { ALL_STATIC } from '@/lib/instruments';
import type { AlertRule } from './Panels';

export const LS_ALERTS = 'mi.alerts.v1';

export async function syncAlerts(signal: AbortSignal, update: (cloud: AlertRule[], pending: AlertRule[], count: number) => void) {
  const sync = async () => {
    signal.throwIfAborted();
    const response = await fetch('/api/alerts', { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
    if (!response.ok) throw new Error('Could not check saved alerts.');
    const cloud: AlertRule[] = (await response.json()).alerts;
    if (!Array.isArray(cloud)) throw new Error('Invalid alert list.');
    const read = (): AlertRule[] => JSON.parse(localStorage.getItem(LS_ALERTS) ?? '[]');
    let count = 0;
    const pending = read();
    update(cloud, pending, count);
    // A previous POST may have succeeded even if its response never arrived.
    const available = [...cloud];
    let full = false;
    for (const rule of pending) {
      signal.throwIfAborted();
      const y = rule.y || ALL_STATIC.find(x => x.id === rule.sym)?.y;
      if (!y) continue;
      const matches = (a: AlertRule) => a.sym === rule.sym && a.y === y && a.cond === rule.cond && a.val === rule.val;
      const index = available.findIndex(matches);
      if (index >= 0) {
        available.splice(index, 1);
      } else {
        if (full) continue;
        try {
          const res = await fetch('/api/alerts', {
            method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sym: rule.sym, y, cond: rule.cond, val: rule.val }),
          });
          if (res.status === 401) break;
          if (res.status === 409) full = true;
          if (!res.ok) continue;
          const saved = (await res.json()).alert;
          if (!saved?.id || !matches(saved)) continue;
          cloud.push(saved);
        } catch { continue; }
      }
      signal.throwIfAborted();
      // Preserve alerts added in another tab while this request was in flight.
      const remaining = read();
      const i = remaining.findIndex(a => a.sym === rule.sym && a.y === rule.y && a.cond === rule.cond && a.val === rule.val);
      if (i < 0) continue;
      remaining.splice(i, 1);
      localStorage.setItem(LS_ALERTS, JSON.stringify(remaining));
      update([...cloud], remaining, ++count);
    }
    return full;
  };
  return navigator.locks ? navigator.locks.request(LS_ALERTS, { signal }, sync) : sync();
}
