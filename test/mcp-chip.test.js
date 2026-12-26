// The MCP server's check_chip (#11127, server/mcp-chip.js): a project's module checked for a chip as the interface's Check for a
// Chip: refused, accepted with a warning, its reset found or asked for; Check Syntax's errors first; the refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { mcpTools } from './mcp-tools.js';

let tmp;
const { handle } = await import('../server/mcp.js');
const { call, ok } = mcpTools(handle, { data: unlabelled });
const said = r => r.text.split('\n').filter(l => /^(ERROR|WARNING|The reset|Process)/.test(l));

const CNT = `module cnt (input clk, input rst, output reg [3:0] q = 0, output reg t = 0);
  always @(posedge clk) begin
    if (rst) q <= 0; else q <= q + 1'b1;
    t <= ~t;
  end
endmodule
`;
const FILE = 'xc3s250e/src/cnt.v';
before(async () => {
  tmp = await scratchEnv('silinx-mcp-chip-');
  await ok('new_project', { name: 'c' });
  await ok('write_file', { project: 'c', path: FILE, text: CNT });
  await ok('set_top', { project: 'c', top: 'cnt' });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#11127 check_chip: a register the reset leaves out, with its file and line; the design as it should be', async () => {
  const why = 'Register <t> has a known value at the start of the simulation, and an unknown one on a chip: the reset rst does not set it.';
  let r = await ok('check_chip', { project: 'c' });
  assert.deepEqual([r.data.ok, r.data.module, r.data.errors.map(d => [d.file, d.line, d.message]), r.data.warnings, r.data.notes, r.data.reset],
    [false, 'cnt', [[FILE, 1, why]], [], ['The reset is rst, active high.'], { port: 'rst', active: 'high' }]);
  assert.deepEqual(said(r).slice(-2), ['The reset is rst, active high.', 'Process "Check for a Chip" of <cnt> failed (1 error(s), 0 warning(s)).']);
  assert.ok(r.text.includes(why));
  await ok('write_file', { project: 'c', path: FILE, text: CNT.replace('    t <= ~t;', '    if (rst) t <= 0; else t <= ~t;') });
  r = await ok('check_chip', { project: 'c', module: 'cnt', reset: 'rst', active: 'high' });
  assert.deepEqual([r.data.ok, r.data.errors, r.data.warnings], [true, [], []]);
  assert.deepEqual(said(r), ['The reset is rst, active high.', 'Process "Check for a Chip" of <cnt> completed successfully.']);
});

test('#11127 check_chip: a wrong reset, a level with no reset, and a design with a syntax error', async () => {
  let r = await call('check_chip', { project: 'c', reset: 'nope' });
  assert.deepEqual([r.isError, r.text.includes("reset: the design has no one-bit input 'nope'")], [true, true], r.text);
  r = await call('check_chip', { project: 'c', active: 'low' });
  assert.deepEqual([r.isError, r.text.includes('active: the level of a reset (give reset)')], [true, true], r.text);
  await ok('write_file', { project: 'c', path: FILE, text: CNT.replace('t <= ~t;', 't <= nothing;') });
  r = await ok('check_chip', { project: 'c' });
  assert.equal(r.data.ok, false);
  assert.ok(r.data.errors.length && r.data.errors.every(d => d.file === FILE));
  assert.deepEqual(r.data.notes, []);
});
