// Silinx - the logic analyzer in the interface (#3176, as ChipScope / Vivado's ILA): the processes under Configure
// Target Device (the Silinx toolchain's, which inserts the capture at Implement: core/flow-ide.js):
//   - Logic Analyzer Settings: the capture's dialog, the signals of the design to watch (their paths below the top), the
//     clock, the depth, the samples before the trigger and the trigger, checked as the MCP tool capture_settings checks
//     them (core/ila-insert.js planInsertion, captureCost: each probe's width, the block RAMs against the device's), each
//     problem beside its field; saved in silinx.json `capture`;
//   - Analyze Design Using the Logic Analyzer: the capture on the board (api.capture: the server's adepttool,
//     server/ila-board.js, or the browser's WebUSB, core/ila-link.js adeptLink), its lines in the console, then its
//     window opened;
//   - View the Last Capture: build/capture.json in the waveform viewer, each probe a signal (core/ila-capture.js
//     replayBench, simulated), the cursor on the trigger's sample.
// Of a device alone on the bench (no `id`), or of the bench's FPGA `id` (#11281): its own settings, on the bench's device beside
// its constraints, its own design, its own board and its own capture (build/nodes/<id>/capture.json).
import { api, followJob } from './api.js';
import { h, dialog } from './ui.js';
import { compile, elaborate } from '/core/compile.js';
import { Simulator } from '/core/simulator.js';
import { S, closeDoc, findDoc, openDoc, projectBoard, withPrimitives } from './app.js';
import { loadPrimitives } from '/core/unisim-lazy.js';
import { log as consoleLog, uiLog as consoleUiLog } from './console.js';
import { inView, saveProjectJson } from './design.js';
import { field, select } from './wizards.js';
import { boardClockOf, boardClockText, captureClockText } from '/core/ila-insert.js';
import { clocksOf } from '/core/schematic.js';
import { designState } from './state-design.js';
import { inBuildOf, nodeSources } from '/core/device-sources.js';
import { nodeBoard, nodeDevice } from '/core/bench-fpga-project.js';
import { nodeNamedBy, recordFields } from './bench-constraints-ui.js';
import { topSources } from './top-sources.js';
import { deviceGone, withDevice } from './device-follow.js';

// the logic analyzer's lines: the board's, Implementation's (#4729), whatever process ran last
const uiLog = (text, cls = '', opts = {}) => consoleUiLog(text, cls, { ...opts, src: 'impl' });   // (in the interface's language, #6274)

const DEPTHS = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384];
const OPS = [['=', '='], ['!=', '≠'], ['rise', 'rises'], ['fall', 'falls'], ['change', 'changes']];
// the captures this page left armed on their boards, their trigger not come (#11360): { its project and its device's part on the bench, which
// a new name keeps: what it is of }
const armedOnes = new Map();
const PERIOD = 20000;   // (ps: a sample a period in the capture's view)

// whose logic analyzer it is: the project itself, its device alone, or its bench's FPGA `id` ({ node, name, top, device, board,
// capture, … } as a project's); null: no such device
function deviceOf(id) {
  const pj = S.project;
  if (id == null || !pj) return pj;
  const n = nodeNamedBy(id);
  return n && { node: id, name: pj.name, top: n.module, device: nodeDevice(n), board: n.board, shownBoard: nodeBoard(n), capture: n.capture, serial: n.usb?.serial ?? null };
}
// its messages, its device's name first on a bench of several
const sayAs = id => (text, error = false) => uiLog(`${error ? 'ERROR: ' : ''}${id == null ? '' : `${id}: `}${text}`);
const fileOf = id => (id == null ? 'build/capture.json' : `build/nodes/${id}/capture.json`);

// the design as Implement elaborates it (the implementation view's HDL), or null
function implDesign(pj) {
  if (!pj?.top) return null;
  try {
    const all = designState.sources.filter(s => inView(s.role, false) && (s.lang === 'vhdl' || s.lang === 'verilog'));
    const srcs = pj.node == null ? nodeSources(pj, all) : topSources(all, pj.top, pj.node).filter(s => inBuildOf(s.path, pj.node));
    const d = elaborate(compile(withPrimitives(srcs)), pj.top);
    return d.top ? d : null;
  } catch { return null; }
}

// the signals a probe can be (vectors, integers, states, bits) and the clocks (one bit), by their path below the top
function signalsOf(design) {
  const top = design.top.path, rel = s => s.path.slice(top.length + 1);
  const ok = s => ['logic', 'bool', 'enum', 'int', 'bit'].includes(s.t.kind);
  const all = design.signals.filter(s => s.path.startsWith(`${top}.`) && ok(s)).map(s => ({ path: rel(s), width: s.t.w || 1, bit: s.t.w === 1 && s.t.kind !== 'int' }));
  return { probes: all, clocks: all.filter(s => s.bit).map(s => s.path) };
}

