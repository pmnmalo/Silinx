// The MCP server and the shields (#6321, core/circuit-shields.js): circuit_parts lists the Multi-function Shield and says
// what it holds; edit_circuit places it on a single device project's Arduino Uno (dropped near it: onto it); check_drawing says
// nothing of it on the Uno, and that it is on no board off it; simulate runs the board's program with it, its display,
// its buzzer and its LEDs said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-shield-');
  setBuildChannel('dev');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { error: r.isError, text: r.content[0].text, data: r.structuredContent };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.error, false, r.text); return r; };
const CIRC = 'bench/bench.circ.json';

test('#6321 circuit_parts: the Multi-function Shield, a shield, what it holds and where', async () => {
  const r = await ok('circuit_parts', { type: 'mfs' });
  assert.equal(r.data.parts[0].kind, 'shield');
  assert.match(r.text.split('\n')[0], /^mfs: Multi-function Shield; pins 1 5V pass, 2 GND pass, 3 D3 pass, 4 D4 pass, 5 D7 pass, 6 D8 pass, 7 D10 pass/);
  assert.match(r.text, /LEDs D1–D4 on D13, D12, D11, D10 \(lit at 0\); buttons S1–S3 on A1, A2, A3/);
});

test('#6321 edit_circuit puts the shield on the Uno; check_drawing; simulate runs the program with it', async () => {
  await P.createProject({ name: 'sh', template: 'blinky-arduino' });
  const file = path.join(P.projectDir('sh'), CIRC);
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  const uno = m.parts.find((p) => p.type === 'arduino-uno');
  // (the shield instead of the breadboard's parts: every other part deleted, the shield dropped a step off the Uno)
  const ops = [...m.parts.filter((p) => p !== uno).map((p) => ({ op: 'delete', id: p.id })), ...m.wires.map((w) => ({ op: 'delete', id: w.id })),
    { op: 'add', type: 'mfs', at: [uno.x + 1, uno.y - 1], id: 'SH1' }];
  const put = await ok('edit_circuit', { project: 'sh', path: CIRC, operations: ops });
  assert.doesNotMatch(put.text, /WARNING|ERROR/, put.text);   // (the bench's own circuit check, its editor's Check: edit_circuit's result)
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(after.parts.map((p) => [p.id, p.type, p.x, p.y]), [[uno.id, 'arduino-uno', uno.x, uno.y], ['SH1', 'mfs', uno.x, uno.y]]);
  // (its System checked as Check Bench checks it, #6590: no problem)
  const c = await ok('check_drawing', { project: 'sh', file: CIRC });
  assert.doesNotMatch(c.text, /WARNING|ERROR/, c.text);
  assert.match(c.text, /^Process "Check Bench" of bench\.circ\.json completed successfully\.$/m);
  // (moved off the Uno: on no board, said by the bench's circuit check)
  const off = await ok('edit_circuit', { project: 'sh', path: CIRC, operations: [{ op: 'move', id: 'SH1', at: [uno.x + 40, uno.y] }] });
  assert.match(off.text, /SH1 \(Multi-function Shield\) is on no Arduino Uno: placed on one, its pins are the board's header's/);
  await ok('edit_circuit', { project: 'sh', path: CIRC, operations: [{ op: 'move', id: 'SH1', at: [uno.x, uno.y + 2] }] });
  // (the blinky's program on the Uno: its display blank, its buzzer silent)
  const sys = fs.readdirSync(P.projectDir('sh')).find((f) => f.endsWith('.sys.json'));
  const s = await ok('simulate', { project: 'sh', top: sys, time_ns: 5e6 });
  assert.ok(s.text.split('\n').includes('circuit bench: SH1 shows |    |'), s.text);
  assert.ok(s.text.split('\n').includes('circuit bench: SH1 is silent'), s.text);
});
