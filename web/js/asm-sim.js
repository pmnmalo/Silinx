// The ASM chart editor's Try it panel (#2880, named as the schematic's, #3295), built as the state diagram's (fsm-bottom.js; its inputs' controls and
// its trace sim-panel.js's): the inputs and the reset, a clock edge (Clock ↑), Run and Stop at a chosen rate, a step
// back, Reset; on the chart the present state, the decisions tested and the exits followed this cycle, the conditional
// outputs reached and the next state (asm-render.js draws them from view()); the Moore and Mealy outputs, the registers
// and their next values, the last cycles. The semantics are core/asm-sim.js's, the generated HDL's. A chart that cannot
// be simulated is not: its errors go to the console (onErrors), the panel stays closed.
import { h } from './dom.js';
import { tryPanel } from './try-panel.js';
import { asmResetActive, asmSimEval, asmSimReset, asmSimStep, prepareAsmSim } from '/core/asm-sim.js';
import { simInputControls, simTraceTable } from './sim-panel.js';
import { inputValues, traceRows } from '/core/collab-try.js';
import { intervalWhileSeen } from './when-hidden.js';
import { bitsText } from '/core/fsm-value.js';

const RATES = [1, 2, 5, 10];   // clock edges per second of Run

/** A value as the panel shows it: a bit 0 / 1, a vector in binary; X its don't-care bits (x, #4895). */
const text = (v, w, x = 0n) => (x ? bitsText(v, x, w) : w === 1 ? String(v) : v.toString(2).padStart(w, '0'));

/**
 * { panel (its element), isOpen(), toggle(), show(open), refresh(), view(), stop() } of an ASM chart editor:
 * M() its chart, btn its buttons' maker, render() draws the chart again, layout() after the panel changed the canvas's
 * size, onErrors(diags) the errors of a chart that cannot be simulated, simBtn the toolbar's Simulate button.
 */
