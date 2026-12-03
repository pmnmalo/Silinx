// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Circuit project made from an example (#7044): its bench its top module as a chip on a breadboard, its ports on
// switches, buttons, clocks, LEDs and displays (core/circuit-module-bench.js), the MCP's new_project_from_example (start
// circuit) saying it; Check Circuit with no warnings; simulated, gates' LEDs its truth table (a prime of 4 bits); the
// browser edition's store makes the same bench; a Single device project from the same example its board's bench.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { CIRCUIT_EXAMPLES } from '../core/examples.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-circuit-example-bench-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const BENCH = 'bench/bench.circ.json';
const LINE = {
  'gates-fpga': 'The module gates as a chip on a breadboard, 4 switches, 2 LEDs',
  'breadboard-fpga': 'The module breadboard as a chip on a breadboard, 1 clock, 1 button, 1 switch, 8 LEDs',
  'traffic-circuit': 'The module crossing as a chip on a breadboard, 2 clocks, 1 button, 2 switches, 8 LEDs',
  'blinky-circuit': 'The module knight as a chip on a breadboard, 2 clocks, 1 button, 11 LEDs',
  'stopwatch-circuit': 'The module stopwatch as a chip on a breadboard, 2 clocks, 2 buttons, 1 LED, 2 displays',
  'lock-circuit': 'The module safe as a chip on a breadboard, 2 clocks, 3 buttons, 4 switches, 9 LEDs',
};

test('#7044 new_project_from_example start circuit: each example\'s bench its module on a breadboard, said, checked with no warnings', async () => {
  for (const ex of CIRCUIT_EXAMPLES) {
    const name = `C_${ex}`.replaceAll('-', '_');
    const r = await ok('new_project_from_example', { example: ex, name, start: 'circuit' });
    assert.ok(r.text.includes(`no board. Its bench bench/bench.circ.json: ${LINE[ex].replace(/^The/, 'the')} on its ports.`), r.text);
    const m = JSON.parse(await P.readFile(name, BENCH));
    assert.ok(m.parts.some((p) => /^module:/.test(p.type)), ex);
    const c = await ok('check_drawing', { project: name, file: BENCH });
    assert.equal(c.text, 'Process "Check Circuit" of bench.circ.json completed successfully.', ex);
  }
});

test('#7044 gates-fpga\'s bench simulated: its switches through the module\'s chip to its LEDs, a prime of 4 bits on both', async () => {
  const cycles = [{ 'sw[0]': 0, 'sw[1]': 0, 'sw[2]': 0, 'sw[3]': 0 }, { 'sw[0]': 1 }, { 'sw[1]': 1 }, { 'sw[2]': 1 }, { 'sw[3]': 1 }];
  const s = await ok('simulate_drawing', { project: 'C_gates_fpga', file: BENCH, cycles });
  assert.deepEqual(s.text.split('\n').slice(2).map((l) => /LEDs (.*)$/.exec(l)?.[1]), ['led[0]=0 led[1]=0', 'led[0]=0 led[1]=0', 'led[0]=1 led[1]=1', 'led[0]=1 led[1]=1', 'led[0]=0 led[1]=0']);
  assert.doesNotMatch(s.text, /WARNING/);
});

test('#7044 a Single device project from the same example: its board\'s bench, no module\'s chip', async () => {
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'G_board' });
  const m = JSON.parse(await P.readFile('G_board', BENCH));
  assert.deepEqual(m.parts.map((p) => p.type), ['fpga-basys2']);
});

test('#7044 the browser edition: a Circuit project from an example has the same bench', async () => {
  const store = browserStore(memStorage());
  const dir = path.join(import.meta.dirname, '..', 'examples', 'lock-circuit'), files = {};
  const walk = (p, r) => { for (const x of fs.readdirSync(p, { withFileTypes: true })) { const rr = r ? `${r}/${x.name}` : x.name; if (x.isDirectory()) walk(path.join(p, x.name), rr); else if (rr !== 'silinx.json') files[rr] = fs.readFileSync(path.join(dir, rr), 'utf8'); } };
  walk(dir, '');
  const ops = projectOps(() => store, { 'lock-circuit': { json: JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), files } });
  await ops.create({ name: 'Lk', template: 'lock-circuit', kind: 'design' });
  const b = JSON.parse((await store.load('Lk')).files[BENCH]);
  assert.equal(b.parts.find((p) => /^module:/.test(p.type))?.type, 'module:safe');
  assert.equal(b.parts.filter((p) => p.type === 'led').length, 9);
  assert.deepEqual(JSON.parse(await P.readFile('C_lock_circuit', BENCH)).parts.map((p) => p.type), b.parts.map((p) => p.type), 'the server\'s');
});
