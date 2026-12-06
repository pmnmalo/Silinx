// A project's mode changed (#5755, roadmap #5753: core/mode-change.js), on the examples: Circuit → Board (a board, nothing
// lost), Board → System (its board the first node, its files moved into the node's folder, its bench made with its board's
// part on it and no System document, #6714, but for a board with no bench part; its drawings' HDL paths followed),
// Circuit → System Board then System in one step, its board given (#6730), System → Board (one FPGA node kept, the others, the links and the System document
// said lost), Board → Circuit (the board, the constraints file, its own HDL said lost), System → Circuit; each refusal's
// exact message; and the round trip Board → System → Board giving back the same board, top module and constraints.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { partDef } from '../core/circuit-parts.js';
import { missingBench } from '../core/project-bench.js';
import { modeChange, modeChangeText, confirmText, nodeMoves, relinked, goesDown } from '../core/mode-change.js';
import { modeOf } from '../core/project-mode.js';
import { readSystem, writeSystem, newSystem } from '../core/system-doc.js';
import { projectSystem } from '../core/project-system.js';
import { setBuildChannel, SYSTEMS_OFF } from '../core/build-channel.js';

setBuildChannel('dev');
after(() => setBuildChannel('dev'));
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// an example as its copy: its silinx.json, its file tree, its bench's and constraints files' texts (its System its bench's,
// #6477; its bench at the root, #7426, the example's in bench/)
const BENCH = 'bench.circ.json';
function example(name) {
  const dir = path.join(ROOT, 'examples', name);
  const files = [];
  const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) walk(path.join(d, e.name), r); else files.push(r); } };
  walk(dir, '');
  const at = (f) => (f === 'bench/bench.circ.json' ? BENCH : f);
  const texts = Object.fromEntries(files.filter(f => /\.(sys\.json|circ\.json|ucf|xdc|pcf|lpf|cst)$/.test(f)).map(f => [at(f), fs.readFileSync(path.join(dir, f), 'utf8')]));
  return { pj: JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), files: files.map(at).sort(), texts };
}
// the example's texts, its bench's board parts (its nodes) changed by `f`
const withParts = (texts, f) => ({ ...texts, [BENCH]: JSON.stringify({ ...JSON.parse(texts[BENCH]), parts: JSON.parse(texts[BENCH]).parts.map(f) }) });
// (its bench holding the board `label` alone, no cable: a System that may go down to Board, #6590)
const alone = (texts, label) => { const m = JSON.parse(texts[BENCH]); return { ...texts, [BENCH]: JSON.stringify({ ...m, parts: m.parts.filter(p => !['board', 'node'].includes(partDef(p.type)?.kind) || p.label === label), cables: [] }) }; };
const REFUSED = "the project 'uart-avr' cannot go down to a single device: it holds 2 boards (uno, fpga): a single device project holds one, 1 link (serial), which a single device project has not; take them off its bench first (nothing is changed)";
const CIRCUIT = { name: 'c', kind: 'design', board: null, constraints: null, device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, top: 'adder', files: [{ path: 'src/adder.sch.json', lang: 'schematic', role: 'design' }, { path: 'src/adder.vhd', lang: 'vhdl', role: 'design' }] };

test('#5755 up or down: Circuit < Board < System', () => {
  assert.deepEqual([goesDown('board', 'circuit'), goesDown('system', 'board'), goesDown('system', 'circuit'), goesDown('circuit', 'board'), goesDown('board', 'system')], [true, true, true, false, false]);
});

