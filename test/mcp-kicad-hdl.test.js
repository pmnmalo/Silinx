// The MCP server and a KiCad part modelled by a module of the project (#4283): import_part writes Silinx.HDL; edit_circuit
// places it, its check against the project's modules; the circuit's HDL (made in memory, a module of the bench having no
// HDL file, #8219) instantiating the module; check_drawing
// with the module removed: its error
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';


let tmp, ex;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-mcp-kicad-hdl-')); ex = path.join(tmp, 'exchange'); fs.mkdirSync(ex); process.env.SILINX_MCP_FOLDER = ex; });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, text) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${text}`); return r; };
// (a circuit of the bench: its HDL made in memory, #8219)
const hdlOf = async (project, file) => (await (await import('../core/drawn-sources.js')).drawnSources(await import('../server/projects.js'), project)).find((s) => s.path === file)?.text ?? '';
const read = (rel) => fs.readFileSync(path.join(tmp, 'ws', 'H', rel), 'utf8');
const pin = (t, n, name) => `(pin ${t} line (name "${name}") (number "${n}"))`;
const LIB = `(kicad_symbol_lib (version 20251024) (symbol "INV" (property "Value" "TEST-INV") (property "Footprint" "PinHeader_1x02_P2.54mm_Vertical") (symbol "INV_1_1" ${pin('input', 1, 'A+')} ${pin('output', 2, 'Y')})))`;
const VHD = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity test_inv is\n  port (\n    a : in std_logic;\n    y : out std_logic\n  );\nend entity test_inv;\n\narchitecture rtl of test_inv is\nbegin\n  y <= not a;\nend architecture rtl;\n';

test('a part modelled by a module: imported, placed, checked, in the circuit\'s HDL; its module removed: its error', async () => {
  fs.writeFileSync(path.join(ex, 'inv.kicad_sym'), LIB);
  await ok('new_project', { name: 'H', start: 'circuit' });
  await ok('write_file', { project: 'H', path: 'src/test_inv.vhd', text: VHD });
  await ok('add_to_project', { project: 'H', path: 'src/test_inv.vhd' });
  await fails('import_part', { project: 'H', file: 'inv.kicad_sym', symbols: { INV: { hdl: 'test_inv', model: '7404' } } }, 'symbols.INV: model or hdl, not both');
  const r = await ok('import_part', { project: 'H', file: 'inv.kicad_sym', symbols: { INV: { hdl: 'test_inv', ports: '1=a' } } });
  assert.deepEqual(r.text.split('\n'), ['parts/inv.kicad_sym written (its symbols\' Silinx properties set)', 'parts/inv.kicad_sym#INV: modelled by the project\'s module test_inv']);
  assert.match(read('parts/inv.kicad_sym'), /"Silinx\.HDL" "test_inv"[^\n]*\n[^\n]*"Silinx\.Ports" "1=a"/);
  assert.equal((await ok('circuit_parts', { project: 'H', type: 'parts/inv.kicad_sym#INV' })).text.split('\n')[1], 'Simulated by the project\'s module test_inv, in Try it and in the HDL.');
  await ok('new_source', { project: 'H', type: 'circuit', name: 'mc', language: 'vhdl' });
  const e = await ok('edit_circuit', { project: 'H', path: 'src/mc.circ.json', operations: [{ op: 'add', type: 'parts/inv.kicad_sym#INV', at: [40, 20], id: 'U1' }, { op: 'add', type: 'logic-switch', at: [30, 20], id: 'S1', label: 'a' },
    { op: 'add', type: 'led', at: [45, 25], id: 'D1', label: 'y' }, { op: 'wire', from: 'S1.out', to: 'U1.1' }, { op: 'wire', from: 'U1.2', to: 'D1.A' }, { op: 'wire', from: 'D1.K', to: 'BB1.tn5' }] });
  assert.equal(e.text.split('\n').at(-1), 'Process "Check Circuit" of mc.circ.json completed successfully.');
  assert.equal(fs.existsSync(path.join(tmp, 'ws', 'H', 'src/mc.vhd')), false);
  const hdl = await hdlOf('H', 'src/mc.circ.json');
  assert.match(hdl, /^ {2}u_U1 : entity work\.test_inv port map \(a => \w+, y => \w+\);$/m);
  assert.match(hdl, /Parts {7}: U1 \(TEST-INV, by its module test_inv\)/);
  // the module removed from the project: its error
  // try_it first, the module there: run live (#4284)
  assert.deepEqual((await ok('try_it', { project: 'H', file: 'src/mc.circ.json', cycles: [{ a: 1 }, { a: 0 }] })).text.split('\n').slice(1).map((l) => l.replace(/t = \d+ ns; /, '')),
    ['start: LEDs y=1', 'step 0: inputs a=1; LEDs y=0', 'step 1: inputs a=0; LEDs y=1']);
  await ok('remove_from_project', { project: 'H', path: 'src/test_inv.vhd' });
  assert.deepEqual((await ok('check_drawing', { project: 'H', file: 'src/mc.circ.json' })).text.split('\n'), ['ERROR: U1 (TEST-INV): no module \'test_inv\' in the project',
    'Process "Check Circuit" of mc.circ.json failed (1 error(s), 0 warning(s)).']);
});

test('a module that cannot run live: try_it and check_drawing say it, its pins driving nothing (#4284)', async () => {
  await ok('new_project', { name: 'F', start: 'circuit' });
  await ok('write_file', { project: 'F', path: 'src/test_inv.v', text: 'module test_inv (input a, output y);\n  assign y = ~a;\n  initial $finish;\nendmodule\n' });
  await ok('add_to_project', { project: 'F', path: 'src/test_inv.v' });
  await ok('import_part', { project: 'F', file: 'inv.kicad_sym', symbols: { INV: { hdl: 'test_inv', ports: '1=a' } } });
  await ok('new_source', { project: 'F', type: 'circuit', name: 'fc', language: 'verilog' });
  await ok('edit_circuit', { project: 'F', path: 'src/fc.circ.json', operations: [{ op: 'add', type: 'parts/inv.kicad_sym#INV', at: [40, 20], id: 'U1' }, { op: 'add', type: 'logic-switch', at: [30, 20], id: 'S1', label: 'a' },
    { op: 'add', type: 'led', at: [45, 25], id: 'D1', label: 'y' }, { op: 'wire', from: 'S1.out', to: 'U1.1' }, { op: 'wire', from: 'U1.2', to: 'D1.A' }, { op: 'wire', from: 'D1.K', to: 'BB1.tn5' }] });
  const WARN = 'WARNING: U1 (TEST-INV): its module test_inv cannot run in Try it: its simulation stopped (finish)';
  assert.deepEqual((await ok('check_drawing', { project: 'F', file: 'src/fc.circ.json' })).text.split('\n'), [WARN, 'Process "Check Circuit" of fc.circ.json completed successfully with 1 warning(s).']);
  const s = await ok('try_it', { project: 'F', file: 'src/fc.circ.json', cycles: [{ a: 1 }] });
  assert.deepEqual(s.text.split('\n').slice(0, 2), ['fc.circ.json from time 0, 1 step(s):', WARN]);
  assert.deepEqual(s.data.steps.map((r) => r.leds.y), [0], 'its output drives nothing: y off');
});
