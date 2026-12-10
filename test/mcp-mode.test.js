// The MCP's set_design_properties mode (#5755, roadmap #5753: server/mcp-mode.js on core/mode-change.js; a field of set_design_properties, tools/list's budget, #5520), on projects made from the examples:
// Circuit → Board with a board (its constraints file written from the board's pins); Board → System (the blinky example's
// files in its device's folder basys2/, the node's since #7301, nothing moved, never fpga/basys2, its bench made with its board on it and no System document,
// #6714, checked by check_drawing); Circuit → System, its board given: Board then System in one step (#6730);
// System → Board refused unless confirm, then done with each loss a WARNING; Board → Circuit; a version kept before each;
// the files never deleted.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-mode-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  // (no mode argument since #6906, the bench deciding what a project is: Change Mode's plans, the bench's, tested through
  // server/mcp-mode.js setMode, the same text and refusals)
  if (args.mode !== undefined && name === 'set_design_properties') {
    try { const r = await (await import('../server/mcp-mode.js')).setMode(args); return { text: r.text, data: r.data, isError: false }; } catch (e) { return { text: `${name}: ${e.message}`, data: null, isError: true }; }
  }
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const BENCH = 'bench.circ.json';
const there = (p, f) => fs.existsSync(path.join(P.projectDir(p), f));
// (the text before the untrusted content's end, the lines of the tool alone)
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);
// (up to a System with one device, or down from one: format 6 reads a lone device as a single device, #7925)
const MODE_GONE = { skip: '#7925 format 6: a lone device is a single device, whatever its description said; set_design_properties mode, reached by no tool since #6906, goes in A2c' };

test('#5755 set_design_properties mode: Circuit → Board with a board, its constraints from the board\'s pins; nothing lost', async () => {
  await ok('new_project', { name: 'c1', start: 'circuit' });
  await ok('write_file', { project: 'c1', path: 'src/traffic.fsm.json', text: fs.readFileSync('examples/traffic-fpga/src/traffic.fsm.json', 'utf8') });
  await ok('set_top', { project: 'c1', top: 'traffic' });
  const r = await ok('set_design_properties', { project: 'c1', mode: 'board', board: 'basys2' });
  assert.deepEqual(lines(r.text), ['c1: a single device now (nothing lost).', '  its board basys2', '  its board placed on its bench bench.circ.json', '  its files moved into its device\'s folder, basys2/ (src)', '  its constraints file basys2/constraints/top.ucf, to be written']);   // (its device's folder, #7316)
  const pj = await P.readProject('c1');
  assert.deepEqual([pj.kind, pj.board, pj.constraints, (await ok('project_info', { project: 'c1' })).data.mode], [undefined, 'basys2', 'basys2/constraints/top.ucf', 'board']);
  assert.ok(there('c1', 'basys2/constraints/top.ucf') && !there('c1', 'constraints') && !there('c1', 'src'), 'its constraints written in its device\'s folder, nothing at the root');
  assert.deepEqual([r.data.lost, r.data.moved, r.data.system], [[], [{ from: 'src', to: 'basys2/src' }], null]);
  // (the same mode again; a board going elsewhere; an unknown mode)
  await fails('set_design_properties', { project: 'c1', mode: 'board' }, 'the project \'c1\' is a single device project already');
  await fails('set_design_properties', { project: 'c1', mode: 'system', board: 'basys2' }, 'board, variant: given going up from Circuit only (to a single device, or to a multi-device project, #6730)');
  await fails('set_design_properties', { project: 'c1', mode: 'fpga' }, "no mode 'fpga' (the modes: circuit, board, system)");
});

