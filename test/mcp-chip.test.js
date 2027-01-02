// The MCP server's check_chip (#11127, server/mcp-chip.js): a project's module checked for a chip as the interface's Check for a
// Chip: refused, accepted with a warning, its reset found or asked for; Check Syntax's errors first; the refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { readZip, textOf } from '../core/zip.js';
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
  const why = 'Register <t> has a known value at the start of the simulation, and an unknown one on a chip: the reset rst does not set it in 40 clock cycles.';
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

test('#11128 export_chip: checked first, an error makes no file; the project\'s files; its arguments', async () => {
  const folder = path.join(tmp, 'xchg-chip'), before = process.env.SILINX_MCP_FOLDER;
  fs.mkdirSync(folder);
  process.env.SILINX_MCP_FOLDER = folder;
  try {
    await ok('new_project', { name: 'x' });
    await ok('write_file', { project: 'x', path: FILE, text: CNT });
    await ok('set_top', { project: 'x', top: 'cnt' });
    const fails = async (args, re) => { const r = await call('export_chip', { project: 'x', path: 'no.zip', ...args }); assert.equal(r.isError, true, r.text); assert.match(r.text, re); assert.deepEqual(fs.readdirSync(folder), []); };
    await fails({}, /no file made: <cnt> cannot be made as a chip\n.*Register <t> has a known value.*the reset rst does not set it in 40 clock cycles\./);
    await ok('write_file', { project: 'x', path: FILE, text: CNT.replace('    t <= ~t;', '    if (rst) t <= 0; else t <= ~t;') });
    await fails({ clock_period: 0 }, /clock_period: the clock period is a number of ns from 1 to 10000/);
    await fails({ module: 'none' }, /none/);
    await fails({ path: 'no.txt' }, /path: 'no\.txt' is not a \.zip/);
    const r = await ok('export_chip', { project: 'x', path: 'cnt.zip', clock_period: 25 });
    assert.deepEqual([r.data.flow, r.data.module, r.data.clock, r.data.files, r.data.warnings], ['librelane', 'cnt', 'clk', ['cnt.v', 'config.json', 'cnt.sdc', 'README.md'], []]);
    assert.match(r.text, /The reset is rst, active high\.\nExported <cnt> of 'x' as a LibreLane project: .*\nLibreLane ends with an error \(setup violations\) when the design does not meet the 25 ns period: give CLOCK_PERIOD a longer one in config\.json\.$/);
    const entries = await readZip(new Uint8Array(fs.readFileSync(path.join(folder, 'cnt.zip'))), { inflate: d => zlib.inflateRawSync(d) });
    assert.deepEqual(entries.map(e => e.path), r.data.files);
    assert.equal(JSON.parse(textOf(entries[1])).CLOCK_PERIOD, 25);
    // (never replaced)
    const again = await call('export_chip', { project: 'x', path: 'cnt.zip' });
    assert.match(again.text, /exists/);
    // a project with no device: LibreLane's too
    await ok('new_project', { name: 'nd', start: 'circuit' });
    await ok('write_file', { project: 'nd', path: 'src/inv.v', text: 'module inv (input a, output y);\n  assign y = ~a;\nendmodule\n' });
    const n = await ok('export_chip', { project: 'nd', module: 'inv', path: 'inv.zip' });
    assert.deepEqual([n.data.clock, n.data.warnings], [null, []]);
    // a module or a clock whose name would leave the folder, or be a command: no file
    const src = (top, clk) => `module ${top}(input ${clk}, input rst, output reg q = 0);\n  always @(posedge ${clk}) if (rst) q <= 0; else q <= ~q;\nendmodule\n`;
    await ok('write_file', { project: 'nd', path: 'src/a.v', text: src('\\a/../b ', 'clk') });
    await ok('write_file', { project: 'nd', path: 'src/c.v', text: src('c', '\\c}];x ') });
    for (const [module, why] of [['a/../b', /ERROR.*src\/a\.v.*The module's name, <a\/\.\.\/b>, goes into the files/], ['c', /ERROR.*src\/c\.v.*The clock's name, <c}\];x>, goes into the files/]]) {
      const n = await call('export_chip', { project: 'nd', module, path: 'n.zip' });
      assert.equal(n.isError, true, n.text);
      assert.match(n.text, /no file made: <.*> cannot be made as a chip\n/);
      assert.match(n.text, why);
    }
    // a reset not checked to the end: no file, and why
    await ok('write_file', { project: 'nd', path: 'src/cnt.vhd', text: UNRUN });
    const u = await call('export_chip', { project: 'nd', module: 'cnt', path: 'u.zip' });
    assert.equal(u.isError, true, u.text);
    assert.match(u.text, /no file made: <cnt>: the reset was not checked to the end, so the design is neither accepted nor refused\n.*Whether the reset sets every register was not checked: /);
    assert.match(u.text, /\nreset_not_checked: true makes the project all the same, marked "reset not checked": ask the user first\.$/);
    assert.deepEqual(fs.readdirSync(folder).sort(), ['cnt.zip', 'inv.zip']);
    assert.ok([r, n].every(x => x.data.checked === true && !/not checked/.test(x.text)));
    // asked for (#11192): made, and said as not checked, in both flows
    for (const [flow, own] of [['librelane', {}], ['tinytapeout', { title: 'A counter', author: 'A Student', description: 'It counts' }]]) {
      const m = await ok('export_chip', { project: 'nd', module: 'cnt', path: `${flow}.zip`, flow, reset_not_checked: true, ...own });
      assert.equal(m.data.checked, false);
      assert.deepEqual(m.data.warnings.map(d => d.message.split(': ')[0]), ['Whether the reset sets every register was not checked']);
      assert.ok(m.data.notes[0].startsWith('The project is marked "reset not checked": '), m.data.notes[0]);
      assert.match(m.text, /\.zip \(\d+ bytes\), reset not checked\.\n/);
      const files = await readZip(new Uint8Array(fs.readFileSync(path.join(folder, `${flow}.zip`))), { inflate: d => zlib.inflateRawSync(d) });
      assert.match(textOf(files.find(e => e.path === 'README.md')), /^# .* \(reset not checked\)\n[^]*\n## Reset not checked\n/);
    }
    // an error: no file, whatever is asked, and the choice not offered
    await ok('write_file', { project: 'nd', path: 'src/bad.v', text: src('bad', 'clk').replace('if (rst) q <= 0; else ', '') });
    const bad = await call('export_chip', { project: 'nd', module: 'bad', path: 'bad.zip', reset_not_checked: true });
    assert.equal(bad.isError, true, bad.text);
    assert.ok(/cannot be made as a chip/.test(bad.text) && !/reset_not_checked/.test(bad.text), bad.text);
    assert.ok(!fs.existsSync(path.join(folder, 'bad.zip')));
  } finally { if (before == null) delete process.env.SILINX_MCP_FOLDER; else process.env.SILINX_MCP_FOLDER = before; }
});

