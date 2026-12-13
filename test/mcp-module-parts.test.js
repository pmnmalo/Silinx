// The MCP: every module of a project is a part of its circuits (#6839, core/circuit-modules.js): circuit_parts lists it
// (module:<name>, its file), edit_circuit places it, check_drawing checks a circuit holding it with no warning and
// refuses a circuit holding its own module; its circuit's HDL instantiates it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-module-parts-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const INC2 = 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n\nentity inc2 is\n  port (a : in std_logic_vector(1 downto 0); y : out std_logic_vector(1 downto 0); c : out std_logic);\nend entity;\n\narchitecture r of inc2 is\nbegin\n  y <= std_logic_vector(unsigned(a) + 1);\n  c <= a(1) and a(0);\nend architecture;\n';
const EMPTY = (name) => `${JSON.stringify({ format: 'silinx-circuit', version: 1, name, lang: 'vhdl', parts: [], wires: [] }, null, 2)}\n`;

test('#6839 circuit_parts lists a project\'s modules as parts; edit_circuit places one; check_drawing: no warning; its own module refused', async () => {
  await ok('new_project', { name: 'mp', start: 'circuit' });   // (a Circuit project: a circuit is no FPGA's source, #8042)
  await ok('write_file', { project: 'mp', path: 'src/inc2.vhd', text: INC2 });
  await ok('write_file', { project: 'mp', path: 'src/lab.circ.json', text: EMPTY('lab') });
  // (the part: its module, its file, its pins a bit each, inputs then outputs)
  const one = await ok('circuit_parts', { project: 'mp', type: 'module:inc2' });
  assert.equal(one.text.split('\n')[0], 'module:inc2: inc2 [the project\'s module inc2, src/inc2.vhd]; pins 1 a[1] in, 2 a[0] in, 4 c out, 5 y[0] out, 6 y[1] out');
  assert.deepEqual([one.data.parts[0].module, one.data.parts[0].file], ['inc2', 'src/inc2.vhd']);
  assert.match(one.text, /^The project's module inc2 \(src\/inc2\.vhd\): simulated by it, in Try it and in the HDL\.$/m);
  // (listed among the project's parts; the empty circuit lab no module yet: no port)
  const all = await ok('circuit_parts', { project: 'mp' });
  assert.deepEqual(all.data.parts.filter((p) => p.module).map((p) => p.type), ['module:inc2']);
  // (placed, then checked: no warning; its circuit's HDL instantiates it)
  const e = await ok('edit_circuit', { project: 'mp', path: 'src/lab.circ.json', operations: [{ op: 'add', type: 'module:inc2', at: [20, 20] }] });
  assert.match(e.text, /U1/);
  const c = await ok('check_drawing', { project: 'mp', file: 'src/lab.circ.json' });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  // (its HDL made in memory, no file: a drawing of the bench, #8219)
  const hdl = (await (await import('../core/drawn-sources.js')).drawnSources(await import('../server/projects.js'), 'mp')).find((s) => s.path === 'src/lab.circ.json')?.text ?? '';
  assert.equal(fs.existsSync(path.join(tmp, 'ws', 'mp', 'src', 'lab.vhd')), false);
  assert.match(hdl, /entity work\.inc2 port map \(a\(1\) => \w+, a\(0\) => \w+, c => \w+, y\(0\) => \w+, y\(1\) => \w+\);/);
  // (a circuit holding its own module: refused by its Check, said; lab a module once it has a port, a switch's)
  await ok('edit_circuit', { project: 'mp', path: 'src/lab.circ.json', operations: [{ op: 'add', type: 'logic-switch', at: [0, 40] }] });
  assert.ok((await ok('circuit_parts', { project: 'mp' })).data.parts.some((p) => p.type === 'module:lab'));
  await ok('edit_circuit', { project: 'mp', path: 'src/lab.circ.json', operations: [{ op: 'add', type: 'module:lab', at: [40, 20] }] });
  const self = await call('check_drawing', { project: 'mp', file: 'src/lab.circ.json' });
  assert.deepEqual(self.data.errors.map((x) => x.message ?? x), ['U2 (lab): a circuit cannot hold its own module']);
  assert.equal(self.isError, false, self.text);
});

test('#6839 circuit_parts with no project: the library\'s parts alone, no module of a project before', async () => {
  await ok('circuit_parts', { project: 'mp' });
  const lib = await ok('circuit_parts', {});
  assert.equal(lib.data.parts.some((p) => p.module), false);
});
