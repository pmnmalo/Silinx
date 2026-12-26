// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A side panel drawn again without taking what the user is doing in it (#11009). Its editor asks for a drawing at every
// change and at redraws that come by themselves (a board's drawing loaded, a file saved): each made its fields and buttons
// again, so a button pressed was gone at its release (no click) and a number being typed was saved as far as it was. Now:
// - what it shows is the same: the panel is left as it is;
// - a button or a field held down (the mouse, a pen, Space): the drawing waits for the release, or for the press given up;
// - a field being edited: its row alone stays, its text as typed, everything around it drawn at once; it follows the rest
//   when it is left;
// - another item shown, or its fields locked: nothing is waited for. What was typed is set on its own item, as leaving the
//   field does, and dropped when that item is gone or locked.

const FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=button]), select, textarea';
const values = (host) => [...host.querySelectorAll('input, select, textarea, button')].map((e) => [e.value, !!e.checked, !!e.disabled, !!e.readOnly, !!e.hidden]);
// a row by what it is for: its label and its fields' names, as made (English)
const rowName = (row) => JSON.stringify([row.className, row.querySelector('span')?.textContent ?? '', ...[...row.querySelectorAll(FIELD)].map((e) => [e.className, { ...e.dataset }])]);

/**
 * The keeper of a panel's sections `hosts` (elements the panel's own rows are the children of). `item()` names what they
 * show, its lock too; `lost(item)` whether what was typed for `item` has nowhere to go (deleted, locked now);
 * `make(boxes)` makes the rows in `boxes`, one empty element per host; `data()` what the rows' handlers read and the rows do
 * not show; `after()` runs once the panel is as it should be. Returns draw({ force }): force, made again even when it
 * looks the same (what a row reads by itself may have changed).
 * A row left as it is keeps its handlers: they change the item by its id, in the document as it is then, and what they read
 * of the item they were made with is in data().
 */
export function keepPanel({ hosts, item, lost = () => false, make, data = () => null, after = () => {} }) {
  const names = new WeakMap(), doc = hosts[0].ownerDocument, win = doc.defaultView;
  let shown = null, print = null;       // the item shown, and what its rows were as made
  let stale = false, older = false;     // a field was changed: made again at the next drawing; a row is one kept, older than the rest
  let press = null, waiting = false;    // the press under way (its listeners' controller), a drawing waiting for its end
  let typed = false, dropping = false;  // the field being edited has a text not set yet; it is being dropped
  let twin = null;                      // the field of the kept row as last made, with the item as it is now: { el (the kept one's), now }
  let done = null;                      // the field whose change was just set: made again with the rest
  const inside = (e) => hosts.some((x) => x.contains(e));
  // the field being edited, its host and its row
  const editing = () => {
    const el = doc.activeElement;
    if (!el?.matches?.(FIELD) || !inside(el)) return null;
    const host = hosts.find((x) => x.contains(el));
    return { el, host, row: [...host.children].find((r) => r.contains(el)) };
  };

  function endPress() {
    if (!press) return;
    press.abort(); press = null;
    // (after the click, which follows the release)
    setTimeout(() => { if (waiting && !press) redraw(); }, 0);
  }
  const redraw = () => { if (hosts[0].isConnected) draw(); };
  function startPress(released) {
    press?.abort();
    press = new AbortController();
    const on = { signal: press.signal, capture: true };
    for (const type of ['blur', ...released]) win.addEventListener(type, (e) => { if (type !== 'blur' || e.target === win) endPress(); }, on);
    // (released where the page was not told: the pointer back with no button down)
    win.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && e.buttons === 0) endPress(); }, on);
  }
  for (const host of hosts) {
    // (not a choice's: its list open is an edit, and its release goes to the list)
    host.addEventListener('pointerdown', (e) => { done = null; if (!e.target.closest?.('select')) startPress(['pointerup', 'pointercancel']); }, true);
    host.addEventListener('keydown', (e) => { if (e.key === ' ' && e.target.matches?.('button, input[type=checkbox]') && !e.repeat) startPress(['keyup', 'focusout']); }, true);
    host.addEventListener('input', () => { typed = true; done = null; }, true);
    host.addEventListener('change', (e) => {
      typed = false; stale = true; done = e.target;
      const to = !dropping && twin?.el === e.target ? twin.now : null;
      if (dropping || to) e.stopImmediatePropagation();
      // (a kept row's handlers are of the item as it was, its angle, its last value: the change is its twin's to make)
      if (to) { to.value = e.target.value; if (to.value === e.target.value) to.dispatchEvent(new win.Event('change')); }
    }, true);
    // (left: the row kept as it was follows the rest)
    host.addEventListener('focusout', () => { typed = false; if (older) setTimeout(() => { if (older && !editing()) { if (press) waiting = true; else redraw(); } }, 0); });
  }

  // another item, or locked: the edit under way ended first, its text set on its own item or dropped
  function endEdit() {
    const e = editing();
    if (!e || !typed) return;
    dropping = lost(shown);
    try { e.el.blur(); } finally { dropping = false; typed = false; }
  }
  // the rows of `box` put around the row being edited (its field following when nothing is typed); false: it has no such row now
  function around({ el, host, row }, box) {
    const now = [...box.children].find((r) => names.get(r) === names.get(row));
    if (!now) return false;
    const made = now.querySelectorAll(FIELD)[[...row.querySelectorAll(FIELD)].indexOf(el)];
    if (!made) return false;
    if (!typed && el.value !== made.value) el.value = made.value;
    twin = { el, now: made };
    const rows = [...box.children], at = rows.indexOf(now);
    for (const r of [...host.children]) if (r !== row) r.remove();
    row.before(...rows.slice(0, at)); row.after(...rows.slice(at + 1));
    return true;
  }

  function draw({ force = false } = {}) {
    if (force) stale = true;
    if (shown !== null && item() !== shown) { endEdit(); press?.abort(); press = null; stale = true; }
    if (press) { waiting = true; return; }
    waiting = false;
    const boxes = hosts.map(() => doc.createElement('div'));
    make(boxes);
    const is = item(), p = JSON.stringify([is, data(), boxes.map((b) => [b.innerHTML, values(b)])]);
    if (!stale && !older && p === print) return;
    for (const b of boxes) for (const r of b.children) names.set(r, rowName(r));
    const now = is === shown ? editing() : null, edit = now?.el === done ? null : now;
    let kept = false;
    twin = null;
    hosts.forEach((host, i) => {
      if (edit?.host === host && around(edit, boxes[i])) kept = true;
      else {
        dropping = edit?.host === host;   // (its row is no more: the text has nowhere to go)
        try { host.replaceChildren(...boxes[i].childNodes); } finally { dropping = false; }
      }
    });
    shown = is; print = p; stale = false; older = kept; done = null; if (!kept) typed = false;
    after();
  }
  return draw;
}