// the design's clocks: the signals its processes are clocked on, by their path below the top
function clockPaths(design) {
  const top = design.top.path, out = new Set();
  for (const p of design.procs || []) { try { for (const sg of clocksOf(p).clocks) if (sg.path?.startsWith(`${top}.`)) out.add(sg.path.slice(top.length + 1)); } catch { /* not clocked */ } }
  return out;
}

/** Logic Analyzer Settings: the capture's dialog; saves silinx.json's capture (or clears it). */
export async function captureSettings(id = null) {
  const say = sayAs(id);
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  const pj = deviceOf(id), design = implDesign(pj);
  if (!design) { say('Logic Analyzer Settings: the design has no top module that elaborates: correct it first (Check Syntax).', true); return; }
  const { planInsertion, captureCost } = await import('/core/ila-insert.js');
  const { resourcesOf } = await import('/packages/silinx-fpga/src/parts.js');
  const part = S.devices?.parts.find(p => p.part === pj.device?.part);
  const { familyProfile } = await import('/core/family-profile.js');
  const family = part?.family || 'spartan3e';
  const ram = familyProfile(family).blockRam;   // (the family's block RAM: RAMB16s, or the Spartan-6's halves, #2310)
  const total = part ? (resourcesOf(part, pj.device.package).find(r => r.id === ram?.resource)?.count ?? null) : null;
  const old = pj.capture || {};
  const { probes, clocks } = signalsOf(design);
  const list = h('select', { class: 'capture-probes', multiple: true, size: 12 },
    ...probes.map(p => h('option', { value: p.path, selected: (old.probes || []).includes(p.path) }, `${p.path}${p.width > 1 ? ` [${p.width}]` : ''}`)));
  // (the board's oscillator too, #3481: a design with no clock, a combinational one, samples on it; its default then)
  const bc = boardClockOf(id == null ? projectBoard(pj) : pj.shownBoard);
  const BOARD = '@board';
  const edges = clockPaths(design);
  const clocked = clocks.filter(c => edges.has(c) || /clk|clock/i.test(c));
  const clock = select([...(bc ? [[BOARD, boardClockText(bc)]] : []), ...clocks.map(c => [c, c])],
    old.boardClock && bc ? BOARD : old.clock || clocked[0] || (bc ? BOARD : clocks[0]));
  const depth = select(DEPTHS.map(d => [String(d), String(d)]), String(old.depth || 1024));
  clock.classList.add('capture-clock'); depth.classList.add('capture-depth');
  const pre = h('input', { type: 'number', min: 0, value: String(old.pre ?? 0), class: 'capture-pre' });
  const combine = select([['and', 'All (and)'], ['or', 'Any (or)']], old.trigger?.combine || 'and');
  const rows = h('div', { class: 'capture-conds' });
  const chosen = () => [...list.selectedOptions].map(o => o.value);
  const addRow = (c = {}) => {
    const probe = select(chosen().map(p => [p, p]), c.probe), op = select(OPS, c.op || '='), value = h('input', { type: 'text', value: c.value ?? '', class: 'capture-value', placeholder: '0' });
    const row = h('div', { class: 'capture-cond' }, probe, op, value, h('button', { class: 'btn', type: 'button', title: 'Remove the condition', onclick: () => { row.remove(); check(); } }, '✕'));
    for (const x of [probe, op, value]) x.addEventListener('input', check);
    rows.append(row);
  };
  (old.trigger?.conditions || []).forEach(addRow);
  const problems = h('div', { class: 'capture-problems status-bad' }), cost = h('div', { class: 'capture-cost' });
  const settings = () => ({ probes: chosen(), ...(clock.value === BOARD ? { boardClock: bc } : { clock: clock.value }), depth: +depth.value, pre: +pre.value || 0,
    trigger: { combine: combine.value, conditions: [...rows.children].map(r => { const [p, o, v] = r.querySelectorAll('select, input'); return { probe: p.value, op: o.value, ...(['=', '!='].includes(o.value) ? { value: v.value.trim() } : {}) }; }) } });
  let ok = false;
  function check() {
    const s = settings();
    const ins = planInsertion(design, s, { family });
    const c = ins.errors.length ? null : captureCost(ins.plan, total);
    const errs = [...ins.errors, ...(c?.errors || [])];
    problems.replaceChildren(...errs.map(e => h('div', {}, e)));
    cost.textContent = errs.length ? '' : c.blocks ? `${ins.plan.width} bits × ${s.depth} samples: ${c.blocks} block RAM(s)${total != null ? ` of the device's ${ram?.halves ? total / 2 : total}` : ''}`
      : `${ins.plan.width} bits × ${s.depth} samples: no block RAM (distributed RAM)`;
    ok = !errs.length;
    if (save.el) save.el.disabled = !ok;
  }
  list.addEventListener('change', () => { for (const r of rows.children) { const sel = r.querySelector('select'), v = sel.value; sel.replaceChildren(...chosen().map(p => h('option', { value: p, selected: p === v, 'data-no-i18n': '' }, p))); } check(); });
  for (const x of [clock, depth, pre, combine]) x.addEventListener('input', check);
  const save = { label: 'Save', primary: true, value: 'save' };
  const r = await dialog({
    title: id == null ? 'Logic Analyzer Settings' : `Logic Analyzer Settings (${id})`, width: 620, className: 'capture-dialog', buttons: [save, { label: 'Clear', value: 'clear' }, { label: 'Cancel', value: null }],
    onOpen: check,
    body: h('div', { class: 'form-grid' },
      ...field('Signals to watch:', list), ...field('Clock:', clock), ...field('Samples:', depth), ...field('Before the trigger:', pre),
      ...field('Trigger:', h('div', {}, combine, rows, h('button', { class: 'btn', type: 'button', onclick: () => { addRow(); check(); } }, 'Add a condition'))),
      h('div', { style: { gridColumn: '1 / 3' } }, cost, problems),
      h('div', { style: { gridColumn: '1 / 3', color: 'var(--grey-3)' } }, 'Implement inserts the capture core (the Silinx toolchain: the Spartan-3E, the Spartan-6, the 7-series); program the board, then Analyze Design Using the Logic Analyzer.')),
  });
  // (null: cleared, on its bench's part too, core/device-settings.js)
  const save_ = async capture => { if (id != null) return recordFields(id, { capture }, 'Logic Analyzer Settings'); pj.capture = capture; await saveProjectJson(); return true; };
  if (r === 'clear') { if (await save_(null)) say('Logic analyzer: no capture (Implement adds none).'); return; }
  if (r !== 'save' || !ok) return;
  const set = settings();
  if (await save_(set)) say(`Logic analyzer: ${set.probes.join(', ')}; ${set.depth} samples on ${captureClockText(set)}. Implement the design and program the board to capture them.`);
}

