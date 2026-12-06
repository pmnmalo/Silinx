// The circuit editor's toolbar (#3897, docs/UI-GUIDELINES.md): the tools (select, wire), Rotate, Delete, Templates… (#7056),
// the zoom, Keep
// connections (#4059, as the schematic's: remembered, on by default), Show inside (#4060, remembered), Check,
// Try it (its Reset and Stop on the Try it bar, #4067), Components (a multi-device project's bench drawn as its components,
// #6590), the ☰ Properties toggle (no Print of its own: the main toolbar's prints it); the
// status line of its counts and, while simulating, its time; the ⋮ menu (#4064, #4080: Wires, Wire crossings).
import { h } from './ui.js';
import { toolIcon, toolWide, zoomTools } from './editor-icons.js';
import { panelToggle, PROPS_KEY, CIRCUIT_PARTS_KEY } from './narrow.js';
import { statusLine } from './status-line.js';

/** { tools, delBtn, rotBtn, checkBtn, simBtn, compBtn, zoomLbl, info, toolbar } of mountCircuitEditor. */
export function mountCircuitToolbar(ctx) {
  const { root, btn, sep, setTool, deleteSelection, rotateSelection, check, toggleSim, toggleComponents, zoomBtn, fit, keepBox, insideBox, more, templates } = ctx;
  const tools = {
    select: toolIcon('select', 'select', 'Select and move (a box dragged on the background selects several items, Shift + click adds or takes off one; wheel to zoom)', () => setTool('select'), 'circ-tool'),
    // (a multi-device project's bench's communication cable, #6328: circuit-cables-ui.js; hidden on another circuit)
    cable: toolWide('wire', 'Cable', 'Join two boards by a communication cable: click a board and choose its interface (a UART, an SPI, an I²C, a GPIO), then another board and one of that kind (Esc: none)', () => setTool('cable'), 'circ-tool circ-cable-tool'),
    wire: toolWide('wire', 'Wire', 'Draw a wire: click its start on a pin or a hole, then its end (the points between: where it goes through); it is made in the ⋮ menu\'s wire style, routed when Orthogonal (double click or Esc: end it there)', () => setTool('wire'), 'circ-tool'),
  };
  // (a typical setup inserted, #7056: a breadboard and its supply, switches and LEDs, an assembly of ICs)
  const tplBtn = toolWide('template', 'Templates…', 'Insert a typical setup: a breadboard and its supply, switches and LEDs, a display, a counter…', () => templates(), 'circ-edit circ-templates-btn');
  const rotBtn = toolIcon('rotate', 'rotate', 'Turn the selection a quarter clockwise (R)', () => rotateSelection(), 'circ-edit');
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
    h('div', { class: 'asm-group' }, rotBtn, delBtn), sep(),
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
  return { tools, delBtn, rotBtn, tplBtn, checkBtn, simBtn, compBtn, zoomLbl, info, toolbar };
}

/** The Try it bar (#4067, as the schematic's; moved from mountCircuitEditor as it was, #7521): above the canvas while
 *  trying it, its Reset (from time 0), ngspice and Stop (Esc); its time in the status line. */
export function circuitSimBar({ btn, reset, ngspice, stop }) {
  return h('div', { class: 'circ-simbar', hidden: true },
    h('span', { class: 'circ-sim-badge' }, 'Try it'),
    btn('Reset', 'Start the simulation again from time 0', () => reset(), 'circ-reset'),
    // (ngspice, #5386: an analog circuit's run so far, on the local server; its lines in the console)
    btn('ngspice', 'Simulate the run so far again with ngspice, from time 0: one way (the digital outputs as Silinx simulated them); its voltmeters and oscilloscope channels in the console', () => ngspice(), 'circ-ngspice'),
    h('span', { class: 'asm-spacer' }),
    btn('Stop', 'Stop trying it out and go back to editing the circuit (Esc)', () => stop(), 'circ-stop'));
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
