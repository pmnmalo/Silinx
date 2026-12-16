// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A simulation's Coverage report as a document (#8661, the verification roadmap's phase 1, #8659: core/coverage.js's): its
// toolbar (Refresh), the instances of the hierarchy, each with its statements, branches, toggles, states, transitions and
// cover points covered (the test bench's row muted: out of the totals), the design's totals, and what the instance chosen
// left uncovered (a line or a branch a link to its source); its status line the totals. As every viewer
// (docs/UI-GUIDELINES.md): no title (its tab's), its messages the console's (web/js/coverage-ui.js).
import { h } from './ui.js';
import { statusLine } from './status-line.js';
import { coverageData } from '/core/coverage.js';

const KINDS = [['statements', 'Statements'], ['branches', 'Branches'], ['toggles', 'Toggles'], ['states', 'States'], ['transitions', 'Transitions'], ['points', 'Cover points']];
const UNCOVERED = [['lines', 'Lines never run'], ['branches', 'Branches never taken'], ['toggles', 'Toggles never seen'], ['states', 'States never reached'],
  ['transitions', 'Transitions never taken'], ['points', 'Cover points never reached']];

// a part covered: its text and its class (full, part, none; empty: nothing to cover)
const pct = ({ hit, total }) => Math.floor((hit * 100) / total);
const cell = (p) => (p.total ? h('td', { class: `num cov-${p.hit === p.total ? 'full' : p.hit ? 'part' : 'none'}`, 'data-no-i18n': '' }, `${p.hit}/${p.total} (${pct(p)}%)`)
  : h('td', { class: 'num cov-empty' }, '–'));
// a uncovered line's or branch's place: { file, line } of "file:line[ kind]"
const placeOf = (s) => { const m = /^(.*):(\d+)(?: \S+)?$/.exec(s); return m ? { file: m[1], line: Number(m[2]) } : null; };

/** Mounts the report in `el`: report() the report now (core/coverage.js coverageReport); onOpenSource({ file, line }) a
 *  link followed. Returns { refresh, destroy, view }. */
export function mountCoverage(el, { report, onOpenSource }) {
  const root = h('div', { class: 'asm-editor cov-report' });
  const line = statusLine();
  const table = h('table', { class: 'ex-table cov-units' });
  const detail = h('div', { class: 'cov-detail' });
  let chosen = null, data = null;
  const refreshBtn = h('button', { type: 'button', class: 'asm-btn asm-wide', 'data-cmd': 'coverage-refresh', title: 'Make the report again from the simulation as it is now', onclick: () => refresh() }, 'Refresh');
  root.append(h('div', { class: 'asm-toolbar' }, h('div', { class: 'asm-group' }, refreshBtn), h('div', { class: 'asm-spacer' })),
    h('div', { class: 'ex-main' }, h('div', { class: 'ex-page' }, table, detail)), line.el);
  el.append(root);

  function refresh() {
    data = coverageData(report());
    const units = data.units;
    if (!units.some(u => u.path === chosen)) chosen = (units.find(u => !u.bench) ?? units[0])?.path ?? null;
    const depth = (p) => p.split('.').length - 1;
    table.replaceChildren(
      h('tr', {}, h('th', {}, 'Instance'), ...KINDS.map(([, label]) => h('th', {}, label))),
      ...units.map(u => h('tr', { class: `cov-unit${u.bench ? ' cov-bench' : ''}${u.path === chosen ? ' current' : ''}`, 'data-unit': u.path,
        title: u.bench ? 'The test bench: not counted in the totals' : null, onclick: () => { chosen = u.path; refresh(); } },
      h('td', { 'data-no-i18n': '', style: `padding-left: ${0.4 + depth(u.path)}em` }, `${u.path.split('.').pop()} (${u.module})`),
      ...KINDS.map(([k]) => cell(u[k])))),
      h('tr', { class: 'cov-totals' }, h('td', {}, 'Design under test'), ...KINDS.map(([k]) => cell(data.totals[k]))));
    const u = units.find(x => x.path === chosen);
    detail.replaceChildren(...(u ? [h('h3', { 'data-no-i18n': '' }, u.path), ...UNCOVERED.filter(([k]) => u.uncovered[k].length).map(([k, label]) => h('div', { class: 'cov-list', 'data-kind': k },
      h('h4', {}, label), h('ul', {}, ...u.uncovered[k].map(s => {
        const at = (k === 'lines' || k === 'branches') && placeOf(s);
        return h('li', { 'data-no-i18n': '' }, at ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); onOpenSource?.(at); } }, s) : s);
      })))),
    ...(UNCOVERED.some(([k]) => u.uncovered[k].length) ? [] : [h('p', { class: 'cov-all' }, 'Everything covered')])] : []));
    line.set(KINDS.filter(([k]) => data.totals[k].total).map(([k, label]) => `${label} ${pct(data.totals[k])}%`));
    root.dataset.ready = '1';
  }
  refresh();
  return { refresh, destroy: () => {}, view: { data: () => data } };
}