/** Analyze Design Using the Logic Analyzer: the capture on the board, then its window. `chosen`: the click has already opened the browser's
 *  list of boards. A device renamed meanwhile is captured by its new name (web/js/device-follow.js). */
export const runCaptureOnBoard = ({ id = null, ...o } = {}) => (id == null ? captureOn({ id }, o) : withDevice(id, h => captureOn(h, o)));

// the board of the device `id` to be asked for again (#11362: which is its own is not known), in a browser that reads it itself: chosen
// in the browser's list, which only a click opens (#4593); whether it goes on
async function boardAgain(pj, id, chosen) {
  if (id == null || chosen || !api.usbPick) return true;
  if (!(await api.boardSerials(pj.name)).ask?.includes(id)) return true;
  return dialog({ title: 'Analyze Design Using the Logic Analyzer', body: h('p', {}, `${id}: which board is its own is not known any more: choose it in the browser's list.`),
    buttons: [{ label: 'Choose the Board…', primary: true, value: () => { api.usbPick({ op: 'capture', ask: true }); return true; } }, { label: 'Cancel', value: null }] });
}

async function captureOn(dev, { timeoutS = 10, chosen = false }) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  const id = dev.id, say = sayAs(id);
  const pj = deviceOf(id);
  if (!pj?.capture) { say(`Analyze Design Using the Logic Analyzer: the ${id == null ? 'project' : 'device'} has no capture: Logic Analyzer Settings first.`, true); return null; }
  // (the core's spec as Implement inserts it: the browser edition's capture reads the board with it; the server makes
  // its own from the project, server/ila-board.js)
  const design = implDesign(pj);
  if (!design) { say('Analyze Design Using the Logic Analyzer: the design has no top module that elaborates: correct it first (Check Syntax).', true); return null; }
  const { planInsertion } = await import('/core/ila-insert.js');
  const family = S.devices?.parts.find(p => p.part === pj.device?.part)?.family || 'spartan3e';
  const ins = planInsertion(design, pj.capture, { family });
  if (ins.errors.length) { say(`Analyze Design Using the Logic Analyzer: the capture no longer fits the design: ${ins.errors.join(' ')}`, true); return null; }
  // (its trigger had not come: waited for again, or a new one armed, the user's choice, #11360; other settings: a new one)
  const part = id == null ? null : (await import('./api-local-boards.js')).partsOf(designState.viewTexts ?? {})[id] ?? id;
  const key = JSON.stringify([pj.name, part]), what = JSON.stringify([pj.top, pj.capture]);
  let arm = true;
  if (armedOnes.get(key) === what) {
    const r = await dialog({ title: 'Analyze Design Using the Logic Analyzer', body: h('p', {}, 'The last capture is still armed on the board: wait for its trigger again, or arm a new capture?'),
      buttons: [{ label: 'Wait Again', primary: true, value: 'wait' }, { label: 'Arm a New Capture', value: 'arm' }, { label: 'Cancel', value: null }] });
    if (!r) return null;
    arm = r === 'arm';
  }
  if (!await boardAgain(pj, id, chosen)) return null;
  // (renamed or taken off while it was asked: read again by its name of now, never another's that took this one)
  if (dev.id !== id) {
    if (dev.id !== null) return captureOn(dev, { timeoutS });
    consoleUiLog(deviceGone(`Analyze Design Using the Logic Analyzer (${id})`, id), 'err', { src: 'impl' });
    return null;
  }
  armedOnes.delete(key);
  say(arm ? 'Logic analyzer: arming the capture on the board…' : 'Logic analyzer: waiting again for the capture armed on the board…');
  try {
    const { job } = await api.capture(pj.name, { arm, timeoutS, spec: ins.spec, probes: ins.probes.map(({ path, name, width }) => ({ path, name, width })), top: pj.top, clock: captureClockText(pj.capture), ...(id == null ? {} : { node: id, board: pj.board, serial: pj.serial }) });
    // (the job's lines in the console, its error among them)
    const j = await followJob(job, line => consoleLog(line, '', { src: 'impl' }));   // (the job's own lines: as they are)
    if ((await import('/core/ila-link.js')).staysArmed(j.error)) {
      armedOnes.set(key, what);
      say('Logic analyzer: run Analyze Design Using the Logic Analyzer again to wait for its trigger again, or to arm a new capture.');
    }
    if (j.status !== 'ok' || !j.result?.capture) return null;
    await openCaptureView(j.result.capture, dev.id ?? id);
    return j.result.capture;
  } catch (e) { uiLog(`ERROR: ${e.message}`); return null; }
}

