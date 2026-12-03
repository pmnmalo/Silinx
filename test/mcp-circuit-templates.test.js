// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's edit_circuit template (#7056, as the Circuit editor's Templates…): a breadboard and its supply, a 7-segment
// display's assembly inserted into a circuit of the project and into its bench, below what each holds, said, written,
// checked with no warnings; its parameters followed (a parameter not given its default); a template not known refused,
// nothing written.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-circuit-templates-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const parts = async (p, f) => JSON.parse(await P.readFile(p, f)).parts;

test('#7056 edit_circuit template: a breadboard and its supply, a display\'s assembly, below what the circuit holds; no warnings', async () => {
  await ok('new_project', { name: 'c', start: 'circuit' });
  await ok('new_source', { project: 'c', type: 'circuit', name: 'lab' });
  const before = await parts('c', 'src/lab.circ.json');
  const r = await ok('edit_circuit', { project: 'c', path: 'src/lab.circ.json', operations: [{ op: 'template', template: 'boards', params: { n: 1, size: 'full' } }, { op: 'template', template: 'seg7' }] });
  const lines = r.text.split('\n');
  assert.equal(lines[0], 'Breadboards and a supply: 2 part(s) and 8 wire(s) added (P2, BB2)');
  assert.match(lines[1], /^7-segment display: 15 part\(s\) and 25 wire\(s\) added \(P3, BB3, S1, S2, S3, S4, U1, DS1, R1, R2, R3, R4, R5, R6, R7\)$/);
  assert.ok(!/WARNING|ERROR/.test(r.text), r.text);
  const after = await parts('c', 'src/lab.circ.json');
  assert.equal(after.length, before.length + 17);
  assert.equal(after.find((p) => p.id === 'BB2').type, 'breadboard-full');
  assert.ok(after.find((p) => p.id === 'BB2').y > Math.max(...before.map((p) => p.y)), 'below');
  // (on the bench too: a Circuit project's)
  const b = await ok('edit_circuit', { project: 'c', path: 'bench/bench.circ.json', operations: [{ op: 'template', template: 'gates', params: { chip: '7486' } }] });
  assert.match(b.text, /^Gate test bench: \d+ part\(s\) and \d+ wire\(s\) added/);
  assert.ok((await parts('c', 'bench/bench.circ.json')).some((p) => p.type === '7486'));
  assert.equal((await ok('check_drawing', { project: 'c', file: 'bench/bench.circ.json' })).text, 'Process "Check Circuit" of bench.circ.json completed successfully.');
});

test('#7056 edit_circuit template not known: refused, nothing written', async () => {
  const was = await P.readFile('c', 'src/lab.circ.json');
  const r = await call('edit_circuit', { project: 'c', path: 'src/lab.circ.json', operations: [{ op: 'template', template: 'boards' }, { op: 'template', template: 'robot' }] });
  assert.deepEqual([r.isError, r.text], [true, 'edit_circuit: operation 1 (template): template: one of boards, io, seg7, counter, adder, gates, comparator, decoder, shift, flipflop (nothing written)']);
  assert.equal(await P.readFile('c', 'src/lab.circ.json'), was);
});
