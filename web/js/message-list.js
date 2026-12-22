// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The console's Errors and Warnings from the keyboard (#9398): each list one tab stop, its current message (the first,
// then the last one that had the focus); ↑ / ↓, Home and End go from one to another, Enter opens it as a click does (its
// document takes the keyboard, #5300), Tab goes on to that message's own buttons (its explanation, its fixes, its
// action) and out of the list. The list drawn again (a check, a run's lines) keeps the current message and the focus.
import { openFocused } from './doc-focus.js';

const BUTTONS = 'button, [role=button]';
const rowsOf = el => [...el.querySelectorAll(':scope > .diag')];

/** The list `el` (its messages .diag, each with `key`, the same when it is drawn again, and `openIt()`). redraw(draw):
 *  the list drawn by `draw()`; `empty()`: it had the focus and lists nothing now. */
export function messageList(el, { empty = () => {} } = {}) {
  let cur = null, at = 0;
  const mark = row => {
    const rows = rowsOf(el);
    for (const r of rows) for (const x of [r, ...r.querySelectorAll(BUTTONS)]) x.tabIndex = r === row ? 0 : -1;
    cur = row?.key ?? null;
    at = Math.max(0, rows.indexOf(row));
  };
  el.addEventListener('focusin', e => { const row = e.target.closest('.diag'); if (row && row.tabIndex !== 0) mark(row); });
  el.addEventListener('keydown', e => {
    const row = e.target.closest('.diag');
    if (!row || e.altKey || e.ctrlKey || e.metaKey) return;
    const rows = rowsOf(el), i = rows.indexOf(row);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 }[e.key];
    if (to !== undefined) rows[Math.max(0, Math.min(rows.length - 1, to))].focus();
    else if (e.target === row && e.key === 'Enter') openFocused(row.openIt, el);
    else if (e.target !== row && e.target.tagName !== 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) e.target.click();   // (a button does it itself)
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  return {
    redraw(draw) {
      const had = el.contains(document.activeElement);
      draw();
      const rows = rowsOf(el), row = rows.find(r => r.key === cur) ?? rows[Math.min(at, rows.length - 1)];
      mark(row);
      if (had) { if (row) row.focus({ preventScroll: true }); else empty(); }
    },
  };
}
