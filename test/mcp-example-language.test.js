// The MCP's new_project_from_example keeps the board and the Preferred Language it is given (#7930,
// core/example-language.js, New Project's too): the example made for them, its drawings in the language, their HDL made
// again in it, its HDL written by hand kept as the example has it (a VHDL file in the example's standard), every line
// said; Check Syntax passes with no warning. With no language, the example's own, nothing said; the errors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-example-language-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
// (the lines after the tool's sentences: the example's language's)
const lines = text => text.split('\n').slice(1);
const syntaxClean = async (project) => {
  const r = await ok('check_syntax', { project });
  assert.match(r.text, /^Process "Check Syntax" of <\w+> completed successfully(?! with)/);
  assert.doesNotMatch(r.text, /WARNING|ERROR/);
};

test('#7930 regression: gates on the Nexys2 in Verilog: the board and the language kept, its schematic\'s HDL Verilog, its test bench VHDL-2008 as written; said', async () => {
  const r = await ok('new_project_from_example', { name: 'g7930', example: 'gates-fpga', board: 'nexys2', language: 'verilog' });
  assert.deepEqual([r.data.board, r.data.device.part, r.data.language, r.data.warnings], ['nexys2', 'xc3s500e', 'verilog', []]);
  assert.deepEqual(lines(r.text), [
    'g7930: made from the example gates-fpga in Verilog, the project\'s Preferred Language (the example\'s own: VHDL-2008); 1 drawing(s) made again in it.',
    'g7930: its HDL written by hand stays as the example has it: nexys2/sim/tb_gates.vhd in VHDL-2008; new sources are Verilog.',
    'nexys2/src/gates.sch.json: its HDL is now in Verilog, nexys2/src/gates.v (nexys2/src/gates.vhd removed)']);
  const pj = await P.readProject('g7930');
  assert.deepEqual([pj.board, pj.preferredLanguage, pj.vhdlStandard], ['nexys2', 'verilog', '2008']);
  assert.deepEqual(pj.files.map(f => `${f.path} ${f.lang}`).sort(), ['nexys2/sim/tb_gates.vhd vhdl', 'nexys2/src/gates.v verilog']);
  assert.ok(!(await P.fileTree('g7930')).includes('nexys2/src/gates.vhd'));
  await syntaxClean('g7930');
});

test('#7930 blinky (VHDL-2008) in VHDL-93: its VHDL written by hand keeps VHDL-2008 as its own, its ASM chart\'s HDL VHDL-93', async () => {
  const r = await ok('new_project_from_example', { name: 'b7930', example: 'blinky-fpga', board: 'nexys2', language: 'vhdl-93' });
  assert.deepEqual(lines(r.text), [
    'b7930: made from the example blinky-fpga in VHDL-93, the project\'s Preferred Language (the example\'s own: VHDL-2008); 1 drawing(s) made again in it.',
    'b7930: its HDL written by hand stays as the example has it: nexys2/src/counter.v, nexys2/src/sevenseg.v in Verilog; nexys2/src/knight.vhd, nexys2/src/bcd_counter.vhd, nexys2/src/top.vhd, nexys2/sim/tb_top.vhd in VHDL-2008; new sources are VHDL-93.',
    'nexys2/src/speed_ctrl.vhd updated from nexys2/src/speed_ctrl.asm.json']);
  const pj = await P.readProject('b7930');
  assert.deepEqual([pj.preferredLanguage, 'vhdlStandard' in pj], ['vhdl', false]);
  assert.deepEqual(pj.files.filter(f => f.lang === 'vhdl').map(f => `${f.path} ${f.vhdlStandard ?? '(project)'}`), [
    'nexys2/src/knight.vhd 2008', 'nexys2/src/speed_ctrl.vhd (project)', 'nexys2/src/bcd_counter.vhd 2008', 'nexys2/src/top.vhd 2008', 'nexys2/sim/tb_top.vhd 2008']);
  assert.doesNotMatch(await P.readFile('b7930', 'nexys2/src/speed_ctrl.vhd'), /process\s*\(\s*all\s*\)/i);
  await syntaxClean('b7930');
});

test('#7930 clock (Verilog) in VHDL-2008: no drawing, its Verilog kept, said; the language given as vhdl is VHDL-93', async () => {
  const r = await ok('new_project_from_example', { name: 'c7930', example: 'clock-fpga', language: 'vhdl-2008' });
  assert.deepEqual(lines(r.text), [
    'c7930: made from the example clock-fpga in VHDL-2008, the project\'s Preferred Language (the example\'s own: Verilog).',
    'c7930: its HDL written by hand stays as the example has it: basys2/src/debounce.v, basys2/src/sevenseg.v, basys2/src/digital_clock.v, basys2/sim/tb_clock.v in Verilog; new sources are VHDL-2008.']);
  const pj = await P.readProject('c7930');
  assert.deepEqual([pj.board, pj.preferredLanguage, pj.vhdlStandard], ['basys2', 'vhdl', '2008']);
  await syntaxClean('c7930');
  const v = await ok('new_project_from_example', { name: 'v7930', example: 'clock-fpga', language: 'vhdl' });
  assert.equal(v.data.language, 'vhdl-93');
});

test('#7930 no language, or the example\'s own: the example\'s, nothing said', async () => {
  for (const [name, args, language] of [['n7930', {}, 'vhdl-2008'], ['s7930', { language: 'vhdl-2008' }, 'vhdl-2008'], ['k7930', {}, 'verilog']]) {
    const r = await ok('new_project_from_example', { name, example: name === 'k7930' ? 'clock-fpga' : 'traffic-fpga', ...args });
    assert.equal(lines(r.text).length, 0, r.text);
    assert.deepEqual([r.data.language, r.data.warnings], [language, []]);
  }
});

test('#7930 the errors: an unknown language, a Circuit start\'s, a processor board example\'s; nothing made', async () => {
  await fails('new_project_from_example', { name: 'e7930', example: 'gates-fpga', language: 'cobol' }, 'language: one of vhdl-93, vhdl-2008, verilog, systemverilog, vhdl');
  await fails('new_project_from_example', { name: 'e7930', example: 'gates-circuit', start: 'circuit', language: 'verilog' }, 'start circuit: language is an FPGA example\'s');
  await fails('new_project_from_example', { name: 'e7930', example: 'blinky-arduino', language: 'verilog' }, 'blinky-arduino is a processor board\'s example: language is an FPGA example\'s');
  assert.ok(!(await P.listProjects()).some(p => p.name === 'e7930'));
});
