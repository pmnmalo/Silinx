// The MCP server's quick fixes (#8947, server/mcp-quickfix.js): check_syntax lists each message's "Fix: …" as the Errors /
// Warnings tabs offer it (core/quickfix.js, the same function); quick_fix lists the fixes of a line, applies one (the
// file written, its messages checked again) and refuses what the interface offers no fix for: a line with none, a fix
// that is not there, a drawing's generated HDL, a file that is no HDL source.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { quickFixes } from '../core/quickfix.js';
import { fixModules } from '../server/mcp-quickfix.js';
import { compile } from '../core/compile.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-quickfix-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); return r.text; };

const FILE = 'basys2/src/m.vhd';
const VHD = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity m is\n  port (a, b : in std_logic; y : out std_logic);\nend m;\n\n'
  + 'architecture rtl of m is\n  signal count : std_logic;\nbegin\n  count <= a and b;\n  y <= coutn\nend rtl;\n';

test('#8947 check_syntax lists each message\'s quick fixes; quick_fix lists a line\'s, applies one, the file checked again', async () => {
  await ok('new_project_from_example', { name: 'qf', example: 'gates-fpga' });
  await ok('write_file', { project: 'qf', path: FILE, text: VHD });
  await ok('set_top', { project: 'qf', top: 'm' });
  const c = await ok('check_syntax', { project: 'qf' });
  assert.equal(c.text, [`ERROR:HDLCompiler - "${FILE}" Line 12: expected ';' after 'coutn'`, `ERROR:HDLCompiler - "${FILE}" Line 12: 'coutn' is not declared`,
    'Process "Check Syntax" of <m> failed (2 error(s), 0 warning(s)).'].join('\n'));
  assert.deepEqual(c.data.errors.map(e => [e.message, e.fixes]), [["expected ';' after 'coutn'", ["Add ';' at the end of the line"]], ["'coutn' is not declared", ["Change 'coutn' to 'count'"]]]);
  assert.deepEqual(c.data.warnings, []);
  // (the same fixes as the interface's: core/quickfix.js on the file, the library's modules)
  const lib = compile([{ path: FILE, lang: 'vhdl', text: VHD }]);
  assert.deepEqual(quickFixes(VHD, 'vhdl', c.data.errors[1], { modules: fixModules(lib) }).map(f => f.title), c.data.errors[1].fixes);
  assert.deepEqual(fixModules(lib), [{ name: 'm', ports: ['a', 'b', 'y'], params: [] }]);

  await ok('tool_sets', { enable: ['files'] });
  const listed = await ok('quick_fix', { project: 'qf', file: FILE, line: 12 });
  assert.equal(listed.text, `The quick fixes of ${FILE} line 12:\nFix: Add ';' at the end of the line\nFix: Change 'coutn' to 'count'`);
  assert.deepEqual(listed.data, { project: 'qf', file: FILE, line: 12, fixes: ["Add ';' at the end of the line", "Change 'coutn' to 'count'"] });
  const one = await ok('quick_fix', { project: 'qf', file: FILE, line: 12, fix: "Add ';' at the end of the line" });
  assert.equal(one.text, [`Fix: Add ';' at the end of the line (${FILE} line 12).`, `ERROR:HDLCompiler - "${FILE}" Line 12: 'coutn' is not declared`, `${FILE}: 1 message(s) left.`].join('\n'));
  assert.equal(one.data.applied, "Add ';' at the end of the line");
  assert.deepEqual(one.data.messages.map(m => m.message), ["'coutn' is not declared"]);
  const two = await ok('quick_fix', { project: 'qf', file: FILE, line: 12, fix: "Change 'coutn' to 'count'" });
  assert.equal(two.text, `Fix: Change 'coutn' to 'count' (${FILE} line 12).\n${FILE}: no message left.`);
  assert.deepEqual(two.data.messages, []);
  assert.equal((await ok('read_file', { project: 'qf', path: FILE })).text, VHD.replace('y <= coutn\n', 'y <= count;\n'));
  const clean = await ok('check_syntax', { project: 'qf' });
  assert.deepEqual([clean.data.ok, clean.data.errors, clean.data.warnings], [true, [], []]);
});

test('#8947 quick_fix refuses as the interface offers no fix: a line with none, a fix not there, a generated HDL, no HDL source', async () => {
  await ok('new_project_from_example', { name: 'qr', example: 'gates-fpga' });
  await ok('write_file', { project: 'qr', path: FILE, text: VHD });
  await ok('set_top', { project: 'qr', top: 'm' });
  await ok('tool_sets', { enable: ['files'] });
  assert.equal(await fails('quick_fix', { project: 'qr', file: FILE, line: 3 }), 'quick_fix: No quick fix here.');
  assert.equal(await fails('quick_fix', { project: 'qr', file: FILE, line: 12, fix: 'Nope' }),
    `quick_fix: No quick fix 'Nope' on ${FILE} line 12: 'Add ';' at the end of the line', 'Change 'coutn' to 'count''`);
  assert.equal(await fails('quick_fix', { project: 'qr', file: 'basys2/src/gates.vhd', line: 1 }), 'quick_fix: \'basys2/src/gates.vhd\' is generated from its drawing: fix the drawing');
  assert.equal(await fails('quick_fix', { project: 'qr', file: 'basys2/constraints/gates.ucf', line: 1 }),
    'quick_fix: \'basys2/constraints/gates.ucf\' is no VHDL or Verilog source of the implementation view of \'qr\'');
  assert.equal(await fails('quick_fix', { project: 'qr', file: 'basys2/sim/tb_gates.vhd', line: 1 }),
    'quick_fix: \'basys2/sim/tb_gates.vhd\' is no VHDL or Verilog source of the implementation view of \'qr\'');
  assert.equal(await fails('quick_fix', { project: 'qr', file: 'basys2/sim/tb_gates.vhd', line: 1, simulation: true }), 'quick_fix: No quick fix here.');
  // nothing written by a refusal
  assert.equal((await ok('read_file', { project: 'qr', path: FILE })).text, VHD);
});
