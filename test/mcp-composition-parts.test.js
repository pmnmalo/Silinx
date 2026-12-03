// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's circuit_parts on a schematic's palette blocks (#7052): traffic-circuit's counter block listed as CNT2 (the
// palette's symbol, its module crossing_cnt placed), its composition's levels INC2 and HA as parts of their own; a
// circuit of the half adder level checked with no warnings and simulated: its truth table.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { chipCircuit } from '../core/chip-bench.js';
import { normalizeCircuit } from '../core/circuit.js';
import { moduleParts } from '../core/circuit-modules.js';
import { setModuleParts } from '../core/circuit-parts.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-composition-parts-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

test('#7052 circuit_parts: the block CNT2, its levels INC2 and HA', async () => {
  await ok('new_project_from_example', { example: 'traffic-circuit', name: 'T', start: 'circuit' });
  const r = await ok('circuit_parts', { project: 'T' });
  const line = (t) => r.text.split('\n').find((l) => l.startsWith(`${t}:`));
  assert.equal(line('module:crossing_cnt'), 'module:crossing_cnt: CNT2 [the palette\'s symbol, the project\'s module crossing_cnt, src/crossing.vhd]; pins 1 ce in, 2 c in, 3 r in, 5 q[0] out, 6 q[1] out');
  assert.equal(line('module:inc2'), 'module:inc2: INC2 [a level of the CNT2 symbol\'s composition]; pins 1 A[1] in, 2 A[0] in, 3 CI in, 4 CO out, 5 S[0] out, 6 S[1] out');
  assert.equal(line('module:ha'), 'module:ha: HA [a level of the CNT2 symbol\'s composition]; pins 1 A in, 2 CI in, 3 CO out, 4 S out');
  const ha = r.data.parts.find((p) => p.type === 'module:ha');
  assert.deepEqual([ha.title, ha.module, ha.level, ha.file], ['HA', 'HA', 'CNT2', undefined]);
  assert.deepEqual(r.data.parts.find((p) => p.type === 'module:crossing_cnt').symbol, 'CNT2');
  // (the project's modules first, the levels after them)
  assert.deepEqual(r.data.parts.filter((p) => /^module:/.test(p.type)).map((p) => p.title), ['crossing', 'CNT2', 'lamps', 'traffic', 'INC2', 'HA']);
});

test('#7052 a circuit of the half adder level: checked with no warnings, simulated, its truth table', async () => {
  // (the circuit drawn here as the editor would: the project's parts known to place it)
  const srcs = Object.fromEntries((await P.readSources('T')).map((s) => [s.path, s.text]));
  setModuleParts(moduleParts(await (await import('../core/drawing-sync.js')).projectModules(P, 'T'), { sources: srcs }).defs);
  const ports = [{ name: 'A', dir: 'in' }, { name: 'CI', dir: 'in' }, { name: 'S', dir: 'out' }, { name: 'CO', dir: 'out' }];
  const c = chipCircuit({ id: 'U1', type: 'module:ha', x: 0, y: 0 }, ports, { A: 'A', CI: 'CI', S: 'S', CO: 'CO' });
  assert.deepEqual(c.unwired, []);
  await ok('write_file', { project: 'T', path: 'src/hat.circ.json', text: JSON.stringify(normalizeCircuit({ name: 'hat', lang: 'vhdl', parts: c.parts, wires: c.wires }), null, 2) });
  const k = await ok('check_drawing', { project: 'T', file: 'src/hat.circ.json' });
  assert.equal(k.text, 'Process "Check Circuit" of hat.circ.json completed successfully.');
  const s = await ok('simulate_drawing', { project: 'T', file: 'src/hat.circ.json', cycles: [{ A: 0, CI: 0 }, { A: 1 }, { CI: 1 }, { A: 0 }] });
  assert.deepEqual(s.text.split('\n').filter((l) => /^step /.test(l)).map((l) => /LEDs (.*)$/.exec(l)[1]), ['S=0 CO=0', 'S=1 CO=0', 'S=0 CO=1', 'S=1 CO=0']);
});
