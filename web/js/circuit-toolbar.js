// The circuit editor's toolbar (#3897, docs/UI-GUIDELINES.md): the tools (select, wire), Rotate, Delete, Templates… (#7056),
// the zoom, Keep
// connections (#4059, as the schematic's: remembered, on by default), Show inside (#4060, remembered), Check,
// Try it (its Reset and Stop on the Try it bar, #4067), Components (a multi-device project's bench drawn as its components,
// #6590), the ☰ Properties toggle (no Print of its own: the main toolbar's prints it); the
// status line of its counts and, while simulating, its time; the ⋮ menu (#4064, #4080: Wires, Wire crossings).
import { h } from './ui.js';
import { foldPanel, mountTryDock, tryPanel, trySides } from './try-panel.js';
import { toolIcon, toolWide, zoomTools } from './editor-icons.js';
import { panelToggle, PROPS_KEY, CIRCUIT_PARTS_KEY } from './narrow.js';
import { statusLine } from './status-line.js';
import { simInputControls } from './sim-panel.js';
import { partDefOf, CLOCK_HZ } from '/core/circuit-parts.js';
import { clockText } from '/core/circuit-clocks.js';
import { portName } from '/core/circuit-io.js';

/** { tools, delBtn, rotBtn, mirBtns, checkBtn, simBtn, compBtn, zoomLbl, info, toolbar } of mountCircuitEditor. */
export function mountCircuitToolbar(ctx) {
  const { root, btn, sep, setTool, deleteSelection, rotateSelection, mirrorSelection, check, toggleSim, toggleComponents, zoomBtn, fit, keepBox, insideBox, more, templates } = ctx;
  const tools = {
    select: toolIcon('select', 'select', 'Select and move (a box dragged on the background selects several items, Shift + click adds or takes off one; wheel to zoom)', () => setTool('select'), 'circ-tool'),
    // (a multi-device project's bench's communication cable, #6328: circuit-cables-ui.js; hidden on another circuit)
    cable: toolWide('wire', 'Cable', 'Join two boards by a communication cable: click a board and choose its interface (a UART, an SPI, an I²C, a GPIO), then another board and one of that kind (Esc: none)', () => setTool('cable'), 'circ-tool circ-cable-tool'),
    wire: toolWide('wire', 'Wire', 'Draw a wire: click its start on a pin or a hole, then its end (the points between: where it goes through); it is made in the ⋮ menu\'s wire style, routed when Orthogonal (double click or Esc: end it there)', () => setTool('wire'), 'circ-tool'),
  };
  // (a typical setup inserted, #7056: a breadboard and its supply, switches and LEDs, an assembly of ICs)
  const tplBtn = toolWide('template', 'Templates…', 'Insert a typical setup: a breadboard and its supply, switches and LEDs, a display, a counter…', () => templates(), 'circ-edit circ-templates-btn');
  const rotBtn = toolIcon('rotate', 'rotate', 'Turn the selection a quarter clockwise (R; Shift+R anticlockwise)', () => rotateSelection(), 'circ-edit');
  // (mirrored, #8554: the Schematic editor's buttons; a board, a shield, a breadboard turn but are not mirrored)
  const mirBtns = [toolIcon('mirror', 'mirror', 'Mirror Horizontal (Ctrl+M)', () => mirrorSelection(), 'circ-edit'), toolIcon('mirrorv', 'mirrorv', 'Mirror Vertical', () => mirrorSelection(true), 'circ-edit')];
  const delBtn = toolIcon('delete', 'del', 'Delete the selection (Del)', () => deleteSelection(), 'asm-danger');
  const checkBtn = toolWide('check', 'Check', 'Check the circuit: short circuits, unpowered ICs, floating inputs, parts and wires that join nothing', () => check(), 'circ-check');
  const simBtn = toolWide('sim', 'Try it', 'Try it: click a switch to flip it, press a button to hold it; the LEDs and each pin\'s level show the circuit working', () => toggleSim(), 'circ-sim-btn try-btn');
  // (the view's flip, #6590: parts and wires, or the components; shown on a multi-device project's bench)
  const compBtn = toolWide('module', 'Components', 'The bench as its boards and instruments, joined by their cables (again: its parts and wires)', () => toggleComponents(), 'circ-comp-btn');
  const zoomLbl = h('span', { class: 'asm-zoom', title: 'Zoom level' }, '100%');
  const info = statusLine();
  const toolbar = h('div', { class: 'asm-toolbar circ-toolbar' },
    h('div', { class: 'asm-group' }, ...Object.values(tools)), sep(),
    h('div', { class: 'asm-group circ-comp-group' }, compBtn), sep(),
    h('div', { class: 'asm-group' }, rotBtn, ...mirBtns, delBtn), sep(),
    h('div', { class: 'asm-group' }, tplBtn), sep(),
    h('div', { class: 'asm-group' }, ...zoomTools((f) => zoomBtn(f), () => fit()), zoomLbl), sep(),
    h('div', { class: 'asm-group circ-keep-group' }, h('label', { class: 'circ-opt circ-keep', title: 'Moving or turning a part: its wires\' ends follow its pins and holes, or stay where they are (a breadboard always carries the parts on it)' },
      keepBox, h('span', {}, 'Keep connections')),
      // (Show inside, #4060: the ICs' gates or pins' names, the breadboards' strips)
      h('label', { class: 'circ-opt circ-inside', title: 'Show what is inside the parts: the gates of each IC and its pins\' names, the strips of holes joined in each breadboard' },
        insideBox, h('span', {}, 'Show inside'))), sep(),
    h('div', { class: 'asm-group' }, checkBtn), sep(),
    h('div', { class: 'asm-group' }, simBtn),
    h('div', { class: 'asm-spacer' }),
    // (a narrow screen: the parts and the properties over the canvas, shown by these, #4062)
    h('div', { class: 'asm-group' }, panelToggle(root, btn('☰ Parts', 'Show / hide the parts panel', null, 'circ-parts-btn'), { cls: 'parts-open', key: CIRCUIT_PARTS_KEY }),
      panelToggle(root, btn('☰ Properties', 'Show / hide the properties panel', null, 'circ-props-btn'), { key: PROPS_KEY })),
    more.el);
  return { tools, delBtn, rotBtn, mirBtns, tplBtn, checkBtn, simBtn, compBtn, zoomLbl, info, toolbar };
}

