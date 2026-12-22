/**
 * Keeps the page working while the browser translates it (Google Translate in Chrome).
 *
 * The translator swaps React's text nodes for <font> elements. React still holds the old nodes, so
 *  - removing or inserting next to one throws and takes the whole page down;
 *  - updating one changes nothing on screen, which would leave an old price showing.
 * We remember which <font> replaced which text node, act on the <font> instead, and put the text node
 * back when React changes it (the translator then translates it again). Untranslated pages behave as usual.
 */
let installed = false;

export function installTranslateGuard() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const swapped = new WeakMap<Node, Element>(); // text node -> the <font> now in its place
  let active = false;
  const isFont = (n: Node | null | undefined): n is Element => n?.nodeName === 'FONT';

  const obs = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') {
        const font = swapped.get(r.target);
        if (font?.parentNode && !r.target.parentNode) { swapped.delete(r.target); font.parentNode.replaceChild(r.target, font); }
        continue;
      }
      for (const t of r.removedNodes) {
        if (t.nodeType !== Node.TEXT_NODE || t.parentNode) continue;
        // The <font> comes in the same step, just before or after, or in a later step at the same spot.
        const font = [...r.addedNodes, r.previousSibling, r.nextSibling].find(isFont)
          ?? records.filter((x) => x.target === r.target && x.previousSibling === r.previousSibling && x.nextSibling === r.nextSibling).flatMap((x) => [...x.addedNodes]).find(isFont);
        if (!font) continue;
        active = true;
        swapped.set(t, font);
        obs.observe(t, { characterData: true });
      }
    }
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });

  /** What stands in for `child` directly under `parent` right now, or null. */
  const standIn = (parent: Node, child: Node): Node | null => {
    const font = swapped.get(child);
    if (font?.parentNode === parent) return font;
    let n: Node | null = child; // the translator may also have moved the text node inside its <font>
    while (n && n.parentNode !== parent) n = n.parentNode;
    return isFont(n) ? n : null;
  };

  const remove = Node.prototype.removeChild, insert = Node.prototype.insertBefore;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode === this) return remove.call(this, child) as T;
    const s = standIn(this, child);
    if (s) { remove.call(this, s); return child; }
    if (active && child.nodeType === Node.TEXT_NODE) return child; // already gone from the page
    return remove.call(this, child) as T; // a real mistake: let it throw
  };
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, ref: Node | null): T {
    if (!ref || ref.parentNode === this) return insert.call(this, node, ref) as T;
    const s = standIn(this, ref);
    return insert.call(this, node, s ?? (active && ref.nodeType === Node.TEXT_NODE ? null : ref)) as T;
  };
}