export function mountAsmSim({ M, btn, render, layout, destroyed, onErrors, simBtn, sides = () => null, dock = () => null }) {
  let open = false;
  let prep = null;         // core/asm-sim.js prepareAsmSim's sim of the chart
  let sim = null;          // { st, inputs: {}, trace: [], past: [], cycle, timer, rate }
  let cur = null;          // asmSimEval of the present cycle

  // ------------------------------------------------------------------------ the panel
  const runBtn = btn('▶ Run', 'Apply clock edges at the chosen rate', () => { if (sim.timer) stop(); else run(); update(); }, 'asm-small asm-sim-run');
  const rateSel = h('select', { class: 'asm-select asm-sim-rate', title: 'Clock edges per second of Run',
    onchange: () => { sim.rate = Number(rateSel.value); if (sim.timer) { stop(); run(); } } },
  ...RATES.map((r) => h('option', { value: String(r) }, `${r} Hz`)));
  const backBtn = btn('↶ Back', 'Undo the last clock edge', () => back(), 'asm-small asm-sim-back');
  const tools = [
    btn('⟲ Reset', 'Back to the initial state', () => { reset(); update(); }, 'asm-small asm-sim-reset'),
    btn('Clock ↑', 'Apply one rising clock edge: the machine follows the path shown in color', () => step(), 'asm-small asm-primary asm-sim-step'),
    runBtn, rateSel, backBtn];
  const state = h('b', { class: 'fsm-sim-state', 'data-no-i18n': '' });   // (a state's name, never translated, #4964)
  const next = h('span', { class: 'asm-muted asm-sim-next' });
  const outs = h('div', { class: 'fsm-sim-outputs' });
  const regs = h('div', { class: 'fsm-sim-outputs asm-sim-regs' });
  const regsRow = h('div', { class: 'fsm-sim-row' }, h('span', { class: 'asm-label' }, 'Registers'), regs);
  const trace = h('div', { class: 'fsm-sim-trace' });
  const inputs = simInputControls({
    inputs: () => [...M().inputs, { name: M().reset.name, width: 1, title: `The reset (active-${M().reset.active}, ${M().reset.sync ? 'synchronous' : 'asynchronous'}): click to toggle it` }],
    values: () => sim.inputs, changed: () => update(),
  });
  const insRow = h('div', { class: 'fsm-sim-row' }, h('span', { class: 'asm-label' }, 'Inputs'));
  // (Try it's panel: web/js/try-panel.js, #8138)
  const { panel, tools: toolsEl, body } = tryPanel({ btn, tools, close: () => show(false), cls: 'fsm-panel asm-simpanel', body: [h('div', { class: 'fsm-sim' },
    h('div', { class: 'fsm-sim-row' }, h('span', { class: 'asm-label' }, 'State'), state, next),
    insRow,
    h('div', { class: 'fsm-sim-row' }, h('span', { class: 'asm-label' }, 'Outputs'), outs),
    regsRow, trace)] });
  toolsEl.classList.add('fsm-panel-tools'); body.classList.add('fsm-panel-body');
  // (no fold: the panel is resized by its edge, dock-panel.js, #3800)

  // ------------------------------------------------------------------------ the simulation
  const off = () => (M().reset.active === 'high' ? 0 : 1);
  function reset() {
    stop();
    const ins = Object.fromEntries(M().inputs.map((i) => [i.name, sim?.inputs?.[i.name] ?? 0]));
    sim = { st: asmSimReset(prep), inputs: { ...ins, [M().reset.name]: off() }, trace: [], past: [], cycle: 0, timer: null, rate: sim?.rate ?? 1 };
  }
  function step() {
    if (!sim) return;
    const r = asmSimStep(prep, sim.st, sim.inputs);
    const name = (id) => M().nodes.find((n) => n.id === id)?.name ?? '?';
    sim.past.push({ st: sim.st, traceLength: sim.trace.length, cycle: sim.cycle });
    if (sim.past.length > 200) sim.past.shift();
    sim.trace.push({ cycle: sim.cycle, state: name(r.cycle.state), next: name(r.st.state),
      inputs: Object.fromEntries(M().inputs.map((i) => [i.name, sim.inputs[i.name]])),
      outputs: Object.fromEntries(M().outputs.map((o) => [o.name, text(r.cycle.outputs[o.name], o.width, r.cycle.dontCares[o.name])])) });
    if (sim.trace.length > 200) sim.trace.shift();
    sim.st = r.st; sim.cycle++;
    update();
  }
  function back() {
    const p = sim?.past.pop();
    if (!p) return;
    stop();
    sim.st = p.st; sim.cycle = p.cycle; sim.trace.length = Math.min(sim.trace.length, p.traceLength);
    update();
  }
  // (held while the chart is not seen, as the Board Emulator, #5276)
  function run() { sim.timer = intervalWhileSeen(panel, 1000 / (sim.rate || 1), () => { if (destroyed() || !open) return stop(); step(); }); }
  function stop() { if (sim?.timer) { sim.timer.stop(); sim.timer = null; } }

  /** Prepares the chart; false (its errors reported, the panel closed) when it cannot be simulated. */
  function prepare() {
    const r = prepareAsmSim(M());
    if (r.errors) { prep = null; onErrors(r.errors); return false; }
    prep = r.sim;
    return true;
  }
  function show(v) {
    if (v && !open) {
      if (!prepare()) return;
      open = true;
      reset();
      // (below the chart, the side panel collapsed, the view as it was; closed: the panel as it was, #8138)
      dock()?.bottom(); sides()?.start();
    } else if (!v && open) {
      stop();
      open = false; sim = null; cur = null; prep = null;
      sides()?.end();
    }
    panel.hidden = !open;
    simBtn.classList.toggle('active', open);
    requestAnimationFrame(() => { if (!destroyed()) layout(); });
    update();
  }
  /** The chart changed: simulated again (its present state kept while it is there), or closed if it has errors. */
  function refresh() {
    if (!open) return;
    if (!prepare()) { show(false); return; }
    if (!M().nodes.some((n) => n.id === sim.st.state && n.type === 'state')) reset();
    for (const i of M().inputs) if (!(i.name in sim.inputs)) sim.inputs[i.name] = 0;
    // (a register added or renamed: its reset value)
    const r0 = asmSimReset(prep);
    sim.st = { ...sim.st, regs: { ...r0.regs, ...Object.fromEntries(Object.entries(sim.st.regs).filter(([k]) => k in r0.regs)) },
      meta: { ...r0.meta, ...sim.st.meta }, sync: { ...r0.sync, ...sim.st.sync } };
    update();
  }

  // ------------------------------------------------------------------------ drawing
  function update() {
    cur = open && prep ? asmSimEval(prep, sim.st, sim.inputs) : null;
    render();
    if (!cur) return;
    const m = M();
    const name = (id) => m.nodes.find((n) => n.id === id)?.name ?? '?';
    const runLabel = sim.timer ? '■ Stop' : '▶ Run';
    if (runBtn.textContent !== runLabel) runBtn.textContent = runLabel;
    rateSel.value = String(sim.rate);
    backBtn.disabled = !sim.past.length;
    const ins = inputs();
    if (ins.parentNode !== insRow) insRow.append(ins);
    state.textContent = name(cur.state);
    const resetOn = asmResetActive(prep, sim.inputs);
    next.textContent = cur.reset ? `held in the reset state by ${m.reset.name}`
      : resetOn ? `next clock edge → ${name(prep.initial)} (reset by ${m.reset.name})`
        : `next clock edge → ${name(cur.next)}`;
    // the outputs, each with what drives it this cycle (its tip)
    const by = cur.by;
    const why = (o) => {
      if (o.registered) return 'Registered output: its present value';
      const n = m.nodes.find((x) => x.id === by[o.name]);
      if (!n) return 'Its default value';
      return n.type === 'state' ? `Moore output (state ${n.name})` : n.type === 'always' || cur.blocks.some((b) => b.outputs.includes(n.id)) ? 'Assigned by an every-cycle block' : 'Mealy output (a conditional output box)';
    };
    outs.replaceChildren(...m.outputs.map((o) => h('span', { class: `fsm-led${cur.outputs[o.name] && !cur.dontCares[o.name] ? ' on' : ''}`, 'data-output': o.name, title: why(o) },
      `${o.name} = ${text(cur.outputs[o.name], o.width, cur.dontCares[o.name])}`)));
    const rs = prep.regs;
    regsRow.hidden = !rs.length;
    regs.replaceChildren(...rs.map((r) => {
      const now = sim.st.regs[r.name], then = resetOn ? asmSimReset(prep).regs[r.name] : cur.assigned[r.name];
      return h('span', { class: `fsm-led asm-sim-reg${now !== then ? ' changes' : ''}`, 'data-register': r.name, title: 'Its value now → its value after the next clock edge' },
        `${r.name} = ${text(now, r.width)}${now !== then ? ` → ${text(then, r.width)}` : ''}`);
    }));
    trace.replaceChildren(...simTraceTable(sim.trace));
  }

  /** What the chart shows of the simulation (asm-render.js): the present state, the path, the outputs lit, the next state; null when closed. */
  function view() {
    if (!cur) return null;
    const blocks = cur.blocks;
    return {
      state: cur.state, next: asmResetActive(prep, sim.inputs) ? prep.initial : cur.next,
      nodes: new Set([...cur.path.nodes, ...blocks.flatMap((b) => [b.id, ...b.nodes])]),
      edges: new Set([...cur.path.edges, ...blocks.flatMap((b) => b.edges)]),
      lit: new Set([...cur.path.outputs, ...blocks.flatMap((b) => b.outputs)]),
    };
  }

  // ------------------------------------------------------------------------ shared live (#4244)
  // (web/js/collab-try.js: the owner's Try it as its state, its follower's put as the owner's; the past for ↶ Back the
  // follower's own, from then)
  function tryState() {
    if (!open || !sim || !cur) return null;
    const m = M(), name = (id) => m.nodes.find((n) => n.id === id)?.name ?? null;
    const sum = { state: name(cur.state), steps: sim.cycle,
      inputs: Object.fromEntries([...m.inputs, { name: m.reset.name, width: 1 }].map((i) => [i.name, text(BigInt(sim.inputs[i.name] ?? 0), i.width)])),
      outputs: Object.fromEntries([...m.outputs.map((o) => [o.name, text(cur.outputs[o.name], o.width, cur.dontCares[o.name])]), ...prep.regs.map((r) => [r.name, text(sim.st.regs[r.name], r.width)])]) };
    return { kind: 'asm', sum, snap: { st: sim.st, inputs: { ...sim.inputs }, cycle: sim.cycle, rate: sim.rate, trace: traceRows(sim.trace) } };
  }
  function setTryState(o) {
    if (!o) { show(false); return; }
    if (!open) show(true);
    if (!open) return;
    stop();
    const sn = o.snap || {}, st = sn.st && typeof sn.st === 'object' ? sn.st : {}, r0 = asmSimReset(prep);
    const bigs = (v, base) => Object.fromEntries(Object.entries(base).map(([k, x]) => [k, typeof v?.[k] === 'bigint' ? v[k] : x]));
    const state = M().nodes.some((n) => n.id === st.state && n.type === 'state') ? st.state : r0.state;
    sim.st = { state, regs: bigs(st.regs, r0.regs), meta: bigs(st.meta, r0.meta), sync: bigs(st.sync, r0.sync) };
    Object.assign(sim.inputs, inputValues(sn.inputs, [...M().inputs.map((i) => i.name), M().reset.name]));
    sim.cycle = Number.isSafeInteger(sn.cycle) && sn.cycle >= 0 ? sn.cycle : 0;
    if (RATES.includes(sn.rate)) sim.rate = sn.rate;
    sim.trace = traceRows(sn.trace);
    sim.past = [];
    update();
  }

  return { panel, isOpen: () => open, toggle: () => show(!open), show, refresh, view, stop, step, tryState, setTryState };
}