/** Try it's panel (#4067; moved from mountCircuitEditor as it was, #7521; web/js/try-panel.js's, below the canvas, #8138):
 *  its Reset (from time 0) and ngspice, its ✕ (Esc too); a bench run whole (#7785), its run's Run / Pause, Step, Power cycle
 *  and rate in Reset's place, its ⋮ When hidden at the bar's right (#8476: `sim.more()`), its debugger's steps after them and its panels (its FPGAs' boxes, its terminals, its debugger's) in its body (the System Emulator's, #8372
 *  phases 2–4: `sim.controls()`, `sim.panels()`); its body the inputs, changed there too (#8214: `input(id, level,
 *  lever)`, Try it's setInput, as a click on the part), and the outputs' levels; its time in the status line. { panel,
 *  bar, tools, body, host(canvas, { root, parts, side, fold }) (the canvas and the panel below it, the side panels
 *  collapsed while it runs: the Parts disabled, the Properties of use), show(sim, M, ngspice), destroy() }. */
export function circuitSimBar({ btn, reset, ngspice, stop, input }) {
  const ins = h('span', { class: 'mono circ-try-ins' }), outs = h('span', { class: 'mono circ-try-outs', 'data-no-i18n': '' });
  // (a circuit with no inputs or no outputs: the row says so, 'none' being the masculine nenhum, #8280)
  const insB = h('b', {}, 'Inputs:'), outsB = h('b', {}, 'Outputs:');
  // (its clock sources, #11163: their names and frequencies, no level)
  const clocks = h('span', { class: 'mono circ-try-clocks', 'data-no-i18n': '' }), clocksRow = h('div', { class: 'try-row' }, h('b', {}, 'Clocks:'), clocks);
  const runEl = h('span', { class: 'try-tools circ-run-tools' });   // (a bench's run's controls, #8372 phase 2)
  const dbgEl = h('div', { class: 'try-row circ-run-panels' });
  const moreEl = h('span', { class: 'try-more' });   // (a bench run's ⋮, When hidden, at the bar's right before ⇆ and ✕, #8476)   // (its panels: its FPGAs', its terminals, its debugger's, #8372 phases 3, 4)
  const label = (b, text) => { if (b.dataset.en !== text) { b.dataset.en = text; b.textContent = text; } };
  const p = tryPanel({ btn, close: () => stop(), cls: 'circ-simbar', closeCls: 'circ-stop', closeTitle: 'Stop trying it out and go back to editing the circuit (Esc)', tools: [
    btn('Reset', 'Start the simulation again from time 0', () => reset(), 'asm-small circ-reset'),
    // (ngspice, #5386: an analog circuit's run so far, on the local server; its lines in the console)
    btn('ngspice', 'Simulate the run so far again with ngspice, from time 0: one way (the digital outputs as Silinx simulated them); its voltmeters and oscilloscope channels in the console', () => ngspice(), 'asm-small circ-ngspice'), runEl],
  body: [clocksRow, h('div', { class: 'try-row' }, insB, ins), h('div', { class: 'try-row' }, outsB, outs), dbgEl] });
  p.bar.insertBefore(moreEl, p.bar.lastElementChild);
  let dock = null, sides = null, was = false;
  function host(canvas, { root, parts, side, fold }) {
    const main = h('div', { class: 'asm-main' }, canvas, p.panel);
    dock = mountTryDock({ main, panel: p.panel, bar: p.bar, btn, kind: 'circuit', size: 0.22 });
    sides = trySides(() => [foldPanel(parts.side, { root, cls: 'parts-folded', setFolded: parts.fold.setFolded }, false),
      foldPanel(side, { root, cls: 'props-folded', setFolded: fold.setFolded }, true)], { root });
    return main;
  }
  // (each input's and each output's level, by its part's label)
  const lv = (v) => (Array.isArray(v) ? v.map((x) => (x ? '1' : '0')).join('') : typeof v === 'string' ? v : v ? '1' : '0');
  const text = (o) => Object.entries(o ?? {}).map(([k, v]) => `${k}=${lv(v)}`).join('  ');
  function show(sim, M, spice) {
    if (!!sim !== was) { was = !!sim; if (sim) { dock?.bottom(); sides?.start(); } else sides?.end(); }
    p.panel.hidden = !sim;
    p.panel.querySelector('.circ-ngspice').hidden = !spice;
    const run = sim?.controls?.() ?? [];
    for (const b of run) if (b.matches('button')) b.classList.add('asm-small');   // (the bar's size)
    p.panel.querySelector('.circ-reset').hidden = run.length > 0;
    const same = (el, xs) => xs.length === el.childElementCount && xs.every((x, k) => el.children[k] === x);
    if (!same(runEl, run)) runEl.replaceChildren(...run);
    const more = sim?.more?.() ?? null;
    if (moreEl.firstChild !== more) moreEl.replaceChildren(...(more ? [more] : []));
    const dbg = sim?.panels?.() ?? [];
    if (!same(dbgEl, dbg)) dbgEl.replaceChildren(...dbg);
    if (!sim) return;
    now = { sim, M };
    const ck = M.parts.filter((x) => x.type === 'clock').map((x) => `${portName(x)} ${clockText(x.hz ?? CLOCK_HZ.default)}`).join('  ');
    clocksRow.hidden = !ck;
    if (clocks.textContent !== ck) clocks.textContent = ck;
    const el = controls();
    label(insB, el ? 'Inputs:' : 'No inputs');
    if (!el) ins.replaceChildren(); else if (ins.firstChild !== el) ins.replaceChildren(el);
    const o = text(sim.outputs?.());
    label(outsB, o ? 'Outputs:' : 'No outputs');
    outs.textContent = o;
  }
  // (each part's inputs, by its label, a lever's by its number: a switch's or a lever's button toggling it, a push
  // button's pressed while held, #8214; a clock source is none of them, #11163)
  let now = null;
  const level = (id, k) => { const v = now.sim.inputs?.()[id]; return Array.isArray(v) ? v[k] : v; };
  const inputs = () => Object.entries(now.sim.inputs?.() ?? {}).flatMap(([id, v]) => {
    const p = now.M.parts.find((x) => x.id === id), kinds = partDefOf(p)?.inputs ?? [], n = Array.isArray(v) ? v.length : 1;
    return Array.from({ length: n }, (_, k) => k).filter((k) => kinds[k]?.kind !== 'clock').map((k) => {
      const kind = kinds[k]?.kind ?? 'level', name = n > 1 ? `${p?.label ?? id}.${kinds[k]?.k ?? k + 1}` : p?.label ?? id;
      const it = { name, width: 1, text: () => (level(id, k) ? '1' : '0'), on: () => !!level(id, k) };
      if (kind === 'momentary') return { ...it, press: (down) => input(id, down, k) };
      return { ...it, toggle: () => input(id, !level(id, k), k) };
    });
  });
  const made = simInputControls({ inputs, values: () => ({}), changed: () => {} });
  const controls = () => (inputs().length ? made() : null);
  return { ...p, host, show, destroy: () => dock?.destroy() };
}

/** A read-only editor's toolbar (moved from mountCircuitEditor as it was, #7521): its editing tools, Keep connections, the
 *  Parts panel and Check hidden (Show inside kept: how it is drawn), its banner at the toolbar's right end. */
export function readOnlyTools({ root, tools, rotBtn, tplBtn, keepBox, parts, toolbar, banner }) {
  root.classList.add('asm-readonly');
  for (const g of [tools.select.parentElement, tools.select.parentElement.nextElementSibling, rotBtn.parentElement, rotBtn.parentElement.nextElementSibling, tplBtn.parentElement, tplBtn.parentElement.nextElementSibling]) g.hidden = true;
  keepBox.closest('label').hidden = true;   // (Show inside kept: how it is drawn)
  parts.side.hidden = true;
  toolbar.querySelector('.circ-parts-btn').style.display = 'none';
  for (const g of [toolbar.querySelector('.circ-check').parentElement]) g.hidden = true;
  if (banner) toolbar.append(banner);
}