test('#11129 export_chip of a Tiny Tapeout project: its fields asked for, its pins, its files, its notes', async () => {
  const folder = path.join(tmp, 'xchg-tt'), before = process.env.SILINX_MCP_FOLDER;
  fs.mkdirSync(folder);
  process.env.SILINX_MCP_FOLDER = folder;
  try {
    await ok('new_project', { name: 'tt' });
    await ok('write_file', { project: 'tt', path: FILE, text: CNT.replace('    t <= ~t;', '    if (rst) t <= 0; else t <= ~t;') });
    await ok('set_top', { project: 'tt', top: 'cnt' });
    const who = { title: 'A counter', author: 'A Student', description: 'It counts' };
    const fails = async (args, re) => { const r = await call('export_chip', { project: 'tt', path: 'no.zip', flow: 'tinytapeout', ...args }); assert.equal(r.isError, true, r.text); assert.match(r.text, re); assert.deepEqual(fs.readdirSync(folder), []); };
    await fails({}, /no file made:\nGive the project's title\.\nGive the project's author\.\nGive the project's description\.$/);
    await fails({ ...who, pins: { t: 'ui[0]' } }, /t is an output: ui\[0\] is not a pin for it\./);
    await fails({ ...who, flow: 'librelane' }, /title: a Tiny Tapeout project's \(flow tinytapeout\)/);
    const r = await ok('export_chip', { project: 'tt', path: 'cnt.zip', flow: 'tinytapeout', ...who, pins: { t: 'uio[7]' }, licence: 'none' });
    assert.deepEqual([r.data.flow, r.data.clock, r.data.warnings, r.data.notes], ['tinytapeout', 'clk', [], [
      'The project has no LICENSE file: add one before you submit it. Tiny Tapeout asks for terms compatible with Apache-2.0.',
      'A design submitted to Tiny Tapeout is published, and the licence given to Tiny Tapeout cannot be withdrawn.',
      'LibreLane ends with an error (setup violations) when the design does not meet the 20 ns period: give CLOCK_PERIOD a longer one in config.json.']]);
    assert.match(r.text, /Exported <cnt> of 'tt' as a Tiny Tapeout project: /);
    const entries = await readZip(new Uint8Array(fs.readFileSync(path.join(folder, 'cnt.zip'))), { inflate: d => zlib.inflateRawSync(d) });
    assert.deepEqual(entries.map(e => e.path), r.data.files);
    assert.match(textOf(entries.find(e => e.path === 'info.yaml')), /^ {2}uio\[7\]: "t"$/m);
    // an active-low reset named `reset`, which no register needs (#12265): asked about, since its name suggests the other level; the other pin, said to be wrong
    await ok('write_file', { project: 'tt', path: FILE, text: 'module cnt (input clk, input reset, input d, output reg t);\n  always @(posedge clk) if (!reset) t <= 0; else t <= d;\nendmodule\n' });
    const unasked = await call('export_chip', { project: 'tt', path: 'low.zip', flow: 'tinytapeout', ...who });
    assert.equal(unasked.isError, true, unasked.text);
    assert.match(unasked.text, /no file made:\nChoose the pin of reset: in the design it looks like a reset active low, and its name suggests active high\./);
    const low = await ok('export_chip', { project: 'tt', path: 'low.zip', flow: 'tinytapeout', ...who, pins: { reset: 'rst_n' } });
    assert.deepEqual([low.data.checked, low.data.warnings, low.data.notes[0]], [true, [], 'Port <reset> looks like a reset active low: at that level it sets registers that it does not set at the other. Look in the source.']);
    const wrong = await ok('export_chip', { project: 'tt', path: 'wrong.zip', flow: 'tinytapeout', ...who, pins: { reset: '!rst_n' } });
    assert.equal(wrong.data.notes[0], 'Port <reset> is taken as a reset active high, but in the design it looks like the other level. If it is active low, put it on rst_n; if it is no reset, on another pin. Connected wrongly, the design stays in reset for ever.');
    assert.ok(wrong.text.includes(wrong.data.notes[0]));
  } finally { if (before == null) delete process.env.SILINX_MCP_FOLDER; else process.env.SILINX_MCP_FOLDER = before; }
});
