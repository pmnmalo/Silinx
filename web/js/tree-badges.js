// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A tree row's badges and its meta (#7660): the Design pane's (web/js/design.js treeItem) and the Simulate, Emulate and
// Implement trees' (web/js/processes.js renderProcessTree, web/js/task-hierarchy.js hierarchyTree) drawn by the same
// function, so that a row looks the same in each: its view's badge ([Circuit], [VHDL-2008]: .badge, .base for the base
// one), then its meta in brackets ((xc3s250e-4-cp132), (Arduino Uno)), styled by .tree's rules (web/css/theme.css).
import { h } from './dom.js';

/** The badges `badges` ([{ text, title, base?, warn?, open(), context(e)? }]) of a row, in their span (null: none).
 *  `pick()`: the row selected first; `context(e, b)`: a badge's right-click (its own `b.context(e)` by default). */
export function rowBadges(badges = [], { pick = () => {}, context = null } = {}) {
  if (!badges.length) return null;
  return h('span', { class: 'badges' }, badges.map((b) => {
    const el = h('button', { type: 'button', class: `badge${b.base ? ' base' : ''}${b.warn ? ' warn' : ''}`, tabindex: '-1', title: b.title }, b.text);
    el.addEventListener('click', (e) => { e.stopPropagation(); pick(); b.open?.(); });
    el.addEventListener('dblclick', (e) => e.stopPropagation());
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); if (context) context(e, b); else { pick(); b.context?.(e); } });
    return el;
  }));
}

/** A row's meta ("(xc3s250e-4-cp132)"), or null. */
export const rowMeta = (meta) => (meta ? h('span', { class: 'meta' }, meta) : null);
