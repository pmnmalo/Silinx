// The MCP server's part packages (#6394, server/mcp-parts.js, server/mcp-kicad.js): import_part of a .silinx-part.json
// into a project's parts/ and into the user's library, a library part copied into a project (user_part); export_part
// of one; part_libraries with user: true; new_part and edit_part (changed, removed); circuit_parts and check_drawing
// with a table part; every result holding a package's texts labelled untrusted; what each refuses, with its reason.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp, ex;
const FIX = new URL('./fixtures/parts/maj3.silinx-part.json', import.meta.url);
const TEXT = fs.readFileSync(FIX, 'utf8');
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-parts-'));
  ex = path.join(tmp, 'exchange');
  process.env.SILINX_MCP_FOLDER = ex;
  fs.mkdirSync(ex, { recursive: true });
  fs.writeFileSync(path.join(ex, 'maj3.silinx-part.json'), TEXT);
  fs.writeFileSync(path.join(ex, 'evil.silinx-part.json'), TEXT.replace('"behaviour": {', '"drawing": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" onload=\\"alert(1)\\"/>",\n  "behaviour": {'));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, text) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${text}`); return r; };
const body = (r) => r.text.replace(/\n\[End of untrusted content [\s\S]*$/, '');
// (a circuit of the bench: its HDL made in memory, no HDL file, #8219)
const hdlOf = async (project, file) => (await (await import('../core/drawn-sources.js')).drawnSources(await import('../server/projects.js'), project)).find((s) => s.path === file)?.text ?? '';
const read = (rel) => fs.readFileSync(path.join(tmp, 'ws', 'pp', rel), 'utf8');
const libFile = (id) => path.join(process.env.SILINX_CONFIG_DIR, 'parts', `${id}.silinx-part.json`);
const PKG = JSON.parse(TEXT);

test('#6394 import_part: a package into parts/, written back; replaced only when asked; circuit_parts, edit_circuit and its HDL with it', async () => {
  await ok('new_project', { name: 'pp', start: 'circuit' });   // (a Circuit project: a circuit is no FPGA's source, #8042)
  await ok('new_source', { project: 'pp', type: 'circuit', name: 'pc', language: 'vhdl' });
  const r = await ok('import_part', { project: 'pp', file: 'maj3.silinx-part.json' });
  assert.equal(body(r), 'parts/maj3.silinx-part.json written: MAJ3, Majority of three: a truth table of 3 input(s) and 1 output(s), its delay 20 ns');
  assert.equal(r.data.untrusted.content, 'the part package\'s names and texts');
  assert.deepEqual([r.data.path, r.data.id, r.data.replaced], ['parts/maj3.silinx-part.json', 'maj3', false]);
  assert.equal(read('parts/maj3.silinx-part.json'), TEXT);
  await fails('import_part', { project: 'pp', file: 'maj3.silinx-part.json' }, 'parts/maj3.silinx-part.json: the project has a part maj3 already (replace: true replaces it)');
  assert.match(body(await ok('import_part', { project: 'pp', file: 'maj3.silinx-part.json', replace: true })), /^parts\/maj3\.silinx-part\.json replaced: /);
  // the circuits' parts
  const list = await ok('circuit_parts', { project: 'pp' });
  const p = list.data.parts.find((x) => x.type === 'parts/maj3.silinx-part.json');
  assert.equal(p.kind, 'ic');
  assert.equal(p.kicad.value, 'MAJ3');
  // placed, powered, its HDL made in memory (#8219) with its entity (the table's case), checked
  const T = 'parts/maj3.silinx-part.json';
  const e = await ok('edit_circuit', { project: 'pp', path: 'src/pc.circ.json', operations: [{ op: 'add', type: T, at: [40, 20] }, { op: 'wire', from: 'U1.8', to: 'BB1.tp30' }, { op: 'wire', from: 'U1.4', to: 'BB1.tn29' }] });
  assert.deepEqual(e.text.split('\n'), [`U1 (${T}) added`, 'w5 wired from "U1.8" to "BB1.tp30"', 'w6 wired from "U1.4" to "BB1.tn29"', 'Process "Check Circuit" of pc.circ.json completed successfully.']);
  const pc = await hdlOf('pp', 'src/pc.circ.json');
  assert.match(pc, /^-- Parts {7}: U1 \(MAJ3, by its truth table\)$/m);
  assert.match(pc, /^entity pc_p_maj3 is$/m);
  assert.match(pc, /^ {6}case slv3'\(i_a & i_b & i_c\) is$/m);
});

test('#6394 import_part refuses a hostile package with its reason, nothing written; a package\'s arguments not mixed with KiCad\'s', async () => {
  await fails('import_part', { project: 'pp', file: 'evil.silinx-part.json' }, '"drawing": <svg> has an attribute onload, which a part\'s drawing may not have');
  assert.equal(fs.readdirSync(path.join(tmp, 'ws', 'pp', 'parts')).join(), 'maj3.silinx-part.json');
  fs.writeFileSync(path.join(ex, 'big.silinx-part.json'), ' '.repeat(70000));
  await fails('import_part', { project: 'pp', file: 'big.silinx-part.json' }, 'file: \'big.silinx-part.json\' is over 64 KB');
  await fails('import_part', { project: 'pp', file: '../x.silinx-part.json' }, 'file: \'../x.silinx-part.json\' is outside the exchange folder (SILINX_MCP_FOLDER sets another)');
  await fails('import_part', { project: 'pp', file: 'maj3.silinx-part.json', symbols: {} }, 'file (a .silinx-part.json), user_part, link or catalogue_part: with project, into and replace only');
  await fails('import_part', { project: 'pp', file: 'x.kicad_sym', into: 'library' }, 'into: a part package\'s (.silinx-part.json) only');
  await fails('import_part', { project: 'pp', into: 'project' }, 'file (a .silinx-part.json), user_part, link or catalogue_part: one of them');
  await fails('import_part', { file: 'maj3.silinx-part.json' }, 'project: the name of a project of the workspace (list_projects)');
});

test('#6394 the library: import_part into it, part_libraries user, user_part into a project, export_part, edit_part remove', async () => {
  const r = await ok('import_part', { file: 'maj3.silinx-part.json', into: 'library' });
  assert.equal(body(r), 'maj3 added to your library: MAJ3, Majority of three: a truth table of 3 input(s) and 1 output(s), its delay 20 ns');
  assert.equal(fs.readFileSync(libFile('maj3'), 'utf8'), TEXT);
  await fails('import_part', { project: 'pp', file: 'maj3.silinx-part.json', into: 'library' }, 'project: not with into library (your library is outside the projects)');
  const l = await ok('part_libraries', { user: true });
  assert.equal(body(l), 'maj3: MAJ3, Majority of three [Logic] 1.0 — a truth table of 3 input(s) and 1 output(s), its delay 20 ns (CC-BY-4.0)');
  assert.deepEqual(l.data.parts, [{ id: 'maj3', name: 'Majority of three', number: 'MAJ3', behaviour: 'table', category: 'Logic', licence: 'CC-BY-4.0' }]);
  assert.equal(l.data.untrusted.content, 'the part package\'s names and texts');
  assert.equal(body(await ok('part_libraries', { user: true, query: 'nothing' })), 'No part of your library matches \'nothing\'.');
  await fails('part_libraries', { user: true, catalogue: true }, 'user: alone (no library nor catalogue)');
  // one changed outside Silinx: left out, said
  fs.writeFileSync(libFile('broken'), '{');
  assert.match(body(await ok('part_libraries', { user: true })), /\nWARNING: left out: broken: the part's file is not JSON/);
  fs.rmSync(libFile('broken'));
  // into another project
  await ok('new_project', { name: 'pq' });
  assert.equal(body(await ok('import_part', { project: 'pq', user_part: 'maj3' })), 'parts/maj3.silinx-part.json written: MAJ3, Majority of three: a truth table of 3 input(s) and 1 output(s), its delay 20 ns');
  await fails('import_part', { project: 'pq', user_part: 'nope' }, 'user_part: your library has no part \'nope\' (part_libraries with user: true lists them)');
  // exported: the project's, the library's
  assert.equal(body(await ok('export_part', { file: 'out.silinx-part.json', part: 'maj3', project: 'pq' })), 'out.silinx-part.json written: the part maj3 (MAJ3) of pq');
  assert.equal(fs.readFileSync(path.join(ex, 'out.silinx-part.json'), 'utf8'), TEXT);
  await fails('export_part', { file: 'out.silinx-part.json', part: 'maj3' }, 'file: \'out.silinx-part.json\' is in the exchange folder already (replace: true replaces it)');
  assert.equal(body(await ok('export_part', { file: 'out.silinx-part.json', part: 'maj3', replace: true })), 'out.silinx-part.json written: the part maj3 (MAJ3) of your library');
  await fails('export_part', { file: 'x.silinx-part.json', part: 'nope', project: 'pq' }, 'part: no part package \'nope\' in pq\'s parts/');
  await fails('export_part', { file: 'x.zip', part: 'maj3' }, 'part: a .silinx-part.json\'s or a link\'s only');
  await fails('export_part', { file: 'x.silinx-part.json', part: 'maj3', ics: ['7400'] }, 'file (a .silinx-part.json): with part, project and replace only');
  // removed from the library
  assert.equal(body(await ok('edit_part', { into: 'library', id: 'maj3', remove: true })), 'maj3 removed from your library');
  assert.equal(fs.existsSync(libFile('maj3')), false);
  await fails('edit_part', { into: 'library', id: 'maj3', remove: true }, 'your library has no part maj3');
});

test('#6394 new_part and edit_part: made, changed (its id kept), removed; each refused with its reason', async () => {
  const pkg = { ...PKG, id: 'and2', name: 'AND of two', number: 'AND2', pins: PKG.pins.filter((p) => p.name !== 'C'),
    behaviour: { kind: 'table', delay: 10, inputs: ['A', 'B'], outputs: ['Y'], rows: [['11', '1'], ['0-', '0'], ['-0', '0']] } };
  const r = await ok('new_part', { project: 'pp', package: pkg });
  assert.equal(body(r), 'parts/and2.silinx-part.json written: AND2, AND of two: a truth table of 2 input(s) and 1 output(s), its delay 10 ns');
  assert.equal(r.data.untrusted.content, 'the part package\'s names and texts');
  await fails('new_part', { project: 'pp', package: pkg }, 'parts/and2.silinx-part.json: the project has a part and2 already (edit_part changes it)');
  // (your library's too, #11364)
  await ok('new_part', { into: 'library', package: pkg });
  await fails('new_part', { into: 'library', package: pkg }, 'your library has a part and2 already (edit_part changes it)');
  assert.match(body(await ok('edit_part', { into: 'library', id: 'and2', package: pkg })), /^and2 replaced in your library: /);
  await ok('edit_part', { into: 'library', id: 'and2', remove: true });
  await fails('new_part', { project: 'pp', package: { ...pkg, id: 'x2', onload: 'alert(1)' } }, 'the part has "onload", which a part may not have');
  // changed: its delay, a warning for an input it reads not
  const e = await ok('edit_part', { project: 'pp', id: 'and2', package: { ...pkg, behaviour: { ...pkg.behaviour, delay: 12, rows: [['-1', '1'], ['-0', '0']] } } });
  assert.deepEqual(body(e).split('\n'), ['parts/and2.silinx-part.json replaced: AND2, AND of two: a truth table of 2 input(s) and 1 output(s), its delay 12 ns',
    'WARNING: and2: its table\'s input A is - in every row: no output depends on it']);
  assert.match(read('parts/and2.silinx-part.json'), /"delay": 12/);
  await fails('edit_part', { project: 'pp', id: 'and2', package: { ...pkg, id: 'other' } }, 'package: its id is not \'and2\' (a part keeps its id: new_part makes another)');
  await fails('edit_part', { project: 'pp', id: 'nope', package: pkg }, 'id: no part package \'nope\' in pp\'s parts/ (new_part makes one)');
  await fails('edit_part', { project: 'pp', id: 'and2' }, 'package or remove: one of them');
  await fails('edit_part', { project: 'pp', id: 'and2', package: pkg, remove: true }, 'package or remove: one of them');
  assert.equal(body(await ok('edit_part', { project: 'pp', id: 'and2', remove: true })), 'parts/and2.silinx-part.json removed');
  assert.equal(fs.existsSync(path.join(tmp, 'ws', 'pp', 'parts', 'and2.silinx-part.json')), false);
  // into the library
  assert.equal(body(await ok('new_part', { into: 'library', package: pkg })), 'and2 added to your library: AND2, AND of two: a truth table of 2 input(s) and 1 output(s), its delay 10 ns');
  assert.match(body(await ok('edit_part', { into: 'library', id: 'and2', package: { ...pkg, name: 'AND gate' } })), /^and2 replaced in your library: AND2, AND gate: /);
  await fails('edit_part', { into: 'library', id: 'zzz', package: { ...pkg, id: 'zzz' } }, 'id: your library has no part \'zzz\' (new_part makes one)');
  await fails('new_part', { into: 'elsewhere', package: pkg }, 'into: one of project, library');
});

test('#6394 phase 2: a state machine\'s and a module of HDL\'s package through new_part, run in the circuit\'s HDL; a hostile module refused', async () => {
  const toggle = JSON.parse(fs.readFileSync(new URL('./fixtures/parts/toggle.silinx-part.json', import.meta.url), 'utf8'));
  await ok('new_project', { name: 'ph2', start: 'circuit' });
  assert.equal(body(await ok('new_part', { project: 'ph2', package: toggle })), 'parts/toggle.silinx-part.json written: TGL1, Toggle: a state machine of 2 state(s) and 2 transition(s), its delay 15 ns');
  const src = 'module inv1(input a, output y);\n  assign y = ~a;\nendmodule\n';
  const pins = [{ n: 1, name: 'A', dir: 'in' }, { n: 4, name: 'GND', dir: 'gnd' }, { n: 5, name: 'Y', dir: 'out' }, { n: 8, name: 'VCC', dir: 'vcc' }];
  const inv = { ...toggle, id: 'inv1', name: 'An inverter', number: 'INV1', pins, behaviour: { kind: 'hdl', delay: 8, language: 'verilog', module: 'inv1', source: src } };
  assert.equal(body(await ok('new_part', { project: 'ph2', package: inv })), 'parts/inv1.silinx-part.json written: INV1, An inverter: a Verilog module inv1, its delay 8 ns');
  await fails('new_part', { project: 'ph2', package: { ...inv, id: 'evil', behaviour: { ...inv.behaviour, source: src.replace('assign', 'initial $system("touch /tmp/x");\n  assign') } } },
    '"behaviour.source": its line 2 calls $system: a part\'s module calls no system task but $signed, $unsigned, $clog2, $bits');
  await fails('new_part', { project: 'ph2', package: { ...inv, id: 'evil', behaviour: { ...inv.behaviour, source: src.replace('assign y = ~a;', 'reg r;\n  assign y = r;\n  always @* begin r = 0; if (a) while (1) r = ~r; end') } } },
    'its module inv1 stops with A=1: the simulation\'s time limit was reached in a process that does not wait (in inv1/always_4)');
  assert.equal(fs.existsSync(path.join(tmp, 'ws', 'ph2', 'parts', 'evil.silinx-part.json')), false);
  // placed: the circuit's HDL (made in memory, #8219) holds its module, under the chip's name
  await ok('new_source', { project: 'ph2', type: 'circuit', name: 'c2', language: 'verilog' });
  await ok('edit_circuit', { project: 'ph2', path: 'src/c2.circ.json', operations: [{ op: 'add', type: 'parts/inv1.silinx-part.json', at: [40, 20] }, { op: 'wire', from: 'U1.8', to: 'BB1.tp30' }, { op: 'wire', from: 'U1.4', to: 'BB1.tn29' }] });
  assert.equal(fs.existsSync(path.join(tmp, 'ws', 'ph2', 'src', 'c2.v')), false);
  const v = await hdlOf('ph2', 'src/c2.circ.json');
  assert.match(v, /^module c2_p_inv1_core\(input a, output y\);$/m);
  assert.match(v, /^ {2}assign y = ~a;$/m);
});

test('#6394 phase 3: a package with bits and tests through new_part and into the library; its bits the circuit\'s ports in try_it', async () => {
  const board = { format: 'silinx-part', version: 1, id: 'sw_led', name: 'A switch and its LED', number: 'SWL', footprint: 'PinHeader_1x02_P2.54mm', behaviour: { kind: 'drawn' },
    pins: [{ n: 1, name: 'GND', dir: 'gnd' }, { n: 2, name: 'OUT', dir: 'out' }],
    bits: [{ kind: 'switch', name: 'sw', pin: 'OUT', at: [0, -1] }, { kind: 'led', name: 'on', anode: 'OUT', cathode: 'GND', color: 'red', at: [1, -1] }],
    tests: [{ set: { sw: '1' }, expect: { OUT: '1' } }, { set: { sw: '0' }, expect: { OUT: '1' } }] };
  await ok('new_project', { name: 'ph3', start: 'circuit' });
  assert.deepEqual(body(await ok('new_part', { project: 'ph3', package: board })).split('\n'), ['parts/sw_led.silinx-part.json written: SWL, A switch and its LED: drawn only: not simulated; 1 of its 2 test step(s) fail',
    'WARNING: sw_led: its test step 2: OUT is 0, not 1']);
  assert.equal(body(await ok('edit_part', { project: 'ph3', id: 'sw_led', package: { ...board, tests: [board.tests[0]] } })), 'parts/sw_led.silinx-part.json replaced: SWL, A switch and its LED: drawn only: not simulated; its 1 test step(s) pass');
  assert.equal(body(await ok('new_part', { into: 'library', package: board })).split('\n')[0], 'sw_led added to your library: SWL, A switch and its LED: drawn only: not simulated; 1 of its 2 test step(s) fail');
  await fails('new_part', { project: 'ph3', package: { ...board, id: 'x2', bits: [{ kind: 'switch', name: 'sw', pin: 'GND', at: [0, 0] }] } }, 'bit sw\'s pin GND is gnd, not out: a switch drives it');
  // placed: its switch an input and its LED an output of the circuit, stepped by try_it
  await ok('new_source', { project: 'ph3', type: 'circuit', name: 'c3', language: 'vhdl' });
  const added = await ok('edit_circuit', { project: 'ph3', path: 'src/c3.circ.json', operations: [{ op: 'add', type: 'parts/sw_led.silinx-part.json', at: [40, 20], label: 'm' }] });
  const id = /^(\w+) \(parts\/sw_led/.exec(added.text)[1];
  await ok('edit_circuit', { project: 'ph3', path: 'src/c3.circ.json', operations: [{ op: 'wire', from: `${id}.1`, to: 'BB1.tn29' }] });
  const r = await ok('try_it', { project: 'ph3', file: 'src/c3.circ.json', cycles: [{ m_sw: 1 }, { m_sw: 0 }] });
  assert.deepEqual(r.data.steps.map((x) => [x.inputs.m_sw, x.leds.m_on]), [[1, 1], [0, 0]], 'its switch lights its LED');
});

test('#6503 a text display\'s text in try_it: its line and its data, as the switch changes it', async () => {
  const board = { format: 'silinx-part', version: 1, id: 'sw_text', name: 'A switch and its text', number: 'SWT', footprint: 'PinHeader_1x02_P2.54mm', behaviour: { kind: 'drawn' },
    pins: [{ n: 1, name: 'GND', dir: 'gnd' }, { n: 2, name: 'OUT', dir: 'out' }],
    bits: [{ kind: 'switch', name: 'sw', pin: 'OUT', at: [0, -1] }, { kind: 'text', name: 'st', pins: ['OUT'], texts: { 0: 'CLOSED', 1: 'OPEN' }, at: [1, -1] }] };
  await ok('new_project', { name: 'ph3t', start: 'circuit' });
  await ok('new_part', { project: 'ph3t', package: board });
  await ok('new_source', { project: 'ph3t', type: 'circuit', name: 'ct', language: 'vhdl' });
  const added = await ok('edit_circuit', { project: 'ph3t', path: 'src/ct.circ.json', operations: [{ op: 'add', type: 'parts/sw_text.silinx-part.json', at: [40, 20], label: 'm' }] });
  const id = /^(\w+) \(parts\/sw_text/.exec(added.text)[1];
  const r = await ok('try_it', { project: 'ph3t', file: 'src/ct.circ.json', cycles: [{ m_sw: 1 }, { m_sw: 0 }] });
  assert.deepEqual(r.data.steps.map((x) => x.texts), [{ [`${id}.st`]: 'OPEN' }, { [`${id}.st`]: 'CLOSED' }]);
  assert.match(r.text, new RegExp(`^step 0: inputs m_sw=1; .*; ${id}\\.st "OPEN"$`, 'm'));
});

test('#6504 a serial text display in try_it: the frames its switch sends, bit by bit (after_us), its lines and its data', async () => {
  const term = { format: 'silinx-part', version: 1, id: 'sw_term', name: 'A switch and a serial display', number: 'SWS', footprint: 'PinHeader_1x03_P2.54mm', behaviour: { kind: 'drawn' },
    pins: [{ n: 1, name: 'GND', dir: 'gnd' }, { n: 2, name: 'OUT', dir: 'out' }, { n: 3, name: 'RX', dir: 'in' }],
    bits: [{ kind: 'switch', name: 'sw', pin: 'OUT', at: [0, -1] }, { kind: 'serial', name: 'term', pin: 'RX', baud: 9600, rows: 1, cols: 8, at: [1, -2] }] };
  await ok('new_project', { name: 'ph3s', start: 'circuit' });
  await ok('new_part', { project: 'ph3s', package: term });
  await ok('new_source', { project: 'ph3s', type: 'circuit', name: 'cs', language: 'vhdl' });
  const added = await ok('edit_circuit', { project: 'ph3s', path: 'src/cs.circ.json', operations: [{ op: 'add', type: 'parts/sw_term.silinx-part.json', at: [40, 20], label: 'm' }] });
  const id = /^(\w+) \(parts\/sw_term/.exec(added.text)[1];
  await ok('edit_circuit', { project: 'ph3s', path: 'src/cs.circ.json', operations: [{ op: 'wire', from: `${id}.2`, to: `${id}.3` }] });
  // (each character's frame: its start bit, its eight bits from the least significant, its stop bit; a step a bit, 104 µs
  // at 9600 baud: 0.2 % fast, as a sender may be)
  const bitUs = 104, frame = (c) => [0, ...Array.from({ length: 8 }, (_, k) => (c.charCodeAt(0) >> k) & 1), 1];
  const cycles = [{ m_sw: 1 }, ...[...'Hi'].flatMap(frame).map((v) => ({ after_us: bitUs, m_sw: v })), { after_us: 2 * bitUs }];
  const r = await ok('try_it', { project: 'ph3s', file: 'src/cs.circ.json', cycles });
  assert.deepEqual(r.data.steps.at(-1).serials, { [`${id}.term`]: ['Hi'] });
  assert.deepEqual(r.data.steps[0].serials, { [`${id}.term`]: [''] }, 'nothing received yet');
  assert.match(r.text, new RegExp(`^step ${cycles.length - 1}: inputs m_sw=1; .*; ${id}\\.term \\|Hi\\|$`, 'm'));
});

test('#6504, #6559 a serial display on an Arduino\'s TX in a System: uart-arduino\'s message (BTN0) on it; the project\'s parts read by simulate', { timeout: 120000 }, async () => {
  const term = { format: 'silinx-part', version: 1, id: 'term', name: 'A serial display', number: 'TRM', footprint: 'PinHeader_1x02_P2.54mm', behaviour: { kind: 'drawn' },
    pins: [{ n: 1, name: 'GND', dir: 'gnd' }, { n: 2, name: 'RX', dir: 'in' }], bits: [{ kind: 'serial', name: 'term', pin: 'RX', baud: 9600, rows: 2, cols: 20, at: [0, -2] }] };
  await ok('new_project_from_example', { name: 'ph3sys', example: 'uart-arduino' });
  await ok('new_part', { project: 'ph3sys', package: term });
  const added = await ok('edit_circuit', { project: 'ph3sys', path: 'bench.circ.json', operations: [{ op: 'add', type: 'parts/term.silinx-part.json', at: [60, 60] }] });
  const id = /^(\w+) \(parts\/term/.exec(added.text)[1];
  await ok('edit_circuit', { project: 'ph3sys', path: 'bench.circ.json', operations: [{ op: 'wire', from: `${id}.2`, to: 'A1.17' }] });
  const s = await ok('try_it', { project: 'ph3sys', bench: true, time_ns: 400e6, controls: [{ node: 'bench', control: 'BTN0', on: true, at_ns: 100e6 }, { node: 'bench', control: 'BTN0', on: false, at_ns: 200e6 }] });
  // (its CR LF: the line's start, then a new line, empty)
  assert.ok(s.text.split('\n').includes(`circuit bench: ${id}.term |Hello from Silinx!|||`), s.text);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

test('#6513 a part package\'s potentiometer: its position set by try_it as a sensed value, the wiper\'s volts', async () => {
  const knob = { format: 'silinx-part', version: 1, id: 'knob', name: 'A knob', number: 'KNB', footprint: 'PinHeader_1x03_P2.54mm', behaviour: { kind: 'drawn' },
    pins: [{ n: 1, name: 'VCC', dir: 'vcc' }, { n: 2, name: 'OUT', dir: 'out' }, { n: 3, name: 'GND', dir: 'gnd' }],
    bits: [{ kind: 'pot', name: 'pos', ends: ['GND', 'VCC'], wiper: 'OUT', ohms: 10000, at: [1, -2] }] };
  await ok('new_project', { name: 'ph3p', start: 'circuit' });
  assert.equal(body(await ok('new_part', { project: 'ph3p', package: knob })), 'parts/knob.silinx-part.json written: KNB, A knob: drawn only: not simulated');
  await ok('new_source', { project: 'ph3p', type: 'circuit', name: 'cp', language: 'vhdl' });
  const added = await ok('edit_circuit', { project: 'ph3p', path: 'src/cp.circ.json', operations: [{ op: 'add', type: 'parts/knob.silinx-part.json', at: [40, 20] }, { op: 'add', type: 'voltmeter', at: [50, 20] }] });
  const [id, vm] = [/^(\w+) \(parts\/knob/m.exec(added.text)[1], /^(\w+) \(voltmeter\)/m.exec(added.text)[1]];
  await ok('edit_circuit', { project: 'ph3p', path: 'src/cp.circ.json', operations: [{ op: 'wire', from: `${id}.1`, to: 'BB1.tp30' }, { op: 'wire', from: `${id}.3`, to: 'BB1.tn29' },
    { op: 'wire', from: `${id}.2`, to: `${vm}.1` }, { op: 'wire', from: `${vm}.2`, to: 'BB1.tn28' }] });
  const r = await ok('try_it', { project: 'ph3p', file: 'src/cp.circ.json', cycles: [{ [id]: 0 }, { [id]: 100 }, { [id]: 30 }] });
  assert.deepEqual(r.data.steps.map((x) => Math.round(x.volts[vm] * 10) / 10), [0, 5, 1.5]);
  await fails('try_it', { project: 'ph3p', file: 'src/cp.circ.json', cycles: [{ [id]: 101 }] }, `step 0: ${id} = 101: position (%) from 0 to 100`);
});

test('#6394 phase 5: a part\'s link made by export_part (link), opened by import_part (link) into a project and the library; a hostile one refused', async () => {
  await ok('new_project', { name: 'ph5' });
  await ok('import_part', { project: 'ph5', file: 'maj3.silinx-part.json' });
  const r = await ok('export_part', { part: 'maj3', project: 'ph5', link: true });
  assert.match(r.data.link, /^https:\/\/pmnmalo\.github\.io\/Silinx\/#part=[A-Za-z0-9_-]+$/);
  assert.equal(body(r), `The link of the part maj3 (MAJ3) of ph5: ${r.data.link}`);
  await fails('export_part', { part: 'maj3', link: true, file: 'x.silinx-part.json' }, 'link: no file (the link is the result)');
  await ok('new_project', { name: 'ph5b' });
  assert.equal(body(await ok('import_part', { project: 'ph5b', link: r.data.link })), 'parts/maj3.silinx-part.json written: MAJ3, Majority of three: a truth table of 3 input(s) and 1 output(s), its delay 20 ns');
  assert.equal(fs.readFileSync(path.join(tmp, 'ws', 'ph5b', 'parts', 'maj3.silinx-part.json'), 'utf8'), TEXT);
  assert.match(body(await ok('import_part', { into: 'library', link: r.data.link, replace: true })), /^maj3 (added to|replaced in) your library: /);
  await fails('import_part', { project: 'ph5b', link: '#design=abc' }, 'link: it is not a part\'s link (#part=…)');
  await fails('import_part', { project: 'ph5b', link: r.data.link, file: 'maj3.silinx-part.json' }, 'file (a .silinx-part.json), user_part, link or catalogue_part: one of them');
});
