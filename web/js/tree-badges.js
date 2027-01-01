// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A tree's row (#7660, #11282): the Design pane's (web/js/design.js treeItem), the Simulation and Implementation tabs'
// (web/js/processes.js renderProcessTree) and SSim's (web/js/isim-tree.js) drawn by the same function, treeRow, so that a row
// looks the same in each, its parts in one order (docs/UI-GUIDELINES.md): its arrow, its icon, its name, the mark of its
// state right after it, its views' badges ([Circuit], [VHDL-2008]: .badge, .base for the base one), its meta in brackets
// ((xc3s250e-4-cp132), (Arduino Uno)), its tags ([Add]), then what stays at the row's end (git's mark). Styled by .tree's
// rules (web/css/theme.css, web/css/app.css).
import { h } from './dom.js';
import { icon, icons } from './icons.js';
import { runUserAction } from './ui.js';

/** The badges `badges` ([{ text, title, base?, warn?, open(), context(e)? }]) of a row, in their span (null: none).
 *  `pick()`: the row selected first; `context(e, b)`: a badge's right-click (its own `b.context(e)` by default; with neither,
 *  the row's own menu, #11775). */
function rowBadges(badges = [], { pick = () => {}, context = null } = {}) {
  if (!badges.length) return null;
  return h('span', { class: 'badges' }, badges.map((b) => {
    const el = h('button', { type: 'button', class: `badge${b.base ? ' base' : ''}${b.warn ? ' warn' : ''}`, tabindex: '-1', title: b.title }, b.text);
    el.addEventListener('click', (e) => { e.stopPropagation(); pick(); b.open?.(); });
    el.addEventListener('dblclick', (e) => e.stopPropagation());
    el.addEventListener('contextmenu', (e) => {
      if (!context && !b.context) return;   // (the row's, which the event goes on to)
      e.preventDefault(); e.stopPropagation();
      if (context) context(e, b); else { pick(); b.context(e); }
    });
    return el;
  }));
}

/** A row's meta ("(xc3s250e-4-cp132)"), or null. */
const rowMeta = (meta) => (meta ? h('span', { class: 'meta' }, meta) : null);

/** A row's tags ([I/O Pins], #5878; the Simulation tab's top row's [Add], #9129: { id, text, title, run }), after its name,
 *  its badges and its meta, or null; one with nothing to run (the Library's, #7516) a note, outlined, no button. `pick()`:
 *  the row selected first. Its command runs as a menu's does (#12210): one Undo step, a version kept first. */
function rowTags(tags, { pick = () => {} } = {}) {
  if (!tags?.length) return null;
  return h('span', { class: 'row-tags' }, ...tags.map(t => {
    if (!t.run) return h('span', { class: 'row-tag row-note', title: t.title, 'data-tag': t.id }, t.text);
    const b = h('button', { type: 'button', class: 'row-tag', tabindex: '-1', title: t.title, 'data-tag': t.id }, t.text);
    b.addEventListener('click', e => { e.stopPropagation(); pick(); runUserAction(t.title, t.run); });
    b.addEventListener('dblclick', e => e.stopPropagation());
    return b;
  }));
}

// (each state's name, for a screen reader, #9398)
const STATE_NAME = { ok: 'Done', warn: 'Done, with warnings', err: 'Failed', running: 'Running', stale: 'Out of date' };
/** The mark of a row's state ('ok', 'warn', 'err', 'running', 'stale'), right after its name (#11282), `tip` its own tip, or null. */
const rowState = (st, tip) => (st ? h('span', { class: 'status', 'data-status': st, role: 'img', 'aria-label': STATE_NAME[st], ...(tip ? { title: tip } : {}), html: icons[st] }) : null);

/** A tree's row: `twisty` its arrow's element, `ico` its icon's name or element, `label` its name (`raw`: not translated),
 *  `state` its state (`stateTip` its tip), `badges`, `meta`, `tags`, `end` what stays at the row's end; `pick()` selects it (its badges' and its
 *  tags' click), `context(e, badge)` a badge's right-click, `cls` and `attrs` the row's own. A name cut in a narrow panel is
 *  its tip. */
export function treeRow({ twisty, ico, label, raw = false, state = null, stateTip = null, badges = [], meta = null, tags = [], end = null, pick, context = null, cls = '', attrs = {} }) {
  // (a name shorter than the least a cut one keeps: whole, no place left after it)
  const lbl = h('span', { class: `lbl${String(label).length <= 5 ? ' short' : ''}`, ...(raw ? { 'data-no-i18n': '' } : {}) }, label);
  const row = h('div', { class: `row${cls ? ` ${cls}` : ''}`, ...attrs }, twisty, typeof ico === 'string' ? icon(ico) : ico, lbl,
    rowState(state, stateTip), rowBadges(badges, { pick, context }), rowMeta(meta), rowTags(tags, { pick }), end);
  row.addEventListener('pointerenter', () => { if (lbl.scrollWidth > lbl.clientWidth) lbl.title = lbl.textContent; else lbl.removeAttribute('title'); });
  return row;
}
