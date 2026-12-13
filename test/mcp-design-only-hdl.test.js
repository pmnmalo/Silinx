// The MCP server in a project with no device (#3780): its HDL the bench's (#7892, the HDL rule of #3891 gone): new_source
// and import_source take a VHDL or a Verilog module, with a language; a drawing of the bench has no HDL file (#8219: its
// HDL made in memory), remove_from_project and rename_module take it as it is; check_syntax is Check Syntax, a drawing
// with errors named; a bench has no HDL test bench (#8219's D2): the Test Bench Wizard and New Source's test bench refused
// for a drawing's module and a hand-written one; find_in_project searches the HDL files. list_projects: no device.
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
  await ok('new_project', { name, start: 'circuit' });
  await ok('write_file', { project: name, path: 'src/traffic.fsm.json', text: FSM });
  await ok('set_top', { project: name, top: 'traffic' });
}


test('#7892 new_source in a project with no device: a drawing in a language; a VHDL and a Verilog module; import_source takes HDL', async () => {
  await designProject('n1');
  assert.equal((await ok('new_source', { project: 'n1', type: 'fsm', name: 'st', language: 'verilog' })).text, 'Created Finite State Machine (FSM) \'src/st.fsm.json\'.');   // (no HDL file, #8219)
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.projectDir('n1'), 'src/st.fsm.json'), 'utf8')).lang, 'verilog');
  assert.equal((await ok('new_source', { project: 'n1', type: 'module', name: 'mv', language: 'vhdl' })).text, 'Created Module (HDL) (VHDL-93) \'src/mv.vhd\'.');
  assert.equal((await ok('new_source', { project: 'n1', type: 'module', name: 'mg', language: 'verilog' })).text, 'Created Module (HDL) (Verilog) \'src/mg.v\'.');
  fs.writeFileSync(path.join(process.env.SILINX_MCP_FOLDER, 'imp.v'), 'module imp(input a, output y);\n  assign y = ~a;\nendmodule\n');
  assert.equal((await ok('import_source', { project: 'n1', files: ['imp.v'] })).text, 'Added 1 source file(s).');
  assert.deepEqual((await P.readProject('n1')).files.map(f => f.path).filter(f => /\.(vhd|v)$/.test(f)).sort(), ['src/imp.v', 'src/mg.v', 'src/mv.vhd']);
  assert.deepEqual((await P.fileTree('n1')).filter(f => /\.(vhd|v)$/.test(f)).sort(), ['src/imp.v', 'src/mg.v', 'src/mv.vhd']);
});

test('#7892 remove_from_project and rename_module in a project with no device: the drawing alone, its HDL in memory (#8219)', async () => {
  await designProject('r1');
  await ok('new_source', { project: 'r1', type: 'schematic', name: 'sh' });
  const r = await ok('remove_from_project', { project: 'r1', path: 'src/sh.sch.json' });
  assert.equal(r.text, 'Removed src/sh.sch.json from the project (the file is kept in the project folder).');
  await designProject('m1');
  await ok('new_source', { project: 'm1', type: 'schematic', name: 'sh' });
  const m = await ok('rename_module', { project: 'm1', module: 'sh', to: 'sheet' });
  assert.equal(m.text.split('\n')[0], 'Rename: module \'sh\' renamed to \'sheet\' (1 file(s) updated); src/sh.sch.json → src/sheet.sch.json.');
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.projectDir('m1'), 'src/sheet.sch.json'), 'utf8')).name, 'sheet');
  assert.deepEqual((await P.fileTree('m1')).filter(f => /\.(vhd|v)$/.test(f)), []);
  await fails('rename_module', { project: 'm1', module: 'nothing', to: 'x' }, 'no module \'nothing\' in the project\'s HDL files (a drawing with no HDL file: write_file its name)');
});

test('list_projects: a design project with no device nor board, no type (#7925)', async () => {
  await designProject('l1');
  await ok('new_project', { name: 'l2' });
  const r = await ok('list_projects', {});
  assert.ok(r.text.split('\n').includes('l1: top traffic, no device on its bench; Kept in the workspace folder.'), r.text);
  assert.deepEqual(r.data.projects.find(p => p.name === 'l1'), { name: 'l1', top: 'traffic', board: null, device: null, devices: [], stored: 'folder', github: null });   // (its mode, #5754)
  assert.match(r.text.split('\n').find(l => l.startsWith('l2:')), /^l2: top \(none\), no board \(xc3s/);
});

test('#7892 check_syntax in a project with no device: Check Syntax, a drawing with errors named', async () => {
  await designProject('c1');
  const bad = JSON.parse(FSM);
  bad.states[1].name = bad.states[0].name;
  await ok('write_file', { project: 'c1', path: 'src/traffic.fsm.json', text: JSON.stringify(bad, null, 2) });
  const chk = await call('check_syntax', { project: 'c1' });
  assert.equal(chk.text, 'ERROR:Silinx - "src/traffic.fsm.json": its HDL cannot be made: Two states are named \'CARS\' (letter case does not count). Fix src/traffic.fsm.json (its HDL is then made).\nProcess "Check Syntax" of <traffic> failed (1 error(s), 0 warning(s)).');
});

test('#8219 a bench has no HDL test bench for a drawing\'s module: the Test Bench Wizard and New Source\'s refused; a hand-written module keeps its own (D3); find_in_project searches the HDL files', async () => {
  await designProject('c2');
  await ok('new_source', { project: 'c2', type: 'module', name: 'hand', language: 'verilog', ports: [{ name: 'a', dir: 'in' }, { name: 'y', dir: 'out' }] });
  await fails('test_bench_wizard', { project: 'c2', module: 'traffic', language: 'verilog' }, 'traffic is a module of the bench, which has no HDL test bench: it is simulated by Try it (#8219).');
  await fails('new_source', { project: 'c2', type: 'test_bench', name: 'tb_traffic', module: 'traffic' }, 'traffic is a module of the bench, which has no HDL test bench: it is simulated by Try it (#8219).');
  assert.deepEqual((await P.fileTree('c2')).filter(f => f.startsWith('sim/')), []);
  await ok('new_source', { project: 'c2', type: 'test_bench', name: 'tb_hand', module: 'hand', language: 'verilog' });
  assert.deepEqual((await P.fileTree('c2')).filter(f => f.startsWith('sim/')), ['sim/tb_hand.v']);
  const f = await ok('find_in_project', { project: 'c2', text: 'hand' });
  assert.deepEqual(f.data.files.map(x => x.path), ['sim/tb_hand.v', 'src/hand.v']);
});
