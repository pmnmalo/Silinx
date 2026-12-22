// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A drawing of the bench refused where its engine cannot run it (#8219 phase 5, core/circuit-live-model.js
// withDrawingModels): it has no HDL file to run it instead. A state diagram with generics, a chip of a drawing with
// parameters, a schematic its engine cannot elaborate: the chip refused, its reason said by Check Circuit (core/circuit-
// kicad-hdl.js checkModels); the same drawing in a device (its HDL file, generatedFile) run by its HDL, as before. And the
// MCP's simulate of a bench with no device and no test bench: its circuit run by Try it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { withDrawingModels } from '../core/circuit-live-model.js';
import { scratchEnv } from './server-helpers.js';

const ROOT = path.join(import.meta.dirname, '..');
const TRAFFIC = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-circuit/src/traffic.fsm.json'), 'utf8'));
const GENERIC = { ...TRAFFIC, generics: [{ name: 'N', type: 'integer', default: 4 }] };
// the HDL's runners, a stand-in: what it was asked to make, said
const hdl = (name) => ({ make: (generics = null) => ({ hdl: name, generics }) });
const drawings = (m, extra = {}) => ({ 'src/traffic.fsm.json': JSON.stringify({ ...m, ...extra }) });

test('#8219 a bench\'s state diagram with generics: refused, its reason; a device\'s, its HDL\'s', () => {
  const bench = withDrawingModels(hdl, drawings(GENERIC));
  assert.deepEqual(bench('traffic'), { reason: 'its generics: a drawing of the bench runs by its own engine, which takes none, and has no HDL (#8219)' });
  const dev = withDrawingModels(hdl, drawings(GENERIC, { generatedFile: 'fpga/traffic.vhd' }));
  assert.deepEqual(dev('traffic').make(), { hdl: 'traffic', generics: null });
  // (the other modules: the HDL's, wherever)
  assert.deepEqual(bench('timer').make(), { hdl: 'timer', generics: null });
});

test('#8219 a chip with parameters of a bench\'s drawing: refused (`params` its reason), its defaults run by its engine; a device\'s, its HDL elaborated with them', () => {
  const bench = withDrawingModels(hdl, drawings(TRAFFIC));
  const r = bench('traffic');
  assert.equal(r.engine, 'fsm');
  assert.equal(r.params, 'its parameters: a drawing of the bench runs by its own engine, which takes none, and has no HDL (#8219)');
  assert.deepEqual(r.make({ N: 2 }), { reason: r.params });
  assert.equal(typeof r.make().run, 'function');
  const dev = withDrawingModels(hdl, drawings(TRAFFIC, { generatedFile: 'fpga/traffic.vhd' }))('traffic');
  assert.equal(dev.params, undefined);
  assert.deepEqual(dev.make({ N: 2 }), { hdl: 'traffic', generics: { N: 2 } });
});

test('#8219 Check Circuit\'s models: an instance with parameters of a bench\'s drawing said, one without not', async () => {
  const { checkModels } = await import('../core/circuit-kicad-hdl.js');
  const runner = withDrawingModels(hdl, drawings(TRAFFIC));
  const def = { kind: 'model', module: 'traffic', kicad: { value: 'traffic' }, pins: [] };
  const said = (parts) => { const w = []; checkModels(parts, () => def, null, { err: (m) => w.push(`ERROR ${m}`), warn: (m) => w.push(m) }, (id) => id, runner); return w; };
  assert.deepEqual(said([{ id: 'U1', type: 'module:traffic', generics: { N: 2 } }, { id: 'U2', type: 'module:traffic' }]),
    ['U1 (traffic): its module traffic cannot run in Try it: its parameters: a drawing of the bench runs by its own engine, which takes none, and has no HDL (#8219)']);
});

// ---- Check Circuit: the refusals said, exactly
let tmp;
before(async () => { tmp = await scratchEnv('silinx-bench-refusals-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#8219 Check Circuit of a bench with a chip of a state diagram with generics: its WARNING, the chip not run', async () => {
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
  await ok('new_project_from_example', { name: 'gen', example: 'traffic-circuit' });
  await ok('write_file', { project: 'gen', path: 'src/seqn.fsm.json', text: JSON.stringify({ ...GENERIC, name: 'seqn' }, null, 2) });
  const e = await ok('edit_circuit', { project: 'gen', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:seqn', at: [400, 400] }] });
  // (U1 the crossing, U2 the 7474 of its tick, #9276)
  const W = 'U3 (seqn): its module seqn cannot run in Try it: its generics: a drawing of the bench runs by its own engine, which takes none, and has no HDL (#8219)';
  assert.deepEqual(e.content[0].text.split('\n'), ['U3 (module:seqn) added', `WARNING: ${W}`, 'Process "Check Circuit" of bench.circ.json completed successfully with 1 warning(s).']);
  const c = await ok('check_drawing', { project: 'gen', file: 'bench.circ.json' });
  assert.deepEqual([c.structuredContent.errors, c.structuredContent.warnings.map((w) => w.message)], [[], [W]]);
  // (no HDL file made for it: the bench has none)
  const P = await import('../server/projects.js');
  assert.deepEqual((await P.fileTree('gen')).filter((f) => /seqn/.test(f)), ['src/seqn.fsm.json']);
});

test('#8219 simulate of a bench with no device and no test bench: its circuit run by Try it for the time; an HDL test bench\'s options refused', async () => {
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  await call('new_project_from_example', { name: 'tc', example: 'traffic-circuit' });
  const r = await call('simulate', { project: 'tc', time_ns: 2000000 });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(r.content[0].text.split('\n'), [
    'The bench has no HDL test bench: its circuit run by Try it for 2000000 ns, its inputs as they are (#8219).',
    'bench.circ.json from time 0, 1 step(s):',
    // (10 ns more to settle with the 7474, #9276)
    'start: t = 20 ns; LEDs phase[0]=0 phase[1]=0 phase[2]=0 car_r=0 car_y=0 car_g=1 walk_r=1 walk_g=0',
    'step 0: inputs clk=0 rst=0 tick=0 req=0 night=0; t = 2000020 ns; LEDs phase[0]=0 phase[1]=0 phase[2]=0 car_r=0 car_y=0 car_g=1 walk_r=1 walk_g=0',
  ]);
  const bad = await call('simulate', { project: 'tc', signals: ['car_g'] });
  assert.deepEqual([bad.isError, bad.content[0].text], [true, 'simulate: signals: an HDL test bench\'s; the project\'s bench has none, it is simulated by Try it (#8219): time_ns alone']);
});