test('#5755 Circuit → Board: its board and the board\'s constraints file, nothing lost', () => {
  const r = modeChange(CIRCUIT, 'board', { board: 'nexys2', device: { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' } });
  assert.equal(r.error, undefined);
  assert.deepEqual([modeOf(r.project), r.project.kind, r.project.board, r.project.device.part, r.project.constraints, r.down, r.lost, r.moves, r.write], ['board', undefined, 'nexys2', 'xc3s500e', 'constraints/top.ucf', false, [], [], null]);
  assert.equal(modeChangeText('c', 'board', r), 'c: a single device now (nothing lost).\n  its board nexys2\n  its constraints file constraints/top.ucf, to be written');
  // (no board: its device kept, its board chosen later)
  assert.deepEqual([modeChange(CIRCUIT, 'board').project.board, modeChange(CIRCUIT, 'board').project.device.part], [null, 'xc3s250e']);
});

test('#5755 #6714 Board → System: the blinky example\'s board its first node, its files in fpga/, its bench made with its board on it, no System document', () => {
  const { pj, files } = example('blinky-fpga');
  const r = modeChange(pj, 'system', { files });
  assert.equal(r.error, undefined);
  assert.deepEqual(r.moves, [{ from: 'constraints', to: 'fpga/constraints' }, { from: 'sim', to: 'fpga/sim' }, { from: 'src', to: 'fpga/src' }]);
  assert.equal(r.relink, true);
  // (#6714 regression: its bench written, no .sys.json; its board's part labelled with the node's id, its settings on it)
  assert.equal(r.write.path, BENCH);
  const bench = JSON.parse(r.write.text);
  assert.deepEqual([bench.format, bench.name, bench.lang, bench.wires, bench.cables], ['silinx-circuit', 'bench', 'vhdl', [], undefined]);
  assert.deepEqual(bench.parts, [{ id: 'F1', type: 'fpga-basys2', x: 6, y: 2, label: 'fpga', module: 'top', variant: '250', constraints: 'fpga/constraints/top.ucf', lang: 'vhdl', interfaces: [] }]);
  const sys = readSystem(r.write.text, { path: BENCH, project: pj.name }).system;
  assert.deepEqual(sys.nodes.map(n => [n.id, n.kind, n.module, n.board, n.variant, n.constraints, n.lang, n.interfaces]), [['fpga', 'fpga', 'top', 'basys2', '250', 'fpga/constraints/top.ucf', 'vhdl', []], ['bench', 'circuit', undefined, undefined, undefined, undefined, undefined, []]]);
  assert.deepEqual(sys.links, []);
  assert.deepEqual([modeOf(r.project), r.project.profile, r.project.board, r.project.constraints, r.project.top, 'topSourceType' in r.project, r.project.simTop], ['system', 'system', null, null, '', false, 'tb_top']);
  assert.deepEqual(r.project.files.map(f => f.path).sort(), pj.files.map(f => `fpga/${f.path}`).sort());
  assert.deepEqual([r.down, r.lost], [false, []]);
  assert.equal(modeChangeText('blinky', 'system', r), 'blinky: a multi-device project now (nothing lost).\n  its board the System\'s first node, fpga (basys2)\n  its files moved into the node\'s folder, fpga/ (constraints, sim, src)\n  its bench bench.circ.json made, its board on it as the node fpga');
  // (the System it reads as: its bench's, the node its board part)
  assert.deepEqual(projectSystem(r.project, { files: [r.write.path], texts: { [r.write.path]: r.write.text } }).model.nodes.map(n => n.id), ['fpga', 'bench']);
  // (a Verilog project: its bench's language Verilog)
  assert.equal(JSON.parse(modeChange({ ...pj, preferredLanguage: 'verilog' }, 'system', { files }).write.text).lang, 'verilog');
  // (its bench there already, #6834: it stays, the System's, its board's part the node's where it was, its parts kept)
  const mine = JSON.parse(missingBench(pj, []).text);
  mine.parts.push({ id: 'D1', type: 'led', x: 50, y: 5 });
  const own = modeChange(pj, 'system', { files: [...files, BENCH], texts: { [BENCH]: JSON.stringify(mine) } });
  assert.deepEqual([own.error, own.moves.map(m => m.from), own.write.path], [undefined, ['constraints', 'sim', 'src'], BENCH]);
  assert.deepEqual(JSON.parse(own.write.text).parts.map(p => [p.id, p.label ?? null, p.module ?? null, p.x]), [['F1', 'fpga', 'top', 0], ['D1', null, null, 50]]);
});

test('#6714 Board → System, a board with no bench part (a board of before: every real board has one since #6760): its System document written as before, said', () => {
  const { pj, files } = example('blinky-fpga');
  const r = modeChange({ ...pj, board: 'old-board' }, 'system', { files });
  assert.equal(r.write.path, 'blinky-fpga.sys.json');
  assert.deepEqual(readSystem(r.write.text).system.nodes.map(n => [n.id, n.kind, n.board, n.module]), [['fpga', 'fpga', 'old-board', 'top']]);
  assert.equal(r.done.at(-1), 'its System document blinky-fpga.sys.json written, no bench: its board old-board has no bench part yet');
  // (a System document there already: refused, said, #6730)
  assert.equal(modeChange({ ...pj, board: 'old-board' }, 'system', { files: [...files, 'blinky-fpga.sys.json'] }).error, 'the project \'blinky-fpga\' holds a System document, blinky-fpga.sys.json: a multi-device project\'s System is its bench, made going up; remove blinky-fpga.sys.json from the project\'s folder first');
  // (no board yet)
  assert.equal(modeChange({ ...pj, board: null }, 'system', { files }).done.at(-1), 'its System document blinky-fpga.sys.json written, no bench: it has no board yet');
});

test('#5755 the moves: the root\'s entries but silinx.json, build, labs, hidden folders, read-me, licence and System documents', () => {
  assert.deepEqual(nodeMoves(['silinx.json', 'build/x.bit', '.gitignore', '.github/w.yml', 'README.md', 'LICENSE', 'labs/l.lab.json', 'a.sys.json', 'src/a.vhd', 'top.ucf', 'fpga/b.vhd'], 'fpga'),
    [{ from: 'src', to: 'fpga/src' }, { from: 'top.ucf', to: 'fpga/top.ucf' }]);
  // (only the entries that hold the project's own files: another node's folder left there stays)
  assert.deepEqual(nodeMoves(['src/a.vhd', 'uno/hello.hex', 'docs/n.txt'], 'fpga', ['src/a.vhd']), [{ from: 'src', to: 'fpga/src' }]);
  assert.deepEqual(modeChange({ ...example('blinky-fpga').pj, constraints: null }, 'system', { files: ['src/top.vhd', 'uno/hello.hex'] }).moves, [{ from: 'src', to: 'fpga/src' }]);
  // (a drawing's HDL path followed; one that does not move, or no drawing, left as it is)
  const sch = JSON.stringify({ format: 'x', generatedFile: 'src/adder.vhd' });
  assert.equal(JSON.parse(relinked('src/adder.sch.json', sch, [{ from: 'src', to: 'fpga/src' }])).generatedFile, 'fpga/src/adder.vhd');
  assert.equal(relinked('src/adder.sch.json', sch, [{ from: 'sim', to: 'fpga/sim' }]), null);
  assert.equal(relinked('src/adder.vhd', sch, [{ from: 'src', to: 'fpga/src' }]), null);
  assert.equal(relinked('src/bad.fsm.json', '{', [{ from: 'src', to: 'fpga/src' }]), null);
});

test('#6730 Circuit → System: Board then System in one step, its board asked for (Pedro\'s "(a) Board e System"); none given, refused', () => {
  const files = ['silinx.json', 'src/adder.sch.json', 'src/adder.vhd'];
  const NEXYS2 = { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' };
  assert.deepEqual(modeChange(CIRCUIT, 'system', { files }), { error: 'the project \'c\' is a Circuit project: going up to a multi-device project, its drawings go to an FPGA board first, the System\'s first node: give its board' });
  const r = modeChange(CIRCUIT, 'system', { files, board: 'nexys2', device: NEXYS2 });
  // (its Board step: the project its board's, its constraints file to be written before the moves; then its System's)
  assert.deepEqual([r.error, r.board.board, r.board.constraints, r.down, r.relink], [undefined, 'nexys2', 'constraints/top.ucf', false, true]);
  assert.deepEqual([r.write.path, r.moves, JSON.parse(r.write.text).parts.map(p => [p.type, p.label, p.module, p.constraints])], [BENCH, [{ from: 'constraints', to: 'fpga/constraints' }, { from: 'src', to: 'fpga/src' }], [['fpga-nexys2', 'fpga', 'adder', 'fpga/constraints/top.ucf']]]);
  assert.deepEqual([modeOf(r.project), r.project.board, r.project.top], ['system', null, '']);
  assert.equal(modeChangeText('c', 'system', r), ['c: a multi-device project now (nothing lost).', '  its board nexys2', '  its constraints file constraints/top.ucf, to be written',
    ...r.done.slice(2).map(d => `  ${d}`)].join('\n'));
  assert.deepEqual(r.done.slice(2), ['its board the System\'s first node, fpga (nexys2)', 'its files moved into the node\'s folder, fpga/ (constraints, src)', 'its bench bench.circ.json made, its board on it as the node fpga']);
  // (the same as Board, then System)
  const board = modeChange(CIRCUIT, 'board', { board: 'nexys2', device: NEXYS2 }).project;
  const two = modeChange(board, 'system', { files: [...files, board.constraints] });
  assert.deepEqual([two.write.text, two.moves, two.project], [r.write.text, r.moves, r.project]);
  // (a System document already in the project, not its own: refused, said)
  assert.equal(modeChange(board, 'system', { files: [...files, 'old.sys.json'] }).error, 'the project \'c\' holds a System document, old.sys.json: a multi-device project\'s System is its bench, made going up; remove old.sys.json from the project\'s folder first');
  // (a board given going down or to Circuit: refused)
  assert.equal(modeChange(board, 'circuit', { files, board: 'nexys2' }).error, 'a board or a device is given going up from Circuit only');
});

test('#5755 #6590 System → Board: refused while its bench holds two boards and a cable; its FPGA alone on it, kept, its bench said lost', () => {
  const { pj, files, texts: all } = example('uart-avr');
  assert.deepEqual(modeChange(pj, 'board', { files, texts: all }), { error: REFUSED });
  const texts = alone(all, 'fpga');
  const r = modeChange(pj, 'board', { files, texts });
  assert.equal(r.error, undefined);
  assert.deepEqual([modeOf(r.project), r.project.kind, r.project.profile, r.project.board, r.project.device.part, r.project.constraints, r.project.top, r.kept, r.down, r.moves, r.write],
    ['board', undefined, 'fpga', 'basys2', 'xc3s250e', 'fpga/uart.ucf', 'uart', 'fpga', true, [], null]);
  assert.deepEqual(r.lost, ['its bench bench.circ.json (it stays in the folder, out of the flow)']);
  assert.equal(modeChangeText('uart-avr', 'board', r), 'uart-avr: a single device now (nothing deleted: what left the project stays on the disk).\n  the node fpga the project\'s (basys2)\nWARNING: lost: its bench bench.circ.json (it stays in the folder, out of the flow)');
  assert.equal(confirmText('uart-avr', 'board', r), 'going down to a single device loses, in \'uart-avr\': its bench bench.circ.json (it stays in the folder, out of the flow). Give confirm true to do it (nothing is deleted from the disk).');
  // (the FPGA node's sources stay the project's)
  assert.deepEqual(r.project.files.map(f => f.path), pj.files.map(f => f.path));
  // (a node to keep that is not, or is no FPGA node: refused, named)
  assert.deepEqual(modeChange(pj, 'board', { files, texts, keep: 'nope' }), { error: 'the System has no node \'nope\' (its nodes: fpga, bench)' });
  // (its Arduino alone instead: a processor board's project, #5756: test/processor-board.test.js)
  assert.equal(modeChange(pj, 'board', { files, texts: alone(all, 'uno'), keep: 'uno' }).project.board, 'arduino-uno');
});

test('#5755 Board → System → Board: the same board, device, top module, constraints and sources', () => {
  const { pj, files } = example('blinky-fpga');
  const up = modeChange(pj, 'system', { files });
  const after = [...files.filter(f => !up.moves.some(m => f.startsWith(`${m.from}/`))), ...files.filter(f => up.moves.some(m => f.startsWith(`${m.from}/`))).map(f => `fpga/${f}`), up.write.path];
  const down = modeChange(up.project, 'board', { files: after, texts: { [up.write.path]: up.write.text } });
  assert.equal(down.error, undefined);
  assert.deepEqual([down.project.board, down.project.device, down.project.top, down.project.constraints, down.project.simTop], [pj.board, pj.device, pj.top, 'fpga/constraints/top.ucf', pj.simTop]);
  assert.deepEqual(down.project.files.map(f => f.path).sort(), pj.files.map(f => `fpga/${f.path}`).sort());
  assert.deepEqual(down.lost, ['its bench bench.circ.json (it stays in the folder, out of the flow)']);   // (its bench's, #6714)
});

test('#5755 Board → Circuit: the board, the constraints file and its own HDL said lost; a drawing\'s HDL kept', () => {
  const { pj, files } = example('blinky-fpga');
  // (speed_ctrl.vhd is its ASM chart's: kept; the others are its own)
  const r = modeChange(pj, 'circuit', { files, generated: ['src/speed_ctrl.vhd'] });
  assert.deepEqual([modeOf(r.project), r.project.board, r.project.constraints, r.down], ['circuit', null, null, true]);
  assert.deepEqual(r.project.files.map(f => f.path), pj.files.filter(f => f.role === 'sim' || ['src/speed_ctrl.vhd', 'src/speed_ctrl.asm.json'].includes(f.path)).map(f => f.path));
  assert.deepEqual(r.lost, ['its board, basys2', 'its constraints file constraints/top.ucf (it stays on the disk)',
    'its HDL and C sources no drawing makes leave the project (they stay on the disk): src/counter.v, src/knight.vhd, src/bcd_counter.vhd, src/sevenseg.v, src/top.vhd',
    'the unit under test of its HDL test bench sim/tb_top.vhd, when it is one of these sources (the test bench stays: give it another, Test Bench Wizard)',
    'its implementation, emulation and programming']);
  // (#6264: its top stays in the plan, a module that left: the MCP and the interface then make it the view's one root,
  // core/project-entries.js missingTops, test/mcp-mode.test.js)
  assert.deepEqual([r.project.top, r.project.simTop], [pj.top, pj.simTop]);
});

test('#5755 #6590 System → Circuit: refused while it holds a board (a Circuit project has none), said', () => {
  const { pj, files, texts } = example('uart-avr');
  assert.deepEqual(modeChange(pj, 'circuit', { files, texts }), { error: "the project 'uart-avr' cannot go down to a circuit: it holds 2 boards (uno, fpga), which a Circuit project has not; take them off its bench first (nothing is changed)" });
  assert.deepEqual(modeChange(pj, 'circuit', { files, texts: alone(texts, 'fpga') }), { error: "the project 'uart-avr' cannot go down to a circuit: it holds 1 board (fpga), which a Circuit project has not; take it off its bench first (nothing is changed)" });
});

test('#5755 refused: the same mode, no such mode, a board not going up from Circuit, a node kept with no System, Systems off', () => {
  const { pj, files } = example('blinky-fpga');
  assert.deepEqual(modeChange(pj, 'board', { files }), { error: 'the project \'blinky-fpga\' is a single device project already' });
  assert.deepEqual(modeChange(pj, 'fpga', { files }), { error: 'no mode \'fpga\' (the modes: circuit, board, system)' });
  assert.deepEqual(modeChange(pj, 'system', { files, board: 'nexys2' }), { error: 'a board or a device is given going up from Circuit only' });
  assert.deepEqual(modeChange(pj, 'circuit', { files, keep: 'fpga' }), { error: 'keep: the node a System keeps going down; this project has no System' });
  setBuildChannel('release');
  try { assert.deepEqual(modeChange(pj, 'system', { files }), { error: SYSTEMS_OFF }); } finally { setBuildChannel('dev'); }
});

// (a project's file tree after `moves`, its System document in or out)
const afterMoves = (files, moves, add = [], drop = []) => [...files.filter(f => !drop.includes(f)).map(f => { for (const m of moves) if (f.startsWith(`${m.from}/`)) return m.to + f.slice(m.from.length); return f; }), ...add].sort();

test('#6265 regression: a Zynq board\'s PS program follows Change Mode: System → Board moves its node\'s ps/ to the root\'s, its clocks kept, its PS–PL map said lost; Board → System moves it back into the node\'s folder; the round trip the same', () => {
  const { pj, files, texts } = example('regs-zynq');
  const sys = readSystem(texts[BENCH], { path: BENCH }).system, zybo = sys.nodes.find(n => n.id === 'zybo');
  const withClocks = withParts(alone(texts, 'zybo'), p => (p.label === 'zybo' ? { ...p, psClocks: { cpu: 500e6 } } : p));   // (its Zybo alone on its bench, #6590)
  const down = modeChange(pj, 'board', { files, texts: withClocks });
  assert.equal(down.error, undefined);
  assert.deepEqual([down.moves, down.relink, down.project.ps, down.project.psClocks, down.project.top, down.project.board], [[{ from: 'zybo/ps', to: 'ps' }], true, 'ps/main.c', { cpu: 500e6 }, zybo.module, 'zybo-z7']);
  assert.deepEqual(down.done, ['the node zybo the project\'s (zybo-z7)', 'its PS program moved to ps/ (ps/main.c), its PS clocks kept']);
  assert.ok(down.lost.includes('its PS–PL register map zybo/cnt_regs.regs.json (a System\'s: it stays on the disk)'), down.lost.join(' | '));
  // (back up: its ps/ into the node's folder, the System's node's ps and clocks, none left in silinx.json)
  const board = afterMoves(files, down.moves);
  assert.ok(board.includes('ps/main.c'));
  const up = modeChange(down.project, 'system', { files: board });
  assert.equal(up.error, undefined);
  assert.ok(up.moves.some(m => m.from === 'ps' && m.to === 'fpga/ps'), JSON.stringify(up.moves));
  assert.equal(up.write.path, BENCH);   // (its bench, #6714: its Zybo's part with its PS program)
  const node = readSystem(up.write.text, { path: BENCH }).system.nodes[0];
  assert.deepEqual([node.ps, node.psClocks, up.project.ps, up.project.psClocks], ['fpga/ps/main.c', { cpu: 500e6 }, undefined, undefined]);
  // (and down again: the same single device project's PS)
  const again = modeChange(up.project, 'board', { files: afterMoves(board, up.moves, [up.write.path]), texts: { [up.write.path]: up.write.text } });
  assert.deepEqual([again.error, again.moves, again.project.ps, again.project.psClocks], [undefined, [{ from: 'fpga/ps', to: 'ps' }], 'ps/main.c', { cpu: 500e6 }]);
  // (a root ps/ with other files: not moved over it, said)
  const taken = modeChange(pj, 'board', { files: [...files, 'ps/notes.txt'], texts: alone(texts, 'zybo') });
  assert.deepEqual([taken.moves, taken.project.ps], [[], undefined]);
  assert.ok(taken.lost.includes('its PS program zybo/ps/main.c: a single device project\'s is in ps/, which holds other files (zybo/ps/ stays on the disk)'), taken.lost.join(' | '));
  // (Board → Circuit: the PS program said lost, none left)
  const circuit = modeChange(down.project, 'circuit', { files: board });
  assert.deepEqual([circuit.error, circuit.project.ps, circuit.project.psClocks], [undefined, undefined, undefined]);
  assert.ok(circuit.lost.includes('its PS program ps/main.c (its ps/ stays on the disk)'), circuit.lost.join(' | '));
});

test('#6266 System → Board or Circuit: the kept node\'s language the project\'s Preferred Language, said', () => {
  const { pj, files, texts: all } = example('uart-avr');
  const texts = alone(all, 'fpga');   // (its FPGA alone on its bench, #6590)
  const verilog = withParts(texts, p => (p.label === 'fpga' ? { ...p, lang: 'verilog' } : p));
  const r = modeChange(pj, 'board', { files, texts: verilog });
  assert.equal(r.error, undefined);
  assert.equal(r.project.preferredLanguage, 'verilog');
  assert.equal(modeChangeText('uart-avr', 'board', r).split('\n').slice(0, 3).join('\n'), 'uart-avr: a single device now (nothing deleted: what left the project stays on the disk).\n  the node fpga the project\'s (basys2)\n  its Preferred Language Verilog, the node\'s (Verilog)');
  assert.deepEqual(r.lost, ['its bench bench.circ.json (it stays in the folder, out of the flow)']);
  // (a VHDL node in a Verilog project: VHDL, the project's VHDL standard kept; the same language: nothing said)
  const v = modeChange({ ...pj, preferredLanguage: 'verilog', vhdlStandard: '2008' }, 'board', { files, texts });
  assert.deepEqual([v.project.preferredLanguage, v.project.vhdlStandard, v.done], ['vhdl', '2008', ['the node fpga the project\'s (basys2)', 'its Preferred Language VHDL-2008, the node\'s (VHDL)']]);
  assert.deepEqual([modeChange(pj, 'board', { files, texts }).project.preferredLanguage, modeChange(pj, 'board', { files, texts }).done], ['vhdl', ['the node fpga the project\'s (basys2)']]);
  // (a design node kept: its language too; an old project's System document, as Circuit → System wrote it before #6714)
  const doc = 'c.sys.json', dv = writeSystem({ ...newSystem('c'), nodes: [{ id: 'design', kind: 'design', module: 'adder', lang: 'verilog', interfaces: [] }] });
  const back = modeChange({ ...CIRCUIT, kind: undefined, profile: 'system', top: '', files: CIRCUIT.files.map(f => ({ ...f, path: `design/${f.path}` })) }, 'circuit', { files: ['silinx.json', 'design/src/adder.sch.json', 'design/src/adder.vhd', doc], texts: { [doc]: dv } });
  assert.deepEqual([back.error, modeOf(back.project), back.project.preferredLanguage, back.done], [undefined, 'circuit', 'verilog', ['the node design the project\'s', 'its Preferred Language Verilog, the node\'s (Verilog)']]);
});

test('#6416 System → Board: a project with no Preferred Language and a node with none of its own: VHDL-93, the default', () => {
  const { pj, files, texts } = example('uart-avr');
  const none = withParts(alone(texts, 'fpga'), ({ lang, ...rest }) => rest);   // (its FPGA alone on its bench, #6590)
  const bare = { ...pj }; delete bare.preferredLanguage; delete bare.vhdlStandard;
  const r = modeChange(bare, 'board', { files, texts: none });
  assert.equal(r.error, undefined);
  assert.deepEqual([r.project.preferredLanguage, 'vhdlStandard' in r.project, r.done], ['vhdl', false, ['the node fpga the project\'s (basys2)']]);
});
