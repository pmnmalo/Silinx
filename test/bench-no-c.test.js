// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A C / C++ source's module is no chip of a bench nor of a circuit (#7194, the project model #7189's Compatibility: it runs
// in a microcontroller, or in an FPGA through HLS): moduleParts leaves it out, said (core/circuit-modules.js C_ON_BENCH);
// the MCP's edit_circuit refuses to add it with the same words; the HDL and drawings' modules stay parts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { moduleParts, C_ON_BENCH } from '../core/circuit-modules.js';
import { BENCH_PATH } from '../core/system-doc.js';
import { scratchEnv } from './server-helpers.js';

test('#7194 moduleParts: a C / C++ source\'s module left out, said; an HDL module a part', () => {
  const port = (name, dir) => ({ name, dir, width: 1 });
  const r = moduleParts({ isqrt: { name: 'isqrt', file: 'src/isqrt.c', ports: [port('a', 'in'), port('y', 'out')] },
    typed: { name: 'typed', file: 'src/typed.cpp', ports: [port('a', 'in'), port('y', 'out')] },
    inv: { name: 'inv', file: 'src/inv.vhd', ports: [port('a', 'in'), port('y', 'out')] } });
  assert.deepEqual(r.defs.map((d) => d.type), ['module:inv']);
  assert.deepEqual(r.skipped, [{ module: 'isqrt', reason: C_ON_BENCH }, { module: 'typed', reason: C_ON_BENCH }]);
});

let tmp, P, handle;
before(async () => { tmp = await scratchEnv('silinx-bench-no-c-'); P = await import('../server/projects.js'); ({ handle } = await import('../server/mcp.js')); });
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, isError: r.isError }; };

test('#7194 the MCP: edit_circuit refuses a C source\'s module on the bench, said as such; nothing written', async () => {
  await P.createProject({ name: 'Isq', template: 'isqrt-fpga' });
  await P.trustProject('Isq');
  const was = await P.readFile('Isq', BENCH_PATH);
  const r = await call('edit_circuit', { project: 'Isq', path: BENCH_PATH, operations: [{ op: 'add', type: 'module:isqrt', at: [40, 40] }] });
  assert.equal(r.isError, true, r.text);
  assert.ok(r.text.startsWith('edit_circuit: operation 0 (add): isqrt (') && r.text.endsWith(`isqrt.c): ${C_ON_BENCH} (nothing written)`), r.text);
  assert.equal(await P.readFile('Isq', BENCH_PATH), was);
});
