// The state diagram editor's bottom panel (#405: out of mountFsmEditor in fsm-editor.js): the tables (the state and
// output tables, the encodings), and the simulation (the inputs, a clock step,
// run, reset, the state and outputs, the trace; its inputs' controls and its trace sim-panel.js's, shared with the ASM
// chart's, #2880).
import { downloadText, h } from './ui.js';
import { encodedTable, stateTable, stepFsm, toCsv } from '/core/fsm.js';
import { transitionTableView } from './fsm-table.js';
import { simInputControls, simTraceTable } from './sim-panel.js';
import { onNotation } from './notation.js';
import { inputValues, traceRows } from '/core/collab-try.js';
import { bitsText } from '/core/fsm-value.js';
import { intervalWhileSeen } from './when-hidden.js';

/** { renderPanel, resetSim, stopRun, togglePanel, tryState, setTryState } of mountFsmEditor (M(), destroyed(), diags(), panel(), sim(): its current values;
 *  commit(key) a change of the model, locked() whether it may not be changed: the transition table edited in place, #4974). */
export function mountFsmBottom(ctx) {
  const {
    opts, M, bottom, btn, destroyed, diags, fit, flash, panel, panelBody, panelTitle, panelTools, render, sim,
    stateById, updateToolbar, setPanel, setSim, closeInline = () => {}, renderSide = () => {}, commit = () => {}, locked = () => true,
    sides = null, dock = null, closeBtn = null
  } = ctx;

  // ---------------------------------------------------------------------------- bottom panel
  // (Try it opened: a text being typed in place applied first, then the diagram locked; closed: unlocked, #3793)
  function togglePanel(which) {
    if ((panel() === which ? null : which) === 'sim') closeInline(true);
    const was = panel();
    setPanel(panel() === which ? null : which);
    // (Try it started: below the diagram, the side panel collapsed, the view as it was; ended: the panel as it was, #8138)
    const trying = panel() === 'sim' || (was === 'sim' && !panel());   // (the Tables opened from it: fitted, as ever)
    if (panel() === 'sim' && was !== 'sim') { dock?.bottom(); sides?.start(); }
    if (panel() !== 'sim' && was === 'sim') sides?.end();
    if (closeBtn) closeBtn.title = panel() === 'sim' ? 'Stop trying it out' : 'Close the panel';
    if (panel() !== 'sim' && sim()) stopRun();
    if (panel() === 'sim' && !sim()) resetSim();
    if (panel() !== 'sim') { setSim(null); }
    bottom.hidden = !panel();
    if (!trying) requestAnimationFrame(() => { if (!destroyed()) fit(); });   // the drawing area changed size (Try it's: the view kept, #8138)
    renderPanel();
    render();
    updateToolbar();
    renderSide();
  }
  function renderPanel() {
    bottom.classList.toggle('try-it', panel() === 'sim');   // (green, as the schematic's Try it, #3798)
    panelBody.classList.toggle('try-it-body', panel() === 'sim');   // (its body a lighter green, #3924)
    if (panel() !== 'sim') { panelBody.textContent = ''; panelTools.textContent = ''; }
    if (!panel()) return;
    if (panel() === 'tables') return renderTables();
    return renderSim();
  }
  function csvButton(name, rows) {
    return btn('Export CSV', 'Download this table as a CSV file (opens in a spreadsheet)', () => downloadText(name, toCsv(rows), 'text/csv'), 'asm-small');
  }
  // (the signals' and the states' names never translated: up is not 'crescente', #4964)
  const NAME = { 'data-no-i18n': '' }, NAME_MONO = { class: 'mono', 'data-no-i18n': '' };
  function renderTables() {
    panelTitle.textContent = 'Tables';
    const wrap = h('div', { class: 'fsm-tables' });
    const showCode = M().encoding !== 'enum';
    // transition table, edited in place (web/js/fsm-table.js, #4974), first (#5024: the one to edit)
    const tv = transitionTableView({ M, editable: () => !locked(), commit, flash, redraw: () => renderPanel(), btn });
    wrap.append(h('div', { class: 'fsm-tcap' }, h('b', {}, 'Transition table'), csvButton(`${M().name}_transitions.csv`, tv.csv)), tv.table, tv.add);
    // state table (classic form)
    const st = stateTable(M());
    if (st) {
      const head = h('tr', {}, h('th', { rowspan: 2 }, 'Present state'), showCode ? h('th', { rowspan: 2 }, 'Code') : null,
        h('th', { colspan: st.combos.length }, `Next state, for the inputs ${st.inputs || '—'}`),
        M().type === 'mealy' ? h('th', { colspan: st.combos.length }, `Outputs ${st.outputs}`) : h('th', { rowspan: 2 }, `Outputs ${st.outputs}`));
      const head2 = h('tr', {}, ...st.combos.map((c) => h('th', { class: 'mono' }, c)), ...(M().type === 'mealy' ? st.combos.map((c) => h('th', { class: 'mono' }, c)) : []));
      const t2 = h('table', { class: 'fsm-table fsm-stable' }, head, head2,
        ...st.rows.map((r) => h('tr', {}, h('td', NAME, r.state), showCode ? h('td', { class: 'mono' }, r.code) : null, ...r.next.map((n) => h('td', NAME, n)),
          ...(M().type === 'mealy' ? r.outputs.map((o) => h('td', { class: 'mono' }, o)) : [h('td', { class: 'mono' }, r.moore)]))));
      const csv = [['Present state', 'Code', ...st.combos.map((c) => `next (${st.inputs}=${c})`), ...(M().type === 'mealy' ? st.combos.map((c) => `outputs (${st.inputs}=${c})`) : ['outputs'])],
        ...st.rows.map((r) => [r.state, r.code, ...r.next, ...(M().type === 'mealy' ? r.outputs : [r.moore])])];
      wrap.append(h('div', { class: 'fsm-tcap' }, h('b', {}, 'State table'), csvButton(`${M().name}_states.csv`, csv)), t2);
    }
    // encoded table
    const et = encodedTable(M());
    if (et.error) wrap.append(h('div', { class: 'fsm-tcap' }, h('b', {}, 'Encoded transition table')), h('p', { class: 'asm-muted' }, et.error));
    else {
      const cols = [...et.stateBits, ...et.inputBits, ...et.nextBits, ...et.outputBits];
      const t3 = h('table', { class: 'fsm-table fsm-etable' },
        h('tr', {}, h('th', { colspan: et.stateBits.length }, 'Present state'), et.inputBits.length ? h('th', { colspan: et.inputBits.length }, 'Inputs') : null,
          h('th', { colspan: et.nextBits.length }, 'Next state'), et.outputBits.length ? h('th', { colspan: et.outputBits.length }, 'Outputs') : null, h('th', { rowspan: 2 }, '')),
        h('tr', {}, ...cols.map((c) => h('th', NAME_MONO, c))),
        ...et.rows.map((r) => h('tr', { class: r.unused ? 'unused' : '' }, ...[...r.q, ...r.in, ...r.d, ...r.out].map((b, i) => h('td', { class: `mono${i === et.stateBits.length + et.inputBits.length ? ' sepl' : ''}` }, b)),
          r.unused ? h('td', { class: 'fsm-note' }, 'unused code') : h('td', { class: 'fsm-note', 'data-no-i18n': '' }, `${r.state} → ${r.next}`))));
      const csv = [cols, ...et.rows.map((r) => [...r.q, ...r.in, ...r.d, ...r.out])];
      wrap.append(h('div', { class: 'fsm-tcap' }, h('b', {}, 'Encoded transition table'), csvButton(`${M().name}_encoded.csv`, csv),
        btn('Create Boolean Algebra', 'Create Boolean Algebra sources (.bool.json) of the next-state bits and of the outputs, to simplify them with Karnaugh maps', () => opts.onTruthTables?.(), 'asm-small fsm-mktt')),
      h('p', { class: 'asm-muted' }, `${et.stateBits.join(' ')}: present state (flip-flop outputs), ${et.nextBits.join(' ')}: next state (D flip-flop inputs). Unused codes: X (don't care).`), t3);
    }
    panelBody.append(wrap);
  }
  // (the notation changed: the tables drawn again; the editor closed, no more)
  const offNotation = onNotation(() => { if (destroyed()) offNotation(); else if (panel() === 'tables') renderPanel(); });

  // ---------------------------------------------------------------------------- simulation
  function resetSim() {
    stopRun();
    const inputs = Object.fromEntries(M().inputs.map((i) => [i.name, sim()?.inputs?.[i.name] ?? 0]));
    setSim({ state: M().initial, inputs, trace: [], cycle: 0, timer: null });
  }
  function stopRun() { if (sim()?.timer) { sim().timer.stop(); sim().timer = null; } }
  function clockStep() {
    if (!sim() || !stateById(sim().state)) resetSim();
    const r = stepFsm(M(), sim().state, sim().inputs);
    // (an output with a don't care: its bits, X, #4891)
    const outs = Object.fromEntries(Object.entries(r.outputs).map(([k, v]) => [k, r.xs[k] ? bitsText(v, r.xs[k], M().outputs.find((o) => o.name === k).width) : v]));
    sim().trace.push({ cycle: sim().cycle, state: stateById(sim().state)?.name, inputs: { ...sim().inputs }, outputs: outs, next: stateById(r.next)?.name });
    if (sim().trace.length > 200) sim().trace.shift();
    sim().state = r.next; sim().cycle++;
    render(); renderPanel();
  }
  // the simulation's controls (⟲ Reset, Clock ↑, Run / Stop, the inputs) are made once and kept: drawn
  // again at every clock edge of Run, a click on ■ Stop or on an input whose press and release fell on
  // each side of an edge went to an element no longer there, and was lost (#240)
  const runBtn = btn('▶ Run', 'Apply a clock edge every second', () => {
    // (held while the diagram is not seen, as the Board Emulator, #5276)
    if (sim().timer) stopRun(); else sim().timer = intervalWhileSeen(bottom, 1000, () => { if (destroyed() || panel() !== 'sim') return stopRun(); clockStep(); });
    renderPanel();
  }, 'asm-small');
  const simTools = [btn('⟲ Reset', 'Back to the initial state', () => { resetSim(); render(); renderPanel(); }, 'asm-small fsm-sim-reset'),
    btn('Clock ↑', 'Apply one rising clock edge: the machine takes the transition shown in color', () => clockStep(), 'asm-small asm-primary fsm-sim-step'), runBtn];
  const simState = h('b', { class: 'fsm-sim-state', 'data-no-i18n': '' });   // (a state's name, #4964)
  const simNext = h('span', { class: 'asm-muted' });
  const simOuts = h('div', { class: 'fsm-sim-outputs', 'data-no-i18n': '' });
  const simTrace = h('div', { class: 'fsm-sim-trace' });
  const simInputs = simInputControls({ inputs: () => M().inputs, values: () => sim().inputs, changed: () => { render(); renderPanel(); } });
  let simView = null;   // the panel's body while simulating: its rows, kept
  function renderSim() {
    panelTitle.textContent = 'Try it';   // (an interactive try-out, as the schematic's Try it, #3287)
    if (!sim()) resetSim();
    for (const i of M().inputs) if (!(i.name in sim().inputs)) sim().inputs[i.name] = 0;
    const errs = diags().filter((d) => d.severity === 'error');
    if (errs.length) {
      panelTools.textContent = '';
      panelBody.replaceChildren(h('p', { class: 'asm-muted c-err' }, 'Correct the errors of the diagram to simulate it.'));
      return;
    }
    const r = stepFsm(M(), sim().state, sim().inputs);
    const runLabel = sim().timer ? '■ Stop' : '▶ Run';
    if (runBtn.dataset.label !== runLabel) { runBtn.dataset.label = runLabel; runBtn.textContent = runLabel; }
    if (panelTools.firstChild !== simTools[0] || panelTools.childNodes.length !== simTools.length) panelTools.replaceChildren(...simTools);
    const ins = simInputs();
    const insRow = ins.parentNode?.classList.contains('fsm-sim-row') ? ins.parentNode : null;
    if (!simView || !insRow || insRow.parentNode !== simView) {
      simView = h('div', { class: 'fsm-sim' },
        h('div', { class: 'fsm-sim-row' }, h('span', { class: 'asm-label' }, 'State'), simState, simNext),
        h('div', { class: 'fsm-sim-row' }, h('span', { class: 'asm-label' }, 'Inputs'), ins),
        h('div', { class: 'fsm-sim-row' }, h('span', { class: 'asm-label' }, 'Outputs'), simOuts),
        simTrace);
    }
    if (panelBody.firstChild !== simView || panelBody.childNodes.length !== 1) panelBody.replaceChildren(simView);
    const cur = stateById(sim().state);
    simState.textContent = cur?.name ?? '?';
    simNext.textContent = r.transition ? `next clock edge → ${stateById(r.next)?.name}` : `no transition is true: stays in ${cur?.name ?? '?'}`;
    simOuts.replaceChildren(...M().outputs.map((o) => h('span', { class: `fsm-led${r.outputs[o.name] ? ' on' : ''}`, 'data-output': o.name },
      `${o.name} = ${bitsText(r.outputs[o.name], r.xs[o.name], o.width)}`)));   // (a don't care: X, #4891)
    simTrace.replaceChildren(...simTraceTable(sim().trace));
  }

  // ---------------------------------------------------------------------------- shared live (#4244)
  // (web/js/collab-try.js: the owner's Try it as its state, its follower's put as the owner's)
  const bits = (v, w) => (w === 1 ? String(v) : Number(v).toString(2).padStart(w, '0'));
  function tryState() {
    if (panel() !== 'sim' || !sim()) return null;
    const s = sim();
    let outputs = {};
    try { const r = stepFsm(M(), s.state, s.inputs); outputs = Object.fromEntries(M().outputs.map((o) => [o.name, bitsText(r.outputs[o.name], r.xs[o.name], o.width)])); } catch { /* errors: none shown */ }
    const sum = { state: stateById(s.state)?.name ?? null, steps: s.cycle, outputs, inputs: Object.fromEntries(M().inputs.map((i) => [i.name, bits(s.inputs[i.name] ?? 0, i.width)])) };
    return { kind: 'fsm', sum, snap: { state: s.state, inputs: { ...s.inputs }, cycle: s.cycle, trace: traceRows(s.trace) } };
  }
  function setTryState(o) {
    if (!o) { if (panel() === 'sim') togglePanel('sim'); return; }
    if (panel() !== 'sim') togglePanel('sim');
    stopRun();
    const s = sim(), sn = o.snap || {};
    if (typeof sn.state === 'string' && stateById(sn.state)) s.state = sn.state;
    Object.assign(s.inputs, inputValues(sn.inputs, M().inputs.map((i) => i.name)));
    s.cycle = Number.isSafeInteger(sn.cycle) && sn.cycle >= 0 ? sn.cycle : 0;
    s.trace = traceRows(sn.trace);
    render(); renderPanel();
  }

  return { renderPanel, resetSim, stopRun, togglePanel, tryState, setTryState };
}
