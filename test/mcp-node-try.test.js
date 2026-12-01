// The MCP's try_routine on a bench's node (#6651, as the Design pane's node row's Try it): node alone, its program's
// file found (uart-avr's Uno: its hello.asm), a routine called; node and a file of another node refused; an FPGA node's
// Try it its drawing's (simulate_drawing, said), an HDL top's refused; a node that is not the project's; neither file
// nor node.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-node-try-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6651 try_routine node: a bench node\'s program tried; its refusals', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  await call('tool_sets', { enable: ['verify'] });
  const made = await call('new_project_from_example', { example: 'uart-avr', name: 'nt' });
  assert.equal(made.isError, false, made.content[0].text);
  await P.writeFile('nt', 'uno/hello.asm', ['main: rjmp main', 'inc2: inc r24', 'inc r24', 'ret'].join('\n'));
  const r = await call('try_routine', { project: 'nt', node: 'uno', routine: 'inc2', registers: { r24: 5 } });
  assert.equal(r.isError, false, r.content[0].text);
  assert.equal(r.content[0].text.split('\n')[1], 'Registers changed: r24 0x05 → 0x07.');
  assert.deepEqual([r.structuredContent.node, r.structuredContent.file], ['uno', 'uno/hello.asm']);
  // (its file and its node both: the same node's)
  assert.equal((await call('try_routine', { project: 'nt', node: 'uno', file: 'uno/hello.asm', routine: 'inc2' })).isError, false);
  const err = async (args) => { const x = await call('try_routine', { project: 'nt', routine: 'inc2', ...args }); assert.equal(x.isError, true); return x.content[0].text; };
  assert.equal(await err({}), 'try_routine: file or node: the program\'s file, or the node whose program is tried');
  assert.equal(await err({ node: 'nope' }), 'try_routine: node: no node \'nope\' in the project \'nt\' (uno, fpga, bench)');
  assert.equal(await err({ node: 'fpga' }), 'try_routine: fpga: its top module uart is no drawing (a schematic, a state diagram, a Petri net, an ASM chart or a circuit): Simulate Node runs it');
  assert.equal(await err({ node: 'bench' }), 'try_routine: node bench: its Try it is its drawing\'s live simulation: simulate_drawing file bench/bench.circ.json');
  assert.equal(await err({ node: 'fpga', file: 'uno/hello.asm' }), 'try_routine: file: uno/hello.asm is node uno\'s, not node fpga\'s');
  // (an FPGA node whose top is a drawing: simulate_drawing's)
  await P.writeFile('nt', 'fpga/uart.sch.json', JSON.stringify({ name: 'uart' }));
  assert.equal(await err({ node: 'fpga' }), 'try_routine: node fpga: its Try it is its drawing\'s live simulation: simulate_drawing file fpga/uart.sch.json');
});
