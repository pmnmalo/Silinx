// A circuit checked before any circuit has been opened or tried (#9844): the circuits' live models (core/circuit-live-model.js)
// are no part of the page's start-up, so whoever checks a circuit brings them; the warning that a module's chip cannot run
// in Try it is theirs. A guided lab's and an exercise's check first in this process, then the MCP server's check_drawing: the
// exact messages. The page's: test/ui/module-parts.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newCircuit } from '../core/circuit.js';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-check-first-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const STOPS = 'module stops (input a, output y);\n  assign y = ~a;\n  initial $finish;\nendmodule\n';
const WARN = 'U1 (stops): its module stops cannot run in Try it: its simulation stopped (finish)';
const circuit = (type) => JSON.stringify({ ...newCircuit('fc', 'verilog', { breadboard: false }), parts: [{ id: 'U1', type, x: 20, y: 20 }], wires: [] });

test('#9844 a circuit\'s check in a guided lab and in an exercise, the first of the process: a module\'s chip that cannot run warned', async () => {
  const { CHECKS } = await import('../core/labs-check.js');
  const run = (warnings) => {
    const files = { 'src/stops.v': STOPS, 'src/fc.circ.json': circuit('module:stops') };
    const io = { project: async () => ({ name: 'F', files: [{ path: 'src/stops.v', lang: 'verilog' }] }), files: async () => Object.keys(files), read: async (f) => files[f],
      sources: async () => [{ path: 'src/stops.v', lang: 'verilog', role: 'design', text: STOPS }] };
    return CHECKS.drawing.run({ check: 'drawing', path: 'src/fc.circ.json', ...(warnings ? { warnings } : {}) }, io);
  };
  assert.deepEqual(await run(), [`a warning of src/fc.circ.json: ${WARN}`]);
  assert.deepEqual(await run([WARN]), []);
});

test('#9844 the MCP server\'s check_drawing with no circuit opened or tried: the same warning', async () => {
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const ok = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r.content[0].text; };
  await ok('new_project', { name: 'F', start: 'circuit' });
  await ok('write_file', { project: 'F', path: 'src/stops.v', text: STOPS });
  await ok('add_to_project', { project: 'F', path: 'src/stops.v' });
  await ok('new_source', { project: 'F', type: 'circuit', name: 'fc', language: 'verilog' });
  await ok('write_file', { project: 'F', path: 'src/fc.circ.json', text: circuit('module:stops') });
  assert.deepEqual((await ok('check_drawing', { project: 'F', file: 'src/fc.circ.json' })).split('\n'),
    [`WARNING: ${WARN}`, 'Process "Check Circuit" of fc.circ.json completed successfully with 1 warning(s).']);
});
