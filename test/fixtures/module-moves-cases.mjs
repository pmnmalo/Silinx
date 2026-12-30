// The moves and copies of a module between a project's places, Implement in…, Remove with local copies (#11672) Convert to Schematic (#11711) and a device's rename (#11712), tried stopped halfway (#11619: test/module-moves-noted.test.js,
// test/change-note.test.js's server): each its project (`make`), the command on a store (`run`) and what the console says of it.
import { moveModule, copyModule } from '../../core/module-moves.js';
import { makeLocalCopy, moveToLibrary } from '../../core/library-moves.js';
import { implementIn } from '../../core/implement-in-apply.js';
import { removeCopied } from '../../core/remove-copied.js';
import { convertModuleToSchematic, writeConversion } from '../../core/hdl-to-sch.js';
import { renameDevices } from '../../core/device-rename.js';
import { renamePath } from '../../core/file-rename.js';
import { changeNode, changeNoted, changeProcessor, changeSingle, storeHooks } from '../../core/device-change-apply.js';
import { setTarget } from '../../core/design-target.js';
import { changedBenchPart } from '../../core/device-change.js';
import { changedProcessorPart } from '../../core/device-change-mcu.js';
import { changeDeviceLanguage } from '../../core/device-language.js';
import { copiedDevices, copyDeviceFiles } from '../../core/device-copy.js';
import { deleteFromBench, deletionNote } from '../../core/device-remove-apply.js';
import { asOneChange } from '../../core/whole-change.js';
import { copyParts, pasteParts } from '../../core/circuit-edit.js';
import { textTag } from '../../core/text-tag.js';
import { compile, elaborate } from '../../core/compile.js';
import { renameNode } from '../../core/bench-node.js';
import { renamedDevicePart } from '../../core/device-folder.js';
import { useProjectParts } from '../../core/circuit-kicad.js';
import { normalizeCircuit } from '../../core/circuit.js';
import { addPart, addWire } from '../../core/circuit-edit.js';

