// The Petri net editor's bottom panel (#405: out of mountPetriEditor in petri-editor.js): the simulation (the token
// game, clock steps, run, the inputs, the outputs and the marking, the log) and the
// analysis (#188: boundedness, deadlocks, liveness, reversibility, the invariants, the reachability graph).
import { analyzePetri } from '/core/petri-analysis.js';
import { analysisText } from '/core/petri-analysis-text.js';
import { clockStep, enabledTransitions, fire, initialMarking, isDeadlock, outputsOf } from '/core/petri.js';
import { h } from './ui.js';
import { inputValues } from '/core/collab-try.js';
import { intervalWhileSeen } from './when-hidden.js';
import { simInputControls } from './sim-panel.js';

/** { analysis, envOf, fireOne, renderPanel, resetSim, togglePanel, tryState, setTryState } of mountPetriEditor (M(), destroyed(), panel(), sim(): its current values). */
export function mountPetriSim(ctx) {
  const {
    M, bottom, btn, destroyed, panel, panelBody, panelTitle, panelTools, render, sim, status, tabBtns, transOf, setSim,
    setPanel, sides, dock, closeBtn
  } = ctx;

  // ---------------------------------------------------------------- simulation panel
  const envOf = () => Object.fromEntries(M().inputs.map(i => [i.name, BigInt(sim()?.inputs[i.name] ?? 0)]));
  function resetSim(rerender = true) {
    sim()?.timer?.stop();
    setSim({ marking: initialMarking(M()), fired: [], inputs: sim()?.inputs || {}, log: [], timer: null });
    if (rerender) render();
  }
  function togglePanel(which) {
    const was = panel();
    setPanel(panel() === which ? null : which);
    // (Try it started: below the net, the side panel collapsed, the view as it was; ended: the panel as it was, #8138)
    if (panel() === 'sim' && was !== 'sim') { dock?.bottom(); sides?.start(); }
    if (panel() !== 'sim' && was === 'sim') sides?.end();
    if (closeBtn) closeBtn.title = panel() === 'sim' ? 'Stop trying it out' : 'Close the panel';
    bottom.hidden = !panel();
    bottom.classList.toggle('try-it', panel() === 'sim');   // (green, as the schematic's Try it, #3798)
    panelBody.classList.toggle('try-it-body', panel() === 'sim');   // (its body a lighter green, #3924)
    for (const [k, b] of Object.entries(tabBtns)) b.classList.toggle('active', k === panel());
    if (panel() === 'sim' && !sim()) resetSim(false);
    if (panel() !== 'sim' && sim()) { sim().timer?.stop(); setSim(null); }
    render();
  }
  const say = (msg) => { sim().log.unshift(msg); sim().log.length = Math.min(sim().log.length, 50); sim().steps = (sim().steps || 0) + 1; };
  function fireOne(tid) {
    const ok = enabledTransitions(M(), sim().marking, envOf()).includes(tid);
    if (!ok) { status(`${transOf(tid)?.name}: not enabled${enabledTransitions(M(), sim().marking, null).includes(tid) ? ' (its guard is false)' : ''}`); return; }
    sim().marking = fire(M(), sim().marking, tid); sim().fired = [tid];
    say(`fire ${transOf(tid).name}`);
    status('');
    render();
  }
  function step() {
    const r = clockStep(M(), sim().marking, envOf());
    sim().marking = r.marking; sim().fired = r.fired;
    say(r.fired.length ? `clock: ${r.fired.map(id => transOf(id).name).join(', ')}` : 'clock: nothing fires');
    render();
  }
  function randomFire() {
    const en = enabledTransitions(M(), sim().marking, envOf());
    if (!en.length) { status(isDeadlock(M(), sim().marking) ? 'Deadlock: no transition can fire' : 'No transition is enabled with these inputs'); return; }
    fireOne(en[Math.floor(Math.random() * en.length)]);
  }
  // the simulation's controls (its buttons, the inputs) are made once and kept: drawn again at every
  // clock step of Run, a click on ■ Stop or on an input whose press and release fell on each side of
  // a step went to an element no longer there, and was lost
  const runBtn = btn('▶▶ Run', 'Clock steps every half second', () => {
    // (held while the net is not seen, as the Board Emulator, #5276)
    if (sim().timer) { sim().timer.stop(); sim().timer = null; } else sim().timer = intervalWhileSeen(bottom, 500, () => { if (!destroyed() && sim()) step(); });
    render();
  });
  const simTools = [btn('⏭ Clock step', 'A clock edge: every enabled transition whose guard is true fires (priority order), as the hardware does', () => step()),
    btn('🎲 Random', 'Fire one enabled transition at random (the token game)', () => randomFire()), runBtn,
    btn('⟲ Reset', 'Back to the initial marking', () => { sim().inputs = sim().inputs || {}; resetSim(); })];
  const simLive = h('div', { class: 'pn-sim-live' });
  // (its inputs' controls, every Try it panel's: sim-panel.js, #8214; made once and kept, #240)
  const simCtl = simInputControls({ inputs: () => M().inputs, values: () => sim().inputs, changed: () => render() });
  let simIns = null;   // { el: the controls, row }
  function simInputs() {
    if (!M().inputs.length) { if (simIns?.el !== null) simIns = { el: null, row: h('div', { class: 'pn-sim-row' }, h('b', {}, 'No inputs')) }; return simIns.row; }
    const el = simCtl();
    if (simIns?.el !== el) simIns = { el, row: h('div', { class: 'pn-sim-row' }, h('b', {}, 'Inputs: '), h('span', { class: 'pn-sim-ins' }, el)) };
    return simIns.row;
  }
  function renderPanel() {
    if (!panel()) return;
    if (panel() !== 'sim') { panelTools.replaceChildren(); panelBody.replaceChildren(); }
    if (panel() === 'analysis') { renderAnalysis(); return; }
    panelTitle.textContent = 'Try it';   // (as the schematic's, #3295)
    const runLabel = sim().timer ? '■ Stop' : '▶▶ Run';
    if (runBtn.dataset.label !== runLabel) { runBtn.dataset.label = runLabel; runBtn.textContent = runLabel; }
    if (panelTools.firstChild !== simTools[0]) panelTools.replaceChildren(...simTools);
    const insRow = simInputs();
    if (panelBody.firstChild !== insRow || panelBody.lastChild !== simLive) panelBody.replaceChildren(insRow, simLive);
    const outs = outputsOf(M(), sim().marking, sim().fired);
    const dead = isDeadlock(M(), sim().marking);
    simLive.replaceChildren(...[
      // (no outputs, no inputs: a row of its own, 'none' being the masculine nenhum, #8280)
      Object.keys(outs).length ? h('div', { class: 'pn-sim-row' }, h('b', {}, 'Outputs: '), h('span', { class: 'mono pn-outs-now' }, Object.entries(outs).map(([k, v]) => `${k}=${v.toString(2)}`).join('  '))) : h('div', { class: 'pn-sim-row' }, h('b', {}, 'No outputs')),
      h('div', { class: 'pn-sim-row' }, h('b', {}, 'Marking: '), h('span', { class: 'mono pn-marking' }, M().places.map(p => `${p.name}=${sim().marking[p.id] || 0}`).join('  '))),
      dead ? h('div', { class: 'pn-sim-row pn-dead' }, 'Deadlock: no transition can fire, whatever the inputs') : null,
      h('ol', { class: 'pn-log' }, ...sim().log.map(l => h('li', {}, l)))].filter(Boolean));
  }

  // ---------------------------------------------------------------- shared live (#4244)
  // (web/js/collab-try.js: the owner's Try it as its state, its follower's put as the owner's)
  function tryState() {
    if (panel() !== 'sim' || !sim()) return null;
    const s = sim(), outs = outputsOf(M(), s.marking, s.fired);
    const sum = { state: M().places.map(p => `${p.name}=${s.marking[p.id] || 0}`).join(' '), steps: s.steps || 0,
      inputs: Object.fromEntries(M().inputs.map(i => [i.name, String(s.inputs[i.name] ?? 0)])), outputs: Object.fromEntries(Object.entries(outs).map(([k, v]) => [k, v.toString(2)])) };
    return { kind: 'pn', sum, snap: { marking: { ...s.marking }, fired: [...s.fired], inputs: { ...s.inputs }, log: [...s.log], steps: s.steps || 0 } };
  }
  function setTryState(o) {
    if (!o) { if (panel() === 'sim') togglePanel('sim'); return; }
    if (panel() !== 'sim') togglePanel('sim');
    const s = sim(), sn = o.snap || {}, m = sn.marking && typeof sn.marking === 'object' ? sn.marking : {};
    if (s.timer) { s.timer.stop(); s.timer = null; }
    s.marking = Object.fromEntries(M().places.map(p => [p.id, Number.isSafeInteger(m[p.id]) && m[p.id] >= 0 ? m[p.id] : 0]));
    s.fired = Array.isArray(sn.fired) ? sn.fired.filter(id => transOf(id)) : [];
    s.inputs = { ...s.inputs, ...inputValues(sn.inputs, M().inputs.map(i => i.name)) };
    s.log = Array.isArray(sn.log) ? sn.log.filter(l => typeof l === 'string').slice(0, 50).map(l => l.slice(0, 256)) : [];
    s.steps = Number.isSafeInteger(sn.steps) && sn.steps >= 0 ? sn.steps : 0;
    render();
  }

  // ---------------------------------------------------------------- analysis (#188)
  let anCache = null;
  function analysis() {
    const key = JSON.stringify([M().places, M().transitions, M().arcs]);
    if (anCache?.key !== key) anCache = { key, res: analyzePetri(M()) };
    return anCache.res;
  }
  function renderAnalysis() {
    panelTitle.textContent = 'Analysis';
    const t = analysisText(M(), analysis());   // (its words: core/petri-analysis-text.js, the MCP's related_view analysis too)
    const yes = (ok, txt) => (ok == null ? txt : h('span', { class: ok ? 'pn-ok' : 'pn-bad' }, txt));
    const row = (k, v) => h('tr', {}, h('th', {}, k), h('td', {}, v));
    const showAt = mk => { if (panel() !== 'sim') togglePanel('sim'); sim().marking = { ...mk }; sim().fired = []; sim().log = []; say('analysis: a deadlock'); render(); };
    const lines = (cls, list) => h('ul', { class: cls }, ...(list == null ? [h('li', {}, 'too many to compute')] : list.length ? list.map(l => h('li', {}, l)) : [h('li', {}, 'none')]));
    panelBody.append(
      h('div', { class: 'asm-label' }, t.summary),
      h('table', { class: 'pn-an-props' }, ...t.props.map(p => row(p.name, yes(p.ok, p.text)))),
      h('div', { class: 'pn-an-title' }, 'Places'),
      h('table', { class: 'pn-an-table pn-an-places' }, h('tr', {}, h('th', {}, 'Place'), h('th', {}, 'Most tokens'), h('th', {}, 'Capacity'), h('th', {}, 'Bits needed')),
        ...t.places.map(p => h('tr', {}, h('td', { 'data-no-i18n': '' }, p.name), h('td', {}, p.most), h('td', {}, p.capacity), h('td', {}, p.bits)))),
      h('div', { class: 'pn-an-title' }, 'Transitions'),
      h('table', { class: 'pn-an-table pn-an-trans' }, h('tr', {}, h('th', {}, 'Transition'), h('th', {}, '')),
        ...t.transitions.map(x => h('tr', {}, h('td', {}, x.name), h('td', {}, yes(x.ok, x.text))))),
      ...(t.deadlocks.length ? [h('div', { class: 'pn-an-title' }, 'Deadlocks'),
        h('ul', { class: 'pn-an-dead' }, ...t.deadlocks.map(d => h('li', {}, h('span', { class: 'mono' }, d.text), ` after ${d.after} `,
          btn('Show', 'Simulate from this marking', () => showAt(d.marking), 'asm-small'))))] : []),
      h('div', { class: 'pn-an-title' }, 'P-invariants (weighted token sums that never change)'),
      lines('pn-an-pinv mono', t.pInvariants),
      h('div', { class: 'pn-an-title' }, 'T-invariants (firing counts that bring a marking back)'),
      lines('pn-an-tinv mono', t.tInvariants),
      h('details', { class: 'pn-an-graph' }, h('summary', {}, t.graph.title),
        h('ol', { start: '0', class: 'mono' }, ...t.graph.lines.map(l => h('li', {}, l)))));
  }

  return { analysis, envOf, fireOne, renderPanel, resetSim, togglePanel, tryState, setTryState };
}
