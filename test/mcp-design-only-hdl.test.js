// The MCP server in a project with no device (#3780): its HDL the bench's, as any project's (#7892, the HDL rule of
// #3891 gone): new_source and import_source take a VHDL or a Verilog module, with a language; remove_from_project and
// rename_module name the drawing's HDL file; check_syntax is Check Syntax, its HDL named; the test bench and Verify take a
// language; find_in_project searches the HDL. list_projects: no device.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-design-only-hdl-');
  fs.mkdirSync(path.join(tmp, 'exchange'));
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');

/** A design project with the traffic example's state diagram as its top. */
async function designProject(name) {
  await ok('new_project', { name, design_only: true });
  await ok('write_file', { project: name, path: 'src/traffic.fsm.json', text: FSM });
  await ok('set_top', { project: name, top: 'traffic' });
}


test('#7892 new_source in a project with no device: a drawing in a language; a VHDL and a Verilog module; import_source takes HDL', async () => {
  await designProject('n1');
  assert.equal((await ok('new_source', { project: 'n1', type: 'fsm', name: 'st', language: 'verilog' })).text, 'Created Finite State Machine (FSM) \'src/st.fsm.json\'.\nsrc/st.v generated from src/st.fsm.json');
  assert.equal((await ok('new_source', { project: 'n1', type: 'module', name: 'mv', language: 'vhdl' })).text, 'Created Module (HDL) (VHDL-93) \'src/mv.vhd\'.');
  assert.equal((await ok('new_source', { project: 'n1', type: 'module', name: 'mg', language: 'verilog' })).text, 'Created Module (HDL) (Verilog) \'src/mg.v\'.');
  fs.writeFileSync(path.join(process.env.SILINX_MCP_FOLDER, 'imp.v'), 'module imp(input a, output y);\n  assign y = ~a;\nendmodule\n');
  assert.equal((await ok('import_source', { project: 'n1', files: ['imp.v'] })).text, 'Added 1 source file(s).');
  assert.deepEqual((await P.readProject('n1')).files.map(f => f.path).filter(f => /\.(vhd|v)$/.test(f)).sort(), ['src/imp.v', 'src/mg.v', 'src/mv.vhd', 'src/st.v', 'src/traffic.vhd']);
});

test('#7892 remove_from_project and rename_module in a project with no device: the drawing\'s HDL file named, as an FPGA project\'s', async () => {
  await designProject('r1');
  await ok('new_source', { project: 'r1', type: 'schematic', name: 'sh' });
  const r = await ok('remove_from_project', { project: 'r1', path: 'src/sh.sch.json' });
  assert.equal(r.text, 'Removed src/sh.sch.json and its HDL file src/sh.vhd from the project (the files are kept in the project folder).');
  await designProject('m1');
  await ok('new_source', { project: 'm1', type: 'schematic', name: 'sh' });
  const m = await ok('rename_module', { project: 'm1', module: 'sh', to: 'sheet' });
  assert.equal(m.text.split('\n')[0], 'Rename: module \'sh\' renamed to \'sheet\' (2 file(s) updated); src/sh.sch.json → src/sheet.sch.json; src/sh.vhd → src/sheet.vhd.');
  await fails('rename_module', { project: 'm1', module: 'nothing', to: 'x' }, 'no module \'nothing\' in the project\'s HDL files (a drawing with no HDL file: write_file its name)');
});

test('list_projects: a design project with no device nor board, its kind', async () => {
  await designProject('l1');
  await ok('new_project', { name: 'l2' });
  const r = await ok('list_projects', {});
  assert.ok(r.text.split('\n').includes('l1: top traffic, a design and simulation project (no FPGA); Kept in the workspace folder.'), r.text);
  assert.deepEqual(r.data.projects.find(p => p.name === 'l1'), { name: 'l1', top: 'traffic', kind: 'design', board: null, device: null, start: 'circuit', mode: 'circuit', stored: 'folder', github: null });   // (its mode, #5754)
  assert.match(r.text.split('\n').find(l => l.startsWith('l2:')), /^l2: top \(none\), no board \(xc3s/);
});

test('#7892 check_syntax in a project with no device: Check Syntax, a drawing with errors its HDL named', async () => {
  await designProject('c1');
  const bad = JSON.parse(FSM);
  bad.states[1].name = bad.states[0].name;
  await ok('write_file', { project: 'c1', path: 'src/traffic.fsm.json', text: JSON.stringify(bad, null, 2) });
  const chk = await call('check_syntax', { project: 'c1' });
  assert.equal(chk.text, 'ERROR:Silinx - "src/traffic.vhd" Line 1: src/traffic.vhd is not up to date: src/traffic.fsm.json cannot generate it, it has errors: Two states are named \'CARS\' (letter case does not count). Fix src/traffic.fsm.json (its HDL is then generated again).\nProcess "Check Syntax" of <traffic> failed (1 error(s), 0 warning(s)).');
});

test('#7892 the test bench and Verify in a project with no device: a language; find_in_project searches the HDL', async () => {
  await designProject('c2');
  assert.equal((await ok('test_bench_wizard', { project: 'c2', module: 'traffic', language: 'verilog' })).text.split('\n')[0], 'Test Bench Wizard: created sim/tb_traffic.v (Verilog), the test bench tb_traffic of traffic.');
  await ok('new_source', { project: 'c2', type: 'schematic', name: 'sh' });
  const f = await ok('find_in_project', { project: 'c2', text: 'sh' });
  assert.ok(f.data.files.some(x => /\.vhd$/.test(x.path)), JSON.stringify(f.data.files.map(x => x.path)));
});
