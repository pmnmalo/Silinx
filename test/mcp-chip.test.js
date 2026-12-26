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
const UNRUN = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is port (clk, rst : in std_logic; q : out std_logic); end cnt;
architecture a of cnt is
  type t is array (0 to 1) of std_logic;
  constant k : t := (0 => '1', others => '0');
  signal c : unsigned(7 downto 0) := x"00";
begin
  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= x"00"; else c <= c xor x"01"; end if; end if; end process;
  q <= k(to_integer(c));
end a;
`;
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

test('#11127 check_chip: two resets, a warning naming both; the server answers its other calls while the check runs', async () => {
  await ok('write_file', { project: 'c', path: FILE, text: CNT.replace('input rst,', 'input rst, input clr,').replace('    t <= ~t;', '    if (clr) t <= 0; else t <= ~t;') });
  let r = await ok('check_chip', { project: 'c' });
  assert.deepEqual([r.data.ok, r.data.errors, r.data.warnings.map(d => d.message), r.data.notes, r.data.resets],
    [true, [], ['The design has 2 resets: rst, active high, sets q; clr, active high, sets t. Hold both at power-up; Tiny Tapeout has one reset pin.'], [], [{ port: 'rst', active: 'high', sets: ['q'] }, { port: 'clr', active: 'high', sets: ['t'] }]]);
  // (a slow check: 32 inputs tried as the reset of 16 counters that none resets; refused, or, on a machine that takes
  // over the check's 20 s, not checked, with the warning that says so)
  const slow = `module cnt (input clk, input [31:0] d, output [15:0] y);\n  genvar i;\n  generate for (i = 0; i < 16; i = i + 1) begin : g\n    reg [15:0] c = i;\n    always @(posedge clk) c <= c + d[i % 32] + 1'b1;\n    assign y[i] = c[15];\n  end endgenerate\nendmodule\n`;
  await ok('write_file', { project: 'c', path: FILE, text: slow });
  let done = false;
  const check = ok('check_chip', { project: 'c' }).then(x => { done = true; return x; });
  let answered = 0;
  while (!done && answered < 5) { await ok('read_file', { project: 'c', path: FILE }); if (!done) answered++; await new Promise(res => setTimeout(res, 100)); }
  assert.equal(answered, 5, 'other calls answered before the check ended');
  r = await check;
  assert.equal(r.data.ok, false);
  if (!r.data.checked) assert.deepEqual([r.data.errors, r.data.warnings.map(d => d.message)], [[], ['Whether the reset sets every register was not checked: it takes too long.']]);
  else assert.deepEqual([r.data.errors.length, r.data.errors.every(d => d.message.startsWith('Register <'))], [16, true], r.text);
});

test('#11127 check_chip: a reset not checked to the end is no verdict, and does not read as accepted', async () => {
  // (an index out of its range at nearly every power-up stops the simulation, on any machine)
  await ok('new_project', { name: 'u' });
  await ok('write_file', { project: 'u', path: 'xc3s250e/src/cnt.vhd', text: UNRUN });
  await ok('set_top', { project: 'u', top: 'cnt' });
  const r = await ok('check_chip', { project: 'u' });
  assert.deepEqual([r.data.ok, r.data.checked, r.data.errors, r.data.warnings.length, r.data.notes], [false, false, [], 1, []]);
  assert.match(r.data.warnings[0].message, /^Whether the reset sets every register was not checked: .*\.$/);
  assert.equal(said(r).at(-1), 'Process "Check for a Chip" of <cnt> failed: the reset was not checked to the end, so the design is neither accepted nor refused.');
});
