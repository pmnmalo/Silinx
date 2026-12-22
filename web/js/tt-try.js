// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Boolean Algebra editor's Try it (#9243, #7785): its panel below the table and its expressions (web/js/try-panel.js,
// every Try it's shape), the inputs' buttons (sim-panel.js's, every editor's), the outputs by the table's own model
// (core/table-try.js, the MCP's too), the row they come from, marked in the table. The table stays editable: the outputs
// follow each change, the inputs that keep their name their value; a table with errors ends it, said in the console.
//
//   const tryer = mountTtTry({ root, body, model: () => M, log(text, cls), mark() });   (`body`: what it tries out; mark(): the table's rows
//   drawn again); tryer.main: `body` and the panel below it, the editor's to append
//   tryer.toggle(); tryer.stop(); tryer.active(); tryer.row() (null: not trying); tryer.follow() (the table changed);
//   tryer.api: the editor's { tryIt(), trying(), tryState(), setTryState(o) } (the two last live sharing's: collab-try.js);
//   tryer.destroy();
import { h } from './ui.js';
import { mountTryDock, tryBtn, tryPanel, trySides } from './try-panel.js';
import { simInputControls } from './sim-panel.js';
import { prepareTableTry, tableTryStep } from '/core/table-try.js';
import { inputValues } from '/core/collab-try.js';

export function mountTtTry({ root, body, model, log, mark }) {
  let T = null;   // { key (the table it tries), sim, values, steps, now (its step) }: trying it
  const NAMES = { class: 'mono', 'data-no-i18n': '' };
  const insEl = h('span', {}), outsEl = h('span', { ...NAMES, class: 'mono tt-try-outs' }), rowEl = h('span', { ...NAMES, class: 'mono tt-try-n' }), dcEl = h('span', { ...NAMES, class: 'mono tt-try-dc' });
  const dcRow = h('div', { class: 'try-row', title: 'Outputs the table leaves free in this row (X): the value shown is the one their expression gives' }, h('b', {}, "Don't cares:"), dcEl);
  const tp = tryPanel({ close: () => stop(), cls: 'tt-try-panel',
    tools: [tryBtn('Reset', 'Every input back to 0', () => { if (T) { T.values = {}; stepped(); } }, 'asm-small tt-try-reset')],
    body: [h('div', { class: 'try-row' }, h('b', {}, 'Inputs:'), insEl), h('div', { class: 'try-row' }, h('b', {}, 'Outputs:'), outsEl),
      h('div', { class: 'try-row' }, h('b', {}, 'Row:'), rowEl), dcRow] });
  const main = h('div', { class: 'tt-main' }, body, tp.panel);
  const dock = mountTryDock({ main, panel: tp.panel, bar: tp.bar, kind: 'tt', size: 0.3 });
  const sides = trySides(() => [], { root });   // (no side panel of its own)
  const controls = simInputControls({ inputs: () => T.sim.m.inputs.map(name => ({ name, width: 1 })), values: () => T.values, changed: () => stepped() });

  function draw() {
    T.now = tableTryStep(T.sim, T.values);
    const el = controls();
    if (insEl.firstChild !== el) insEl.replaceChildren(el);
    outsEl.textContent = Object.entries(T.now.outputs).map(([n, v]) => `${n}=${v}`).join('  ');
    rowEl.textContent = String(T.now.row);
    dcEl.textContent = T.now.dontCares.join(', ');
    dcRow.hidden = !T.now.dontCares.length;
  }
  function stepped() { T.steps++; draw(); mark(); }
  // the table as it is now made ready, its outputs drawn; whether it can be tried (else why, in the console)
  function prepare() {
    const key = JSON.stringify(model());
    if (T.key === key) return true;
    const p = prepareTableTry(model());
    if (p.errors) { log(`Try it: ${model().name}: it cannot be tried: correct its errors first (${p.errors.join('; ')})`, 'error'); return false; }
    Object.assign(T, { key, sim: p.sim });
    draw();
    return true;
  }
  const button = () => root.querySelector('.tt-try');
  function start() {
    T = { key: null, sim: null, values: {}, steps: 0, now: null };
    if (!prepare()) { T = null; return false; }
    tp.panel.hidden = false;
    button().classList.add('active');
    sides.start();
    dock.bottom();
    mark();
    return true;
  }
  function stop() {
    if (!T) return;
    T = null;
    tp.panel.hidden = true;
    button().classList.remove('active');
    sides.end();
    mark();
  }
  function toggle() {
    if (T) { stop(); return; }
    if (start()) insEl.querySelector('button')?.focus({ preventScroll: true });
  }
  // (Esc ends it, as every Try it; in a field, the field's)
  root.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !T || e.defaultPrevented || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    e.preventDefault(); e.stopPropagation(); stop(); root.focus({ preventScroll: true });
  });

  const api = {
    tryIt: () => { if (!T) toggle(); return !!T; }, trying: () => !!T,
    tryState() {
      if (!T) return null;
      const text = o => Object.fromEntries(Object.entries(o).map(([n, v]) => [n, String(v)]));
      const inputs = Object.fromEntries(T.sim.m.inputs.map(n => [n, Number(T.values[n] ?? 0)]));
      return { kind: 'tt', sum: { state: `row ${T.now.row}`, steps: T.steps, inputs: text(inputs), outputs: text(T.now.outputs) }, snap: { inputs, steps: T.steps } };
    },
    setTryState(o) {
      if (!o) { stop(); return; }
      if (!T && !start()) return;
      const sn = o.snap || {}, given = inputValues(sn.inputs, T.sim.m.inputs);
      T.values = Object.fromEntries(Object.entries(given).map(([n, v]) => [n, v ? 1 : 0]));
      T.steps = Number.isSafeInteger(sn.steps) && sn.steps >= 0 ? sn.steps : 0;
      draw(); mark();
    },
  };
  return {
    main, toggle, stop, active: () => !!T, row: () => T?.now?.row ?? null,
    /** The table changed (before it is drawn again): its outputs follow; one that cannot be tried ends it. */
    follow() { if (T && !prepare()) stop(); },
    api,   // (the editor's own)
    destroy: () => dock.destroy(),
  };
}