test('#6730 #7925 set_design_properties mode: Circuit → System with its board, Board then System in one step (its constraints written, moved into basys2/, its bench, said once); none given, refused, nothing changed', MODE_GONE, async () => {
  await ok('new_project', { name: 'c2', start: 'circuit' });
  await fails('set_design_properties', { project: 'c2', mode: 'system' }, 'the project \'c2\' is a Circuit project: going up to a multi-device project, its drawings go to an FPGA board first, the System\'s first node: give its board');
  assert.deepEqual([(await ok('project_info', { project: 'c2' })).data.mode, there('c2', BENCH)], ['circuit', true]);
  await ok('write_file', { project: 'c2', path: 'src/traffic.fsm.json', text: fs.readFileSync('examples/traffic-fpga/src/traffic.fsm.json', 'utf8') });
  await ok('set_top', { project: 'c2', top: 'traffic' });
  const r = await ok('set_design_properties', { project: 'c2', mode: 'system', board: 'basys2' });
  assert.deepEqual(lines(r.text), ['c2: a multi-device project now (nothing lost).', '  its board basys2', '  its board placed on its bench bench.circ.json', '  its constraints file basys2/constraints/top.ucf, to be written', '  its board the System\'s first node, basys2 (basys2)',
    '  its files moved into the node\'s folder, basys2/ (src)', '  its bench bench.circ.json the System\'s, its board on it the node basys2']);
  // (its device's folder the node's, #7925: one layout, its constraints written there)
  assert.deepEqual([r.data.moved, r.data.system, r.data.lost], [[{ from: 'src', to: 'basys2/src' }], BENCH, []]);
  assert.deepEqual([(await ok('project_info', { project: 'c2' })).data.mode, there('c2', BENCH), there('c2', 'basys2/constraints/top.ucf'), fs.readdirSync(P.projectDir('c2')).filter(f => f.endsWith('.sys.json'))], ['system', true, true, []]);
  const c = await ok('check_drawing', { project: 'c2', file: BENCH });
  assert.deepEqual([lines(c.text).at(-1), c.data.warnings, c.data.errors], ['Process "Check Bench" of bench.circ.json completed successfully.', [], []]);
});