const BENCH = 'bench.circ.json';
/** The bench of the project `name` changed by `fn(model)`. */
export async function onBench(P, name, fn) {
  const m = JSON.parse(await P.readFile(name, BENCH));
  fn(m);
  await P.writeFile(name, BENCH, JSON.stringify(m, null, 2));
}
/** A project of the example `template` with a second FPGA, `two`, in Verilog, and an Arduino, `uno`; no device with a top; without the files `gone`. */
export async function threeDevices(P, name, template, gone = []) {
  await P.createProject({ name, template });
  for (const f of gone) await P.deleteFile(name, f, { trash: true });
  await onBench(P, name, m => {
    for (const p of m.parts) delete p.module;
    m.parts.push({ id: 'F2', type: 'fpga-basys2', x: 0, y: 80, label: 'two', variant: '250', lang: 'verilog' }, { id: 'A1', type: 'arduino-uno', x: 60, y: 80, label: 'uno', lang: 'c' });
  });
}
const gates = async (P, name) => { await threeDevices(P, name, 'gates-fpga'); await P.updateProject(name, pj => ({ ...pj, simTop: 'tb_gates' })); };
const traffic = gone => (P, name) => threeDevices(P, name, 'traffic-fpga', gone);
const inLibrary = (template, mod, gone) => async (P, name) => { await threeDevices(P, name, template, gone); await moveToLibrary(P, name, mod, { submodules: false }); };
// (#11672: chips of the module `mod` on the bench, the first one's pins `wires` on the FPGA's: `chips` how many)
const chipOf = (mod, make, chips = 1, wires = [['a', 'JA1'], ['y', 'JA2']]) => async (P, name) => {
  await make(P, name);
  await useProjectParts(P, name);
  let m = normalizeCircuit(JSON.parse(await P.readFile(name, BENCH)));
  const board = m.parts.find(p => p.label === 'basys2').id, take = r => { if (r.error) throw new Error(r.error); m = r.model; };
  for (let k = 1; k <= chips; k++) take(addPart(m, { type: `module:${mod}`, at: [120 * k, 260], id: `CHIP${k}` }));
  for (const [from, to] of wires) take(addWire(m, { from: `CHIP1.${from}`, to: `${board}.${to}` }));
  await P.writeFile(name, BENCH, JSON.stringify(m, null, 2));
};
const invAt = file => async (P, name) => { await threeDevices(P, name, 'gates-fpga'); await P.writeFile(name, file, 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n'); };
const what = 'the implementation of the module inv in basys2', issue = 11672;
// (a used Library module removed, a local copy at each place first; where its files went in the trash left out)
const removed = (file, hdl, more = {}) => async (P, n) => {
  const { trashed, ...r } = await removeCopied(P, n, { used: [file], items: [{ file, hdl }], jobs: [[file.split('/').pop().replace(/\..*$/, ''), null, false, file]], ...more });   // eslint-disable-line no-unused-vars
  return r;
};
const usedTwice = async (P, n) => { await inLibrary('pong-fpga', 'debounce', [])(P, n); await onBench(P, n, m => m.parts.push({ id: 'U9', type: 'module:debounce', x: 0, y: 400 })); };
/** Convert to Schematic of the module `module`, on a store. */
export const convert = module => async (P, name) => {
  const tree = await P.fileTree(name), sources = (await P.readSources(name)).filter(s => /\.(v|vhd)$/.test(s.path));
  const r = await convertModuleToSchematic({ sources, module, exists: f => tree.includes(f) });
  await writeConversion(P, name, r, r.doc);
};
const gate = (n, op) => `module ${n}(input a, input b, output y);\n  assign y = a ${op} b;\nendmodule\n`, G1 = { issue: 11711, what: 'the conversion of the module g1 to a schematic' };
const files = texts => async (P, n) => { await P.createProject({ name: n, board: 'basys2' }); for (const [f, t] of Object.entries(texts)) await P.writeFile(n, f, t); };
const ENTITY = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity g1 is port (a, b : in std_logic; y : out std_logic); end g1;\n', ARCH = 'architecture r of g1 is begin y <= a and b; end r;\n';
const removal = m => `the removal of ${m}, with local copies`;

// (#11712: a device alone, its paths on its part; beside others, its node with it; `renames`: [[from, to]])
const lone = (from, to) => async (P, n) => { const m = JSON.parse(await P.readFile(n, BENCH)); m.parts = m.parts.map(p => (p.label === from ? renamedDevicePart(p, from, to) : p)); return renameDevices(P, n, [{ from, to }], JSON.stringify(m, null, 2)); };
export const beside = (...renames) => async (P, n) => {
  let m = normalizeCircuit(JSON.parse(await P.readFile(n, BENCH)));
  for (const [from, to] of renames) { const r = renameNode(m, m.parts.find(p => p.label === from).id, to, { path: BENCH }); if (r.error) throw new Error(r.error); m = normalizeCircuit(r.model); }
  return renameDevices(P, n, renames.map(([from, to]) => ({ from, to })), JSON.stringify(m, null, 2));
};
// (what the project keeps by its devices' names: ticks, models)
const kept = make => async (P, n) => { await make(P, n); await P.updateProject(n, pj => ({ ...pj, system: { ...pj.system, emulate: { nodes: ['basys2', 'uno'], models: { basys2: 'fast' } } } })); };
export const withFile = async (P, n) => { await kept(traffic([]))(P, n); await P.writeFile(n, 'two/src/x.v', 'module x(input a, output y);\n  assign y = a;\nendmodule\n'); };

// (#11753, #11754: a file that the bench's devices name, or a drawing its link)
const named = (from, to) => ({ issue: 11753, run: (P, n) => renamePath(P, n, from, to), what: `the rename of ${from} to ${to}` });
/** An Arduino beside two FPGAs, of two assembly programs, `other.asm` the one it runs; each FPGA with its constraints file. */
export const programs = async (P, n) => {
  await threeDevices(P, n, 'traffic-fpga');
  for (const [f, t] of [['uno/src/main.asm', 'main: rjmp main\n'], ['uno/src/other.asm', 'other: rjmp other\n'], ['two/constraints/top.ucf', '# two\n']]) await P.writeFile(n, f, t);
  await onBench(P, n, m => { for (const p of m.parts) { if (p.label === 'uno') p.firmware = 'uno/build/other.hex'; if (p.label === 'two') p.constraints = 'two/constraints/top.ucf'; } });
};

// (#11713: a device made another board, its ports those of its sources in the store)
const portsIn = (P, n) => async (top) => {
  const d = elaborate(compile((await P.readSources(n)).filter(s => !s.missing && s.role !== 'sim')), top).top;
  return { generics: [], ports: d.ports.map(p => { const w = p.sig.t, bus = w.w > 1 || (w.kind === 'logic' && !w.scalar); return { name: p.name, dir: p.dir, width: w.w, msb: bus ? w.left : null, lsb: bus ? w.right : null, bus }; }) };
};
const changed = (label, make, how) => ({ issue: 11713, make, what: `the change of the device ${label}`, run: async (P, n) => {
  const m = normalizeCircuit(JSON.parse(await P.readFile(n, BENCH))), p = m.parts.find(x => x.label === label), { op, r } = how(m, p), said = [];
  if (r.error) throw new Error(r.error);
  const out = await changeNoted(op, P, n, m, p, r, W => ({ say: (...l) => said.push(...l), ports: portsIn(W, n), ...storeHooks(W, n), setSingle: x => setTarget(W, n, x), chipLine: true }));
  return { ...out, said };
} });
const toBoard = (target, more = {}) => (m, p) => ({ op: changeNode, r: changedBenchPart(m, p.id, target, more) });
const alone = (target, more = {}) => (m, p) => ({ op: changeSingle, r: changedBenchPart(m, p.id, target, { wasLang: 'vhdl-93', ...more }) });
const example = template => async (P, n) => { await P.createProject({ name: n, template }); };
const toProcessor = board => (m, p) => ({ op: changeProcessor, r: changedProcessorPart(m, p.id, board, { taken: [] }) });
const withTop = async (P, n) => { await kept(traffic([]))(P, n); await onBench(P, n, m => { m.parts.find(p => p.label === 'basys2').module = 'top'; }); };
const built = async (P, n) => { await programs(P, n); await P.writeFile(n, 'uno/build/other.hex', ':00000001FF\n'); };

// (#11714: a device's language changed in its Properties)
const inLanguage = (label, make, fields) => ({ issue: 11714, make, what: `the change of the device ${label}`, run: async (P, n) => changeDeviceLanguage(P, n, JSON.parse(await P.readFile(n, BENCH)).parts.find(p => p.label === label).id, fields) });

// (#11716: the devices of these names copied on the bench, as its Copy and Paste does)
const copyOf = (labels, to, make) => ({ issue: 11716, make, what: `the copy of the device${labels.length > 1 ? 's' : ''} ${labels.join(', ')} to ${to.join(', ')}`, run: async (P, n) => {
  const text = await P.readFile(n, BENCH), m = JSON.parse(text), clip = { parts: labels.flatMap(l => copyParts(m, m.parts.find(p => p.label === l).id).parts), wires: [] }, r = pasteParts(m, clip);
  const c = copiedDevices(r.model, clip.parts, r.ids, { files: await P.fileTree(n) });
  return copyDeviceFiles(P, n, c.copies, { path: BENCH, text: JSON.stringify(c.model, null, 2), ifMatch: textTag(text) });
} });

// (#11717: the devices of these names deleted from the bench, as its Delete does; `trash`: their folders in the trash too, as the MCP's delete_folders)
const deleted = (labels, make, { single = false, trash = false } = {}) => ({ issue: 11717, make, what: `the deletion of the device${labels.length > 1 ? 's' : ''} ${labels.join(', ')} from the bench`, run: async (P, n) => {
  const text = await P.readFile(n, BENCH), m = JSON.parse(text), now = JSON.stringify({ ...m, parts: m.parts.filter(p => !labels.includes(p.label)) }, null, 2);
  if (!trash) return deleteFromBench(P, n, { devices: labels, text: now, single, ifMatch: textTag(text) });
  const run = async (W) => { await W.writeFile(n, BENCH, now); for (const l of labels) await W.deleteFile(n, l, { trash: true }); };
  return P.commitChange ? asOneChange(P, n, () => deletionNote(labels), run) : run(P);
} });

export const CASES = {
  'Deletion of a device alone': deleted(['basys2'], async (P, n) => { await P.createProject({ name: n, template: 'traffic-fpga' }); }, { single: true }),
  'Deletion of two devices at once': deleted(['basys2', 'two'], withFile),
  'Deletion of a device with its folder': deleted(['two'], withFile, { trash: true }),
  'Copy of a device alone': copyOf(['basys2'], ['basys2_2'], async (P, n) => { await P.createProject({ name: n, template: 'traffic-fpga' }); }),
  'Copy of two devices at once': copyOf(['two', 'uno'], ['two_2', 'uno_2'], programs),
  // (`again`: its last write the project's settings as they are already, its bench holding its language: nothing left to finish)
  'Language of a device alone': { ...inLanguage('basys2', async (P, n) => { await P.createProject({ name: n, template: 'traffic-fpga' }); }, { lang: 'verilog' }), again: true },
  'Language of an FPGA beside others': inLanguage('basys2', withTop, { lang: 'verilog' }),
  'Change of an FPGA beside others for another board': changed('basys2', withTop, toBoard({ board: 'nexys2' })),
  'Change of an FPGA beside others for another family, in Verilog': changed('basys2', withTop, toBoard({ board: 'basys3' }, { lang: 'verilog' })),
  'Change of the language of an FPGA beside others': changed('basys2', withTop, (m, p) => toBoard({ board: 'basys2' }, { lang: 'verilog' })(m, p)),
  'Change of an FPGA for another board, a device alone': changed('basys2', example('traffic-fpga'), alone({ board: 'nexys2' })),
  'Change of an FPGA for another family, in Verilog, a device alone': changed('basys2', example('traffic-fpga'), alone({ board: 'basys3' }, { lang: 'verilog' })),
  'Change of an FPGA, its LEDs and switches inverted, a device alone': changed('basys2', example('gates-fpga'), alone({ board: 'mimas-v2' })),
  'Change of an FPGA, its pixels\' clock a PLL\'s, a device alone': changed('basys2', example('vga-fpga'), alone({ board: 'icestick-vga' })),
  'Change of an FPGA for its own chip, a device alone': changed('basys2', example('blinky-fpga'), alone({ device: { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' } })),
  'Change of the language of an FPGA, a device alone': { ...changed('basys2', example('traffic-fpga'), alone({ board: 'basys2' }, { lang: 'verilog' })), again: true },
  'Change of a microcontroller beside others': changed('uno', built, toProcessor('arduino-mega')),
  'Change of a microcontroller alone': changed('uno', async (P, n) => { await P.createProject({ name: n, template: 'regs-avr' }); await P.writeFile(n, 'uno/build/regs.hex', ':00000001FF\n'); await onBench(P, n, m => { m.parts.find(p => p.label === 'uno').firmware = 'uno/build/regs.hex'; }); }, toProcessor('arduino-mega')),
  'Rename of the program a microcontroller runs': { ...named('uno/src/other.asm', 'uno/src/prog.asm'), make: programs },
  'Rename of the constraints file of a device beside others': { ...named('two/constraints/top.ucf', 'two/constraints/pins.ucf'), make: programs },
  'Rename of the constraints file of a device alone': { ...named('basys2/constraints/top.ucf', 'basys2/constraints/pins.ucf'), make: async (P, n) => { await P.createProject({ name: n, template: 'traffic-fpga' }); } },
  'Rename of a drawing\'s HDL file': { ...named('basys2/src/traffic.vhd', 'basys2/src/lights.vhd'), make: programs },
  'Rename of a folder with a drawing': { ...named('basys2/src', 'basys2/hdl'), issue: 11715, make: async (P, n) => { await P.createProject({ name: n, template: 'traffic-fpga' }); } },
  'Rename of a folder whose files the bench names': { ...named('two/constraints', 'two/pins'), issue: 11715, make: programs },
  'Rename of a device alone': { issue: 11712, make: async (P, n) => { await P.createProject({ name: n, template: 'traffic-fpga' }); }, run: lone('basys2', 'main'), what: 'the rename of the device basys2 to main' },
  'Rename of a device beside others': { issue: 11712, make: kept(traffic([])), run: beside(['basys2', 'main']), what: 'the rename of the device basys2 to main' },
  'Rename of two devices at once': { issue: 11712, make: withFile, run: beside(['basys2', 'main'], ['two', 'other']), what: 'the rename of the devices basys2, two to main, other' },
  'a drawing to another device': { make: gates, run: (P, n) => moveModule(P, n, 'gates', 'two', {}), what: 'the move of the module gates to two' },
  'a drawing to the bench': { make: gates, run: (P, n) => moveModule(P, n, 'gates', 'bench', {}), what: 'the move of the module gates to the bench' },
  'a drawing of the bench to a device': { make: async (P, n) => { await gates(P, n); await moveModule(P, n, 'gates', 'bench', {}); }, run: (P, n) => moveModule(P, n, 'gates', 'two', {}), what: 'the move of the module gates to two' },
  'a drawing to a microcontroller': { make: traffic(['basys2/src/top.vhd']), run: (P, n) => moveModule(P, n, 'traffic', 'uno', {}), what: 'the move of the module traffic to uno' },
  'a Library module to a device': { make: inLibrary('pong-fpga', 'debounce', ['basys2/src/pong.v']), run: (P, n) => moveModule(P, n, 'debounce', 'basys2', {}), what: 'the move of the module debounce to basys2' },
  'a copy left': { make: traffic([]), run: (P, n) => moveModule(P, n, 'traffic', 'two', { keep: 'copy' }), what: 'the copy of the module traffic to two' },
  'a row dragged, duplicated on the bench': { make: traffic([]), run: (P, n) => copyModule(P, n, 'traffic', 'bench', { as: 'duplicate' }), what: 'the copy of the module traffic to the bench' },
  'a row dragged, made a Library module': { make: traffic([]), run: (P, n) => copyModule(P, n, 'traffic', 'two', { as: 'library', submodules: false }), what: 'the move of the module traffic to the Library' },
  'Make Local Copy': { make: inLibrary('pong-fpga', 'debounce', []), run: (P, n) => makeLocalCopy(P, n, 'debounce', 'basys2'), what: 'the copy of the module debounce to basys2' },
  'Implement in, the bench\'s module': { issue, make: chipOf('inv', invAt('src/inv.v')), run: (P, n) => implementIn(P, n, 'CHIP1', 'basys2'), what },
  'Implement in, the device\'s own module': { issue, make: chipOf('inv', invAt('basys2/src/inv.v')), run: (P, n) => implementIn(P, n, 'CHIP1', 'basys2'), what },
  'Implement in, a Library module': { issue, make: chipOf('inv', invAt('lib/inv.v')), run: (P, n) => implementIn(P, n, 'CHIP1', 'basys2'), what },
  'Implement in, a copy for the device': { issue, make: chipOf('inv', invAt('src/inv.v'), 2), run: (P, n) => implementIn(P, n, 'CHIP1', 'basys2', { keep: 'copy' }), what },
  'Implement in, a drawing to a microcontroller': { issue, make: chipOf('traffic', async (P, n) => { await traffic(['basys2/src/top.vhd'])(P, n); await moveModule(P, n, 'traffic', 'bench', {}); }, 1, []), run: (P, n) => implementIn(P, n, 'CHIP1', 'uno'), what: 'the implementation of the module traffic in uno' },
  'Remove with local copies, the files kept': { issue, make: usedTwice, run: removed('lib/debounce.v', null), what: removal('debounce') },
  'Remove with local copies, the files deleted': { issue, make: usedTwice, run: removed('lib/debounce.v', null, { del: true }), what: removal('debounce') },
  'Remove with local copies, a drawing kept': { issue, make: inLibrary('traffic-fpga', 'traffic', []), run: removed('lib/traffic.fsm.json', 'lib/traffic.vhd'), what: removal('traffic') },
  'Remove with local copies, a drawing deleted': { issue, make: inLibrary('traffic-fpga', 'traffic', []), run: removed('lib/traffic.fsm.json', 'lib/traffic.vhd', { del: true }), what: removal('traffic') },
  'Convert to Schematic, a module of a file of two': { ...G1, make: files({ 'basys2/src/both.v': `// both\n${gate('g1', '&')}\n// the other\n${gate('g2', '|')}` }), run: convert('g1') },
  'Convert to Schematic, the file\'s own module, the other given a file, both the simulation\'s': { ...G1, make: files({ 'basys2/sim/g1.v': `${gate('g1', '&')}\n${gate('g2', '|')}` }), run: convert('g1') },
  'Convert to Schematic, a file of one module': { ...G1, make: files({ 'basys2/src/g1.v': gate('g1', '&') }), run: convert('g1') },
  'Convert to Schematic, an architecture in a file of its own': { ...G1, make: files({ 'basys2/src/g1.vhd': ENTITY, 'basys2/src/g1_r.vhd': ARCH }), run: convert('g1') },
  'Make Local Copy of a drawing': { make: inLibrary('traffic-fpga', 'traffic', []), run: (P, n) => makeLocalCopy(P, n, 'traffic', 'basys2'), what: 'the copy of the module traffic to basys2' },
};
