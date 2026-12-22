// The MCP server's part_info (server/mcp-part-info.js, #8289): a circuit part's datasheet as the Part Info dialog shows it
// (test/ui/part-info.test.js), through core/part-datasheet.js: a 74-series IC's by its type, a board's chip and wiring, a
// part of a project's circuit by its label, a chip's; its errors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-part-info-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { partDatasheet, datasheetLines } = await import('../core/part-datasheet.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };

test('part_info 7400: the datasheet core/part-datasheet.js makes, as text and data', async () => {
  const r = await ok('part_info', { type: '7400' });
  assert.equal(r.text, datasheetLines(partDatasheet('7400')).join('\n'));
  assert.equal(r.data.chip, 'SN74LS00');
  assert.deepEqual(r.data.table.rows.map((x) => x.out), [1, 1, 1, 0]);
  assert.match(r.text, /^Truth table \(gate 1\):$/m);
  assert.match(r.text, /^ {2}14 +VCC +supply \+5 V$/m);
});

test('part_info 4504: its two supplies (#9236)', async () => {
  const r = await ok('part_info', { type: '4504' });
  assert.match(r.data.note, /^Two supplies: VCC \(pin 1\) for its inputs' level, VDD \(pin 16\) for its outputs'/);
  assert.ok(r.text.split('\n').includes(r.data.note));
});

test('part_info fpga-nexys2: its chip and Show inside\'s wiring', async () => {
  const r = await ok('part_info', { type: 'fpga-nexys2' });
  assert.match(r.data.board.device, /^XC3S(500|1200)E$/);
  assert.ok(r.data.board.wiring.length > 20);
  assert.match(r.text, /its pins wired to the board \(Show inside\):/);
  assert.match(r.text, /^Datasheets:$/m);
});

test('part_info of a part of a project\'s circuit, by its label', async () => {
  await ok('new_project', { name: 'bench', start: 'circuit' });
  await ok('write_file', { project: 'bench', path: 'logic.circ.json', text: JSON.stringify({ format: 'silinx-circuit', version: 1, parts: [{ id: 'p1', type: '7408', label: 'U1', at: [10, 10] }], wires: [] }) });
  const r = await ok('part_info', { project: 'bench', path: 'logic.circ.json', part: 'U1' });
  assert.equal(r.data.type, '7408');
  assert.equal(r.data.logic[0], '1Y = AND(1A, 1B)');
  await fails('part_info', { project: 'bench', path: 'logic.circ.json', part: 'U9' }, 'no part \'U9\' in logic.circ.json: one of U1');
});

test('part_info\'s errors', async () => {
  await fails('part_info', {}, 'type, or path and part: one of them');
  await fails('part_info', { type: '7400', part: 'U1' }, 'type, or path and part: one of them');
  await fails('part_info', { part: 'U1' }, 'part: with project and path (its circuit)');
  await fails('part_info', { type: 'nope' }, 'no part \'nope\' (circuit_parts lists them)');
});