test('#5755 #7301 set_design_properties mode: blinky Board → System → Board, its board the first node and back, its device\'s folder the node\'s, its files kept where they are', MODE_GONE, async () => {
  await ok('new_project_from_example', { name: 'b1', example: 'blinky-fpga' });
  // (its files in its device's folder, basys2/, #7013)
  assert.deepEqual([there('b1', 'basys2/src/top.vhd'), there('b1', 'basys2/constraints/top.ucf'), there('b1', 'basys2/sim/tb_top.vhd'), there('b1', 'src')], [true, true, true, false]);
  const r = await ok('set_design_properties', { project: 'b1', mode: 'system' });
  // (#7301: the device's folder the node's, its id; nothing moved, no "its files moved" line)
  assert.deepEqual(lines(r.text), ['b1: a multi-device project now (nothing lost).', '  its board the System\'s first node, basys2 (basys2)', '  its bench bench.circ.json the System\'s, its board on it the node basys2']);
  assert.deepEqual(r.data.moved, []);
  // (#6714 regression: its bench written, no System document; its board's part labelled with the node's id, its settings on it)
  assert.deepEqual([there('b1', 'src'), there('b1', 'basys2/src/top.vhd'), there('b1', 'basys2/constraints/top.ucf'), there('b1', 'basys2/sim/tb_top.vhd'), there('b1', BENCH), fs.readdirSync(P.projectDir('b1')).filter(f => f.endsWith('.sys.json'))], [false, true, true, true, true, []]);
  // (#7301 regression: no fpga/ folder, no device's folder nested in another, fpga/basys2 or basys2/basys2)
  assert.deepEqual([there('b1', 'fpga'), there('b1', 'fpga/basys2'), there('b1', 'basys2/basys2')], [false, false, false]);
  assert.deepEqual(fs.readdirSync(path.join(P.projectDir('b1'), 'basys2')).sort(), ['constraints', 'sim', 'src']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('b1'), BENCH), 'utf8')).parts.map(p => [p.type, p.label, p.module, p.variant, p.constraints, p.interfaces]), [['fpga-basys2', 'basys2', 'top', '250', 'basys2/constraints/top.ucf', []]]);
  assert.equal(r.data.system, BENCH);
  // (its ASM chart's HDL where it was)
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.projectDir('b1'), 'basys2/src/speed_ctrl.asm.json'), 'utf8')).generatedFile, 'basys2/src/speed_ctrl.vhd');
  const info = (await ok('project_info', { project: 'b1' })).data;
  assert.deepEqual([info.mode, info.nodes.map(n => [n.id, n.kind, n.board, n.module])], ['system', [['basys2', 'fpga', 'basys2', 'top'], ['bench', 'circuit', null, null]]]);   // (its bench's nodes, #6714)
  assert.deepEqual(lines((await ok('check_drawing', { project: 'b1', file: BENCH })).text), ['System b1: 2 nodes, 0 links', 'node basys2: FPGA, module top on basys2-250, in VHDL',
    'node bench: the bench, circuit bench.circ.json', 'No wires: no link joins two resolved interfaces.', 'Process "Check Bench" of bench.circ.json completed successfully.']);   // (no warning)
  // (down: refused unless confirmed, what would be lost said; then done, each loss a WARNING; the System document kept)
  await fails('set_design_properties', { project: 'b1', mode: 'board' }, 'going down to a single device loses, in \'b1\': its bench bench.circ.json (it stays in the folder, out of the flow). Give confirm true to do it (nothing is deleted from the disk).');
  assert.equal((await ok('project_info', { project: 'b1' })).data.mode, 'system', 'not changed');
  const d = await ok('set_design_properties', { project: 'b1', mode: 'board', confirm: true });
  assert.deepEqual(lines(d.text), ['b1: a single device now (nothing deleted: what left the project stays on the disk).', '  the node basys2 the project\'s (basys2)', 'WARNING: lost: its bench bench.circ.json (it stays in the folder, out of the flow)']);
  assert.deepEqual([d.data.moved, d.data.kept], [[], 'basys2']);
  const pj = await P.readProject('b1');
  assert.deepEqual([pj.board, pj.top, pj.constraints, pj.simTop, pj.profile, there('b1', BENCH)], ['basys2', 'top', 'basys2/constraints/top.ucf', 'tb_top', 'fpga', true]);
  assert.ok(pj.files.every(f => f.path.startsWith('basys2/')), JSON.stringify(pj.files));
  // (the node's folder the board project's device's folder: nothing moved, none nested, no fpga/)
  assert.deepEqual([there('b1', 'basys2/src/top.vhd'), there('b1', 'basys2/constraints/top.ucf'), there('b1', 'basys2/sim/tb_top.vhd'), there('b1', 'src'), there('b1', 'fpga'), there('b1', 'basys2/basys2')], [true, true, true, false, false, false]);
  // (its HDL still checks, at its paths)
  const chk = await call('check_syntax', { project: 'b1' });
  assert.equal(chk.isError, false, chk.text);
  assert.deepEqual(lines(chk.text), ['Process "Check Syntax" of <top> completed successfully (53 signals, 26 processes).']);   // (no warning)
});

test('#5755 #6590 set_design_properties mode: the uart-avr System down to Board refused while its bench holds the Uno and the cable; then its FPGA kept; to Circuit, its own HDL too', MODE_GONE, async () => {
  await ok('new_project_from_example', { name: 's1', example: 'uart-avr' });
  await fails('set_design_properties', { project: 's1', mode: 'board', confirm: true }, "the project 's1' cannot go down to a single device: it holds 2 boards (uno, fpga): a single device project holds one, 1 link (serial), which a single device project has not; take them off its bench first (nothing is changed)");
  // (the Uno and the cable off its bench: its FPGA alone, down to Board)
  await ok('edit_circuit', { project: 's1', path: 'bench.circ.json', operations: [{ op: 'delete', id: 'serial' }, { op: 'delete', id: 'M1' }] });
  await fails('set_design_properties', { project: 's1', mode: 'board', keep: 'nope', confirm: true }, 'the System has no node \'nope\' (its nodes: fpga, bench)');
  const d = await ok('set_design_properties', { project: 's1', mode: 'board', confirm: true });
  assert.deepEqual(lines(d.text).filter(l => l.startsWith('WARNING')), [
    'WARNING: lost: its bench bench.circ.json (it stays in the folder, out of the flow)']);
  assert.deepEqual([d.data.kept, there('s1', 'uno/hello.asm'), (await P.readProject('s1')).board], ['fpga', true, 'basys2']);
  await fails('set_design_properties', { project: 's1', mode: 'circuit' }, 'going down to a circuit loses, in \'s1\': its board, basys2; its constraints file fpga/uart.ucf (it stays on the disk); its HDL and C sources no drawing makes leave the project (they stay on the disk): fpga/uart_rx.vhd, fpga/uart_tx.vhd, fpga/debounce.vhd, fpga/sevenseg.vhd, fpga/uart.vhd; its implementation, emulation and programming; its board\'s part on its bench bench.circ.json (F1), and its wires\' ends there. Give confirm true to do it (nothing is deleted from the disk).');
  const c = await ok('set_design_properties', { project: 's1', mode: 'circuit', confirm: true });
  assert.equal(lines(c.text)[0], 's1: a circuit now (nothing deleted: what left the project stays on the disk).');
  const pj = await P.readProject('s1');
  assert.deepEqual([pj.profile, pj.board, pj.constraints, pj.files.length, there('s1', 'fpga/uart.vhd'), there('s1', 'fpga/uart.ucf')], ['logic', null, null, 0, true, true]);
});

