// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// set_process_properties' bench nodes (#8617, the maintainer's choice: the MCP refuses as the interface does): try_nodes
// (Try it Properties) and simulation.nodes (Simulation Properties) given [] are refused with the dialogs' own message,
// core/bench-alone.js runRefusal's "no device of X is chosen to run", nothing written; null runs every device (the saved
// selection removed); omitted, the selection stays as it was; a node the bench has not: refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-run-nodes-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { runRefusal } = await import('../core/bench-alone.js');
let id = 0;
async function call(args) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: 'set_process_properties', arguments: { project: 'Two', ...args } } })).result;
  return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent };
}
const system = async () => (await P.readProject('Two')).system || {};

test('#8617 try_nodes and simulation.nodes: [] refused as the dialogs refuse no device ticked; null every node; omitted unchanged', async () => {
  const made = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: 'new_project_from_example', arguments: { example: 'uart-two-fpga', name: 'Two' } } })).result;
  assert.ok(!made.isError, made.content[0].text);
  // (the dialogs' refusal, the same function's)
  const none = 'no device of uart_two_fpga is chosen to run';
  assert.equal(runRefusal({ name: 'uart_two_fpga', nodes: [{ id: 'sender', kind: 'fpga' }] }, []), none);

  // a choice of nodes kept
  let r = await call({ try_nodes: ['sender'] });
  assert.deepEqual([r.isError, r.text, r.data.tryNodes], [false, 'Two: The bench\'s Try it runs sender.', ['sender']]);
  r = await call({ simulation: { nodes: ['receiver'] } });
  assert.deepEqual([r.isError, r.text, r.data.simulation.nodes], [false, 'Two: Simulate Bench runs receiver for 100 ms.', ['receiver']]);
  assert.deepEqual(await system(), { emulate: { nodes: ['sender'] }, simulate: { nodes: ['receiver'] } });

  // []: refused, the dialogs' message, nothing written
  assert.deepEqual([await call({ try_nodes: [] })].map((x) => [x.isError, x.text]), [[true, `set_process_properties: try_nodes: ${none}`]]);
  assert.deepEqual([await call({ simulation: { nodes: [] } })].map((x) => [x.isError, x.text]), [[true, `set_process_properties: simulation: ${none}`]]);
  assert.deepEqual(await system(), { emulate: { nodes: ['sender'] }, simulate: { nodes: ['receiver'] } });

  // omitted: the choice stays (the run time changed alone)
  r = await call({ simulation: { ms: 7 } });
  assert.deepEqual([r.isError, r.text], [false, 'Two: Simulate Bench runs receiver for 7 ms.']);
  assert.deepEqual(await system(), { emulate: { nodes: ['sender'] }, simulate: { nodes: ['receiver'], ms: 7 } });

  // null: every node, the saved choice removed
  r = await call({ try_nodes: null });
  assert.deepEqual([r.isError, r.text, r.data.tryNodes], [false, 'Two: The bench\'s Try it runs every device.', ['sender', 'receiver']]);
  r = await call({ simulation: { nodes: null } });
  assert.deepEqual([r.isError, r.text, r.data.simulation.nodes], [false, 'Two: Simulate Bench runs every device for 7 ms.', ['sender', 'receiver']]);
  assert.deepEqual(await system(), { simulate: { ms: 7 } });

  // a node the bench has not
  assert.equal((await call({ try_nodes: ['fpga1'] })).text, 'set_process_properties: try_nodes: fpga1: no such device to run in uart_two_fpga (its devices: sender, receiver)');
  // (the schema says so)
  const t = (await import('../server/mcp.js')).TOOLS.find((x) => x.name === 'set_process_properties');
  assert.deepEqual(t.inputSchema.properties.try_nodes.type, ['array', 'null']);
  assert.match(t.inputSchema.properties.try_nodes.description, /null: all; \[\] refused/);
  assert.match(t.inputSchema.properties.simulation.description, /nodes \(null: all; \[\] refused\)/);
});
