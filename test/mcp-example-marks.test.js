// The MCP's word on an FPGA example that shows nothing on a board alone (#9792), New Project's mark by the same rule
// (core/bare-board.js): list_examples with a board, new_project_from_example of the project it makes; its refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-marks-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { EXAMPLE_ORDER } = await import('../core/examples.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const SAID = 'shows nothing on this board alone';
const saidOf = r => r.text.split('\n').filter(l => l.endsWith(`; ${SAID}`)).map(l => l.split(':')[0]);
const markedOf = r => r.data.examples.filter(e => e.showsNothing).map(e => e.name);

test('#9792 list_examples with a board: each FPGA example that shows nothing on it alone marked, none left out; the others\' no mark at all', async () => {
  const plain = await ok('list_examples');
  assert.ok(!plain.text.includes(SAID) && plain.data.examples.every(e => !('showsNothing' in e)));
  for (const [board, want] of [['papilio-one', EXAMPLE_ORDER.filter(n => n !== 'uart-fpga')], ['tangnano1k', ['vga-fpga']], ['tangnano4k', ['vga-fpga']], ['tangprimer25k', ['vga-fpga']], ['tangnano9k', ['vga-fpga']], ['tangnano9k-vga', []], ['nexys2', []]]) {
    const r = await ok('list_examples', { board });
    assert.deepEqual([markedOf(r), saidOf(r)], [want, want], board);
    assert.deepEqual(r.data.examples.map(e => e.name), plain.data.examples.map(e => e.name), board);
    assert.deepEqual(r.data.examples.filter(e => 'showsNothing' in e).map(e => e.name), EXAMPLE_ORDER, board);
  }
});

test('#9792 vga-fpga on the CrossLink-NX Evaluation Board + VGA, whose 12 MHz clock is slower than a pixel\'s: said so, not that parts are missing', async () => {
  const mark = 'no picture: its 12 MHz clock is slower than a pixel\'s', board = 'crosslink-nx-evn-vga';
  const r = await ok('list_examples', { board });
  assert.deepEqual(r.data.examples.filter(e => e.mark).map(e => [e.name, e.mark, e.showsNothing]), [['vga-fpga', mark, true]]);
  assert.ok(r.text.split('\n').some(l => l.startsWith('vga-fpga: ') && l.endsWith(`; ${mark}`)) && !r.text.includes(SAID), r.text);
  const made = await ok('new_project_from_example', { name: 'Slow', example: 'vga-fpga', board });
  assert.deepEqual([made.data.showsNothing, made.data.mark, made.text.includes(` It gives ${mark}.`)], [true, mark, true], made.text);
});

test('#9792 list_examples\' board: an unknown one and a processor board refused', async () => {
  const bad = async board => { const r = await call('list_examples', { board }); assert.equal(r.isError, true, r.text); return r.text; };
  assert.equal(await bad('nothere'), "list_examples: unknown board 'nothere' (list_devices)");
  assert.equal(await bad('pico'), "list_examples: board: an FPGA board, not pico (board_type lists a processor board's examples)");
});

test('#9792 new_project_from_example says it of the project it makes, on that board alone', async () => {
  for (const [name, example, board, nothing] of [['OnPapilio', 'blinky-fpga', 'papilio-one', true], ['On4K', 'blinky-fpga', 'tangnano4k', false], ['On9K', 'blinky-fpga', 'tangnano9k', false], ['Vga9K', 'vga-fpga', 'tangnano9k', true], ['Vga9KV', 'vga-fpga', 'tangnano9k-vga', false]]) {
    const r = await ok('new_project_from_example', { name, example, board });
    assert.deepEqual([r.data.board, r.data.showsNothing, r.text.includes(`It ${SAID}.`)], [board, nothing, nothing], r.text);
  }
  // (no board: its bench has the chip and its parts, nothing to say)
  const none = await ok('new_project_from_example', { name: 'Chip', example: 'blinky-fpga', board: 'none' });
  assert.ok(!('showsNothing' in none.data) && !none.text.includes(SAID), none.text);
});