// (#7301: with device folders the PS program, ps/main.c at the root, outside zybo_z7/, moved into it going to System)
test('#6265 #7301 regression: a Zybo Z7 single device project\'s PS program follows set_design_properties mode: into the node\'s folder going to System (check_system finds it), back to ps/ going to Board', MODE_GONE, async () => {
  await ok('new_project', { name: 'zps', board: 'zybo-z7' });
  await ok('new_source', { project: 'zps', type: 'module', name: 'top', ports: [{ name: 'a' }, { name: 'y', dir: 'out' }] });
  await ok('set_top', { project: 'zps', top: 'top' });
  // (its PS program at the project's root, as a Silinx of before left it: New Source puts it in its device's folder, #7341)
  const { boardPsStarter } = await import('../core/zynq-ps.js');
  await ok('write_file', { project: 'zps', path: 'ps/main.c', text: boardPsStarter({ board: 'zybo-z7' }) });
  await P.updateProject('zps', (pj) => ({ ...pj, ps: 'ps/main.c' }));
  assert.equal((await P.readProject('zps')).ps, 'ps/main.c');
  assert.ok(there('zps', 'zybo_z7/src/top.vhd'), 'its HDL in its device\'s folder');
  const up = await ok('set_design_properties', { project: 'zps', mode: 'system' });
  assert.ok(lines(up.text).includes('  its board the System\'s first node, zybo_z7 (zybo-z7)'), up.text);
  assert.ok(lines(up.text).includes('  its files moved into the node\'s folder, zybo_z7/ (ps)'), up.text);
  assert.deepEqual([there('zps', 'zybo_z7/ps/main.c'), there('zps', 'ps/main.c'), there('zps', 'zybo_z7/src/top.vhd'), (await P.readProject('zps')).ps], [true, false, true, undefined]);
  // (no fpga/ folder, no device's folder nested in another)
  assert.deepEqual([there('zps', 'fpga'), there('zps', 'zybo_z7/zybo_z7')], [false, false]);
  const chk = await ok('check_drawing', { project: 'zps', file: BENCH });
  assert.ok(lines(chk.text).some(l => /its PS's program zybo_z7\/ps\/main\.c: the Cortex-A9/.test(l)), chk.text);
  assert.deepEqual(lines(chk.text).filter(l => /^ERROR/.test(l)), []);
  const down = await ok('set_design_properties', { project: 'zps', mode: 'board', confirm: true });
  assert.ok(lines(down.text).includes('  its PS program moved to ps/ (ps/main.c)'), down.text);
  assert.deepEqual([there('zps', 'ps/main.c'), there('zps', 'zybo_z7/ps/main.c'), (await P.readProject('zps')).ps], [true, false, 'ps/main.c']);
});

test('#6264 regression: blinky Board → Circuit: its top, a module that left with its HDL, becomes the view\'s one root (the ASM chart\'s speed_ctrl), said; Check Syntax then finds it; its test bench said kept', async () => {
  await ok('new_project_from_example', { example: 'blinky-fpga', name: 'b6264' });
  const r = await ok('set_design_properties', { project: 'b6264', mode: 'circuit', confirm: true });
  assert.deepEqual(lines(r.text).filter(l => /^(INFO|WARNING: lost: the unit)/.test(l)), [
    'WARNING: lost: the unit under test of its HDL test bench basys2/sim/tb_top.vhd, when it is one of these sources (the test bench stays: give it another, Test Bench Wizard)',
    'INFO: The top-level module \'top\' is no longer in the project: the top is now \'speed_ctrl\' (another one: set_top).']);
  const pj = await P.readProject('b6264');
  assert.deepEqual([pj.top, pj.simTop], ['speed_ctrl', 'tb_top']);
  const chk = await ok('check_syntax', { project: 'b6264' });
  assert.deepEqual(lines(chk.text).filter(l => /^(ERROR|WARNING)/.test(l)), []);
  // (going up, nothing left the project: no top looked for)
  const up = await ok('set_design_properties', { project: 'b6264', mode: 'board', board: 'basys2' });
  assert.deepEqual(lines(up.text).filter(l => /^INFO/.test(l)), []);
});

test('#6268 regression: a Circuit project given a board, by mode board or by board alone: one result, the interface\'s (its constraints written from the board\'s pins)', async () => {
  const results = [];
  for (const [p, args] of [['tc1', { mode: 'board', board: 'basys2' }], ['tc2', { board: 'basys2' }]]) {
    await ok('new_project_from_example', { name: p, example: 'traffic-circuit' });
    const r = await ok('set_design_properties', { project: p, ...args });
    const pj = await P.readProject(p);
    results.push({ text: lines(r.text).map(l => l.replace(p, 'P')), data: { ...r.data, project: null, untrusted: null }, pj: { ...pj, name: null }, ucf: fs.readFileSync(path.join(P.projectDir(p), 'basys2/constraints/top.ucf'), 'utf8') });
  }
  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(results[0].text, ['P: a single device now (nothing lost).', '  its board basys2', '  its board placed on its bench bench.circ.json', '  its files moved into its device\'s folder, basys2/ (sim, src)', '  its constraints file basys2/constraints/top.ucf, to be written']);   // (its device's folder, #7316)
  assert.deepEqual([results[0].pj.profile, results[0].pj.board, results[0].pj.constraints], ['fpga', 'basys2', 'basys2/constraints/top.ucf']);
  // (a device, a synthesis tool or a language with it: refused, mode board first, as the interface shows no more on a Circuit project)
  await ok('new_project_from_example', { name: 'tc3', example: 'traffic-circuit' });
  await fails('set_design_properties', { project: 'tc3', board: 'basys2', synth_tool: 'silinx' }, 'synth_tool: the project \'tc3\' is a circuit: give its board first (or place it on its bench, edit_circuit), then it');
  await fails('set_design_properties', { project: 'tc3', part: 'xc3s500e', package: 'fg320', speed: '-4' }, 'part, package, speed: the project \'tc3\' is a circuit: give its board first (or place it on its bench, edit_circuit), then these');
  assert.equal((await ok('project_info', { project: 'tc3' })).data.mode, 'circuit', 'not changed');
});

test('#6266 regression: a System\'s Verilog FPGA node kept going to Board: a Verilog project, said; the next module a .v', MODE_GONE, async () => {
  await ok('new_project', { name: 'sv', start: 'multi' });
  // (its FPGA a board placed on its bench, its language its part's, #6477)
  await ok('edit_circuit', { project: 'sv', path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'f' }, { op: 'set', id: 'F1', lang: 'verilog' }] });
  await ok('new_source', { project: 'sv', type: 'module', name: 'm', node: 'f' });
  const r = await ok('set_design_properties', { project: 'sv', mode: 'board', confirm: true });
  assert.ok(lines(r.text).includes('  its Preferred Language Verilog, the node\'s (Verilog)'), r.text);
  assert.equal((await P.readProject('sv')).preferredLanguage, 'verilog');
  const s = await ok('new_source', { project: 'sv', type: 'module', name: 'm2' });
  assert.match(s.text, /m2\.v\b/);
});
