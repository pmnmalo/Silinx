// The server's flows' circuits with the project's own chips (#9701, server/ise.js viewSources): a circuit of the bench
// holding a sub-circuit's chip has its HDL made, in VHDL and in Verilog, with no message, whatever parts were set before;
// one whose module is missing is still said; the Basys2's synthesis beside it warns of nothing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { halfAdder } from './circuit-helpers.mjs';
import { compile } from '../core/compile.js';
import { setModuleParts } from '../core/circuit-parts.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-circuit-parts-'); });
after(() => { setModuleParts([]); fs.rmSync(tmp, { recursive: true, force: true }); });
const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.content[0].text); return r.content[0].text; };

// a circuit of one chip of the project's module `module`, its pins left open
const outer = (module, lang) => ({ format: 'silinx-circuit', version: 1, name: 'outer', lang, parts: [{ id: 'U1', type: `module:${module}`, x: 0, y: 0 }], wires: [] });
async function project(name, language) {
  await ok('new_project', { name, start: 'single', board: 'basys2', language });
  await P.writeFile(name, 'src/half_adder.circ.json', JSON.stringify(halfAdder()));
}
const drawn = async (name) => {
  const { viewSources } = await import('../server/ise.js');
  setModuleParts([]);   // (as in a server that has opened no circuit)
  return viewSources(await P.readProject(name), P.projectDir(name), []);
};

for (const lang of ['vhdl', 'verilog']) test(`#9701 a circuit holding a sub-circuit's chip: its HDL made with no message, in ${lang}`, async () => {
  const name = `sub_${lang}`;
  await project(name, lang === 'vhdl' ? 'vhdl-93' : 'verilog');
  await P.writeFile(name, 'src/outer.circ.json', JSON.stringify(outer('half_adder', lang)));
  const got = await drawn(name);
  assert.deepEqual(got.map((v) => [v.path, v.module, v.errors]), [['src/half_adder.circ.json', 'half_adder', []], ['src/outer.circ.json', 'outer', []]]);
  assert.match(got[1].text, /half_adder/);
  assert.deepEqual(compile(got.map((v) => ({ path: v.path, lang: v.lang, text: v.text }))).errors, []);
});

test('#9701 a chip whose module is not in the project: said', async () => {
  await project('gone', 'vhdl-93');
  await P.writeFile('gone', 'src/outer.circ.json', JSON.stringify(outer('nothing', 'vhdl')));
  assert.deepEqual((await drawn('gone')).filter((v) => v.path === 'src/outer.circ.json').map((v) => v.errors), [['src/outer.circ.json: U1: no part \'module:nothing\' in the library']]);
});

test('#9701 Synthesize of an FPGA beside such a circuit: no warning', async () => {
  await project('syn', 'vhdl-93');
  await P.writeFile('syn', 'src/outer.circ.json', JSON.stringify(outer('half_adder', 'vhdl')));
  await ok('write_file', { project: 'syn', path: 'basys2/src/top.vhd', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end entity;\narchitecture rtl of top is begin\n  y <= not a;\nend architecture;\n' });
  await ok('set_top', { project: 'syn', top: 'top' });
  await P.writeFile('syn', 'basys2/constraints/top.ucf', 'NET "a" LOC = "P11" | IOSTANDARD = LVCMOS33;\nNET "y" LOC = "M5" | IOSTANDARD = LVCMOS33;\n');
  setModuleParts([]);
  const said = await ok('run_process', { project: 'syn', process: 'synthesize' });
  assert.match(said, /Process "synthesize" of <top> completed successfully \(Silinx toolchain\)\.$/);
  assert.doesNotMatch(said, /WARNING|ERROR/);
});
