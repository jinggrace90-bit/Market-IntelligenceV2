import { NextRequest, NextResponse } from 'next/server';
import { MAX_ALERTS_PER_USER } from '@/lib/alerts';
import { sameOrigin, sessionUser } from '@/lib/session';
import * as store from '@/lib/store';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const SYM = /^[A-Za-z0-9^.=\-]{1,20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const view = (a: store.AlertRow) => ({
  id: a.id, sym: a.sym, y: a.y, cond: a.cond, val: a.val,
  triggered_at: a.triggered_at, triggered_price: a.triggered_price, triggered_asof: a.triggered_asof,
  // Rows fired by the previous version have no delivery state: derive it.
  delivery: a.delivery ?? (!a.triggered_at ? null : a.notified === true ? 'sent' : a.notified === false ? 'failed' : 'unknown'),
});

export async function GET(req: NextRequest) {
  const u = await sessionUser(req);
  if (!u) return NextResponse.json({ error: 'sign in first' }, { status: 401, headers: NO_STORE });
  try {
    return NextResponse.json({ alerts: (await store.listAlerts(u.id)).map(view) }, { headers: NO_STORE });
  } catch (e) {
    console.error('[alerts] read failed:', (e as Error).message);
    return NextResponse.json({ error: 'Could not load alerts.' }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403, headers: NO_STORE });
  const u = await sessionUser(req);
  if (!u) return NextResponse.json({ error: 'sign in first' }, { status: 401, headers: NO_STORE });
  let b: { sym?: unknown; y?: unknown; cond?: unknown; val?: unknown } = {};
  try { b = await req.json(); } catch { /* validated below */ }
  const { sym, y, cond, val } = b;
  if (typeof sym !== 'string' || typeof y !== 'string' || !SYM.test(sym) || !SYM.test(y) || (cond !== 'above' && cond !== 'below') || typeof val !== 'number' || !Number.isFinite(val) || Math.abs(val) > 1e12) {
    return NextResponse.json({ error: 'bad request' }, { status: 400, headers: NO_STORE });
  }
  try {
    const mine = await store.listAlerts(u.id);
    if (mine.filter((a) => !a.triggered_at).length >= MAX_ALERTS_PER_USER) {
      return NextResponse.json({ error: `You can watch up to ${MAX_ALERTS_PER_USER} alerts at once. Delete one first.` }, { status: 409, headers: NO_STORE });
    }
    return NextResponse.json({ alert: view(await store.addAlert(u.id, { sym, y, cond, val })) }, { status: 201, headers: NO_STORE });
  } catch (e) {
    console.error('[alerts] create failed:', (e as Error).message);
    return NextResponse.json({ error: 'Could not save the alert.' }, { status: 500, headers: NO_STORE });
  }
}

export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403, headers: NO_STORE });
  const u = await sessionUser(req);
  if (!u) return NextResponse.json({ error: 'sign in first' }, { status: 401, headers: NO_STORE });
  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!UUID.test(id)) return NextResponse.json({ error: 'bad request' }, { status: 400, headers: NO_STORE });
  try {
    await store.deleteAlert(u.id, id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    console.error('[alerts] delete failed:', (e as Error).message);
    return NextResponse.json({ error: 'Could not delete the alert.' }, { status: 500, headers: NO_STORE });
  }
}
