// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Whose module a chip added to the bench is (#11308), several places having one of its name: the bench's own, else the Library's; of
// devices alone, refused with their names; one device's alone, that one's, what it instantiates its device's too. The rule
// (core/device-sources.js), the chip's run (core/circuit-live-model.js chipRunner), a drawing's too, and the MCP's edit_circuit
// and circuit_parts. Exact messages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chipNameRefusal, chipSources } from '../core/device-sources.js';
import { chipDrawings, chipRunner } from '../core/circuit-live-model.js';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-chip-place-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { call, ok } = mcpTools(handle);

const IDS = ['aa', 'bb'], BENCH = 'bench.circ.json';
const gate = (op, extra = '') => `module gate(input a, input b${extra}, output y);\n  assign y = a ${op} b;\nendmodule\n`;
const src = (path, text) => ({ path, lang: 'verilog', text });
const AA = src('aa/src/gate.v', gate('&')), BB = src('bb/src/gate.v', gate('|')), OWN = src('src/gate.v', gate('^')), LIB = src('lib/gate.v', gate('~^'));
const says = (mod, ...its) => `'${mod}' is a module of ${its.join(' and of ')}: a chip on the bench could not say whose it is. Rename this one, or move it to the bench (its row's Move to ▸)`;
// the outputs y of the chip of `mod` for a, b = 00, 01, 10, 11
const table = (runner, mod) => { const m = runner(mod).make(); return [['0', '0'], ['0', '1'], ['1', '0'], ['1', '1']].map(([a, b]) => m.run({ a, b }).y).join(''); };

test('#11308 a chip of a module of several devices is refused, naming them; the bench\'s, the Library\'s, one device\'s or no module: not', () => {
  const why = (type, sources, path = BENCH, ids = IDS) => chipNameRefusal(type, path, sources, ids);
  assert.equal(why('module:gate', [AA, BB]), says('gate', 'aa', 'bb'));
  assert.equal(why('module:gate', [BB, AA]), says('gate', 'aa', 'bb'));
  assert.equal(why('MODULE:GATE', [AA, BB], 'lib/box.circ.json'), says('GATE', 'aa', 'bb'));
  for (const sources of [[AA, BB, OWN], [AA, BB, LIB], [AA], [AA, OWN], [OWN], []]) assert.equal(why('module:gate', sources), null, sources.map((s) => s.path).join());
  for (const type of ['7400', 'fpga-basys2', null]) assert.equal(why(type, [AA, BB]), null, String(type));
  // (no devices with folders; a device's own circuit)
  assert.equal(why('module:gate', [AA, BB], BENCH, []), null);
  assert.equal(why('module:gate', [AA, BB], 'aa/c.circ.json'), null);
});

test('#11308 a chip runs the bench\'s module, else the Library\'s, whatever is read last', () => {
  const run = (...hdl) => table(chipRunner({ hdl, ids: IDS }), 'gate');
  for (const [mine, want] of [[OWN, '0110'], [LIB, '1001']]) for (const hdl of [[mine, AA, BB], [AA, mine, BB], [AA, BB, mine]]) assert.equal(run(...hdl), want, hdl.map((s) => s.path).join());
  assert.equal(run(LIB, OWN, AA), '0110');
  assert.equal(run(AA), '0001');
  const all = [AA, src('bb/src/other.v', gate('|').replace('gate', 'other'))];
  assert.equal(chipSources(all, IDS), all, 'no name in two places: as they are');
});

test('#11308 a chip of one device\'s module: what it instantiates is that device\'s', () => {
  const box = (d) => src(`${d}/src/box${d}.v`, `module box${d}(input a, input b, output y);\n  gate u (.a(a), .b(b), .y(y));\nendmodule\n`);
  const runner = chipRunner({ hdl: [AA, box('aa'), BB, box('bb'), OWN], ids: IDS });
  assert.deepEqual([table(runner, 'boxaa'), table(runner, 'boxbb'), table(runner, 'gate')], ['0001', '0111', '0110']);
});

test('#11308 a device\'s drawing does not run the bench\'s chip of its name', () => {
  const d = (name) => JSON.stringify({ name }), drawings = { 'aa/src/gate.fsm.json': d('gate'), 'src/seq.fsm.json': d('seq'), 'aa/src/only.fsm.json': d('only'), 'src/bad.fsm.json': '{' };
  assert.deepEqual(Object.keys(chipDrawings(drawings, chipSources([AA, OWN], IDS), IDS)), ['src/seq.fsm.json', 'aa/src/only.fsm.json', 'src/bad.fsm.json']);
  assert.deepEqual(Object.keys(chipDrawings({ 'src/gate.fsm.json': d('gate'), 'aa/src/gate.fsm.json': d('gate') }, chipSources([AA, OWN], IDS), IDS)), ['src/gate.fsm.json']);
});

test('#11308 edit_circuit: a chip of two devices\' module refused, nothing written; the Library\'s then, and the bench\'s, with its own pins', async () => {
  await ok('new_project', { name: 'c', start: 'multi' });
  await ok('edit_circuit', { project: 'c', path: BENCH, operations: IDS.map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  const write = (path, text) => ok('write_file', { project: 'c', path, text });
  await write('aa/src/gate.v', gate('&')); await write('bb/src/gate.v', gate('|'));
  await write('bb/src/only.v', gate('|').replace('gate', 'only'));
  const add = { project: 'c', path: BENCH, operations: [{ op: 'add', type: 'module:gate', at: [0, 200] }] }, bench = () => P.readFile('c', BENCH);
  const had = await bench(), r = await call('edit_circuit', add);
  assert.deepEqual([r.isError, r.text], [true, `edit_circuit: operation 0 (add): ${says('gate', 'aa', 'bb')} (nothing written)`]);
  assert.equal(await bench(), had);
  // (a name of one device: a chip of it, as before)
  await ok('edit_circuit', { ...add, operations: [{ op: 'add', type: 'module:only', at: [0, 300] }] });
  // the part listed is the Library's, then the bench's: its file and its pins
  const part = async () => { const p = (await ok('circuit_parts', { project: 'c', type: 'module:gate' })).data.parts[0]; return [p.file, p.pins.map((q) => q.name).sort()]; };
  await write('lib/gate.v', gate('^', ', input l'));
  assert.deepEqual(await part(), ['lib/gate.v', ['a', 'b', 'l', 'y']]);
  await ok('edit_circuit', add);
  await write('src/gate.v', gate('^', ', input o'));
  assert.deepEqual(await part(), ['src/gate.v', ['a', 'b', 'o', 'y']]);
  await ok('edit_circuit', { ...add, operations: [{ op: 'add', type: 'module:gate', at: [0, 400] }] });
  assert.equal(JSON.parse(await bench()).parts.filter((p) => p.type === 'module:gate').length, 2);
});