/** View the Last Capture (or the capture given): its probes' waves, one sample a period, the cursor on the trigger. */
export async function openCaptureView(capture = null, node = null) {
  const pj = S.project, say = sayAs(node);
  if (!capture) {
    try { capture = JSON.parse(await api.readFile(pj.name, fileOf(node))); } catch { say('View the Last Capture: no capture yet: Analyze Design Using the Logic Analyzer first.', true); return; }
  }
  const { replayBench } = await import('/core/ila-capture.js');
  const name = p => p.path.replace(/[.[\]]+/g, '_').replace(/_+$/, '');
  const spec = { name: 'capture', lang: 'verilog', depth: capture.depth, pre: capture.pre, probes: capture.probes.map(p => ({ name: name(p), width: p.width })) };
  const cap = { samples: Array.from({ length: capture.depth }, () => 0n), trigger: capture.trigger, probes: Object.fromEntries(capture.probes.map(p => [name(p), p.samples.map(v => BigInt(v))])) };
  const lib = compile([{ path: 'build/capture_replay.v', lang: 'verilog', text: replayBench(spec, cap, { lang: 'verilog', period: PERIOD }) }]);
  // (a replay that does not compile: said, not an empty window, #3340)
  if (lib.errors.length) { say(`View the Last Capture: the capture's replay does not compile: ${lib.errors[0].message}`, true); return; }
  const design = elaborate(lib, 'capture_replay');
  const sim = new Simulator(design);
  const named = n => ({ id: n == null ? 'capture' : `capture:${n}`, title: `Capture (${n == null ? '' : `${n}: `}${capture.top})` }), { id, title } = named(node);
  const prev = findDoc(id);
  if (prev) await closeDoc(prev);
  const { mountISim } = await import('./isim.js');
  openDoc({
    id, title, icon: 'wave', ...(node == null ? {} : { device: node, named }),   // (its device renamed: its window's name follows, web/js/device-follow.js)
    create(el) {
      const view = mountISim(el, { design, sim, title: capture.top, runAllCap: capture.depth * PERIOD });
      // (the whole capture run, then the cursor and a marker on the trigger's sample)
      const t = capture.trigger * PERIOD + PERIOD / 2;
      view.exec(`run ${capture.depth * PERIOD / 1000} ns`).then(() => view.setState({ cursor: t, markers: [t] }));
      return { view, destroy: () => view.destroy?.(), onActivate: () => setTimeout(() => view.refresh?.(), 0) };
    },
  });
  say(`Logic analyzer: ${capture.depth} samples of ${capture.probes.map(p => p.path).join(', ')}, the trigger at sample ${capture.trigger} (${capture.takenAt}).`);
}
