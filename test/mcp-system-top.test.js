// The MCP server's System as a project's top (#5402, server/mcp-bench-top.js), as the interface's: set_top with a System
// document in an FPGA project refused (#6714: a multi-device project by set_design_properties mode system), with its bench in a
// multi-device project its top as it is; set_top with one of its modules sets its FPGA node's
// top module, the System still its top (#5583); new_project mode system makes a multi-device project (no Top-Level Source
// Type since #5786); refused in a release, with the interface's messages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel, SYSTEMS_OFF } from '../core/build-channel.js';
import { unlabelled } from './mcp-label.js';
import { readBenchModel } from '../core/bench-doc.js';

const BENCH = 'bench.circ.json';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-system-top-');
  fs.mkdirSync(path.join(tmp, 'exchange'));
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
  setBuildChannel('dev');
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

test('#5786 the Top-Level Source Type gone: set_design_properties\' and new_project\'s top_source_type unknown; a multi-device project by its mode', async () => {
  await ok('new_project', { name: 's1', board: 'nexys2' });
  await fails('set_design_properties', { project: 's1', top_source_type: 'system' }, 'unknown top_source_type');
  await fails('new_project', { name: 's1b', top_source_type: 'system' }, 'unknown top_source_type');
  assert.equal((await P.readProject('s1')).board, 'nexys2', 'not changed');
});

test('#6714 regression: set_top on a System document of an FPGA project refused (no multi-device project made through a document)', async () => {
  await ok('new_project', { name: 's7', board: 'nexys2' });
  await ok('write_file', { project: 's7', path: 'lab.sys.json', text: JSON.stringify({ format: 'silinx-system', version: 2, name: 'lab', nodes: [], links: [] }) });
  const before = await P.readProject('s7');
  await fails('set_top', { project: 's7', top: 'lab.sys.json' }, 'the project \'s7\' has no bench of several devices: a bench of several devices is its project\'s top (bench.circ.json); place a second device on it (#6906; the MCP\'s edit_circuit)');
  assert.deepEqual(await P.readProject('s7'), before, 'not changed');
  // (set_design_properties mode system no more: a lone device is a single device, format 6, #7925)
});

test('#5583 set_top / unset_top in a multi-device project: a module of an FPGA node\'s folder that node\'s top, the System still the project\'s top; refused outside it', async () => {
  await ok('new_project_from_example', { name: 's2', example: 'uart-avr' });
  const ent = n => `library ieee;\nuse ieee.std_logic_1164.all;\nentity ${n} is\n  port (clk : in std_logic; led : out std_logic);\nend ${n};\narchitecture rtl of ${n} is\nbegin\n  led <= clk;\nend rtl;\n`;
  await ok('write_file', { project: 's2', path: 'fpga/other.vhd', text: ent('other') });
  // (its System its bench's, #6477: its nodes its parts', then the bench)
  const sysText = () => readBenchModel(fs.readFileSync(path.join(P.projectDir('s2'), BENCH), 'utf8'), { path: BENCH }).system;
  // (before #5583: the project made an FPGA project, its System gone from its top)
  const r = await ok('set_top', { project: 's2', top: 'other' });
  assert.deepEqual([r.text.split('\n')[0], unlabelled(r.data)], ['s2: \'other\' is now fpga\'s top module (the bench stays the project\'s top).', { project: 's2', top: BENCH, node: 'fpga', nodeTop: 'other', changed: true, constraints: 'fpga/constraints/other.ucf' }]);
  let pj = await P.readProject('s2');
  assert.deepEqual([pj.onBench.length > 1, pj.board, pj.top || ''], [true, null, '']);   // (the example's: a multi-device project, as it was)
  assert.deepEqual(sysText().nodes.map(n => [n.id, n.module ?? null]), [['uno', null], ['fpga', 'other'], ['bench', null]]);
  // (its top already: nothing written)
  const again = await ok('set_top', { project: 's2', top: 'OTHER' });
  assert.deepEqual([again.text.split('\n')[0], again.data.changed], ['s2: \'OTHER\' is already fpga\'s top module.', false]);
  await ok('set_top', { project: 's2', top: 'uart' });
  assert.equal(sysText().nodes[1].module, 'uart');
  // refused: a module in no node's folder; unset_top (the test bench's still unset)
  await ok('write_file', { project: 's2', path: 'lone.vhd', text: ent('lone') });
  await fails('set_top', { project: 's2', top: 'lone' }, '\'lone\' is in no board\'s folder of the bench: with several devices on the bench the project\'s top is its bench, and an FPGA board\'s top module is a module of its folder');
  await fails('unset_top', { project: 's2' }, 'top: the FPGA board\'s top module to unset (with several devices on the bench the project\'s top is its bench: Unset as Top Module unsets an FPGA board\'s top module)');
  const u = await ok('unset_top', { project: 's2', simulation: true });
  assert.equal(u.text, 'The project \'s2\' has no test bench: nothing to unset.');
  pj = await P.readProject('s2');
  assert.deepEqual([pj.onBench.length > 1, pj.top || '', sysText().nodes[1].module], [true, '', 'uart']);
  // (its System its top: as it is; its System its bench's, #6477)
  const b = await ok('set_top', { project: 's2', top: 'bench.circ.json' });
  assert.deepEqual([b.text.split('\n')[0], 'kind' in b.data, b.data.system], ['s2: its bench bench.circ.json its top.', false, 'bench.circ.json']);
  await fails('set_top', { project: 's2', top: 'x/other.circ.json' }, 'no entity or module \'x/other.circ.json\' in the project\'s design sources');
  // (a System document of before, there or not: no top, only its migration reads one, #7925; nothing changed)
  await fails('set_top', { project: 's2', top: 'none.sys.json' }, '\'none.sys.json\' is not the project\'s bench (bench.circ.json)');
  await ok('write_file', { project: 's2', path: 'lab.sys.json', text: JSON.stringify({ format: 'silinx-system', version: 2, name: 'lab', nodes: [], links: [] }) });
  const kept = await P.readProject('s2');
  await fails('set_top', { project: 's2', top: 'lab.sys.json' }, '\'lab.sys.json\' is not the project\'s bench (bench.circ.json)');
  assert.deepEqual(await P.readProject('s2'), kept, 'not changed');
});

test('#6477 set_top in a bench-only multi-device project: its FPGA board part\'s module, its bench still a circuit', async () => {
  await ok('new_project_from_example', { name: 'sb', example: 'uart-avr' });
  await P.updateProject('sb', pj => ({ ...pj, trusted: true }));   // (trusted by its user: opened, its System document moved onto its bench)
  await ok('project_info', { project: 'sb' });
  const ent = n => `library ieee;\nuse ieee.std_logic_1164.all;\nentity ${n} is\n  port (clk : in std_logic; led : out std_logic);\nend ${n};\narchitecture rtl of ${n} is\nbegin\n  led <= clk;\nend rtl;\n`;
  await ok('write_file', { project: 'sb', path: 'fpga/other.vhd', text: ent('other') });
  const r = await ok('set_top', { project: 'sb', top: 'other' });
  assert.deepEqual([r.text.split('\n')[0], r.data.top, r.data.changed], ['sb: \'other\' is now fpga\'s top module (the bench stays the project\'s top).', 'bench.circ.json', true]);
  const bench = JSON.parse(fs.readFileSync(path.join(P.projectDir('sb'), 'bench.circ.json'), 'utf8'));
  assert.deepEqual([bench.format, bench.parts.find(x => x.label === 'fpga').module, bench.cables.map(c => c.id)], ['silinx-circuit', 'other', ['serial']]);
  assert.deepEqual(fs.readdirSync(P.projectDir('sb')).filter(f => f.endsWith('.sys.json')), []);
});

test('#5402 #5786 new_project mode system: a multi-device project, its System its top; refused in a release', async () => {
  const r = await ok('new_project', { name: 's3', start: 'multi' });
  assert.deepEqual(['kind' in r.data, r.data.system], [false, 'bench.circ.json']);   // (its System its bench's, #6477)
  assert.equal('topSourceType' in await P.readProject('s3'), false);
  setBuildChannel('release');
  try {
    await fails('new_project', { name: 's6', start: 'multi' }, SYSTEMS_OFF);
  } finally { setBuildChannel('dev'); }
});

test('#7925 run_process with no device chosen on a bench of several devices: every FPGA built (the maintainer\'s decision: Build builds every device), as node *; another process refused', async () => {
  await ok('new_project_from_example', { name: 'rp1', example: 'uart-avr' });
  const r = await ok('run_process', { project: 'rp1', process: 'synthesize', toolchain: 'silinx' });
  assert.match(r.text, /^Process "synthesize" of <System> completed successfully(?! with)/m);
  assert.ok(fs.existsSync(path.join(P.projectDir('rp1'), 'build/nodes/fpga/build/open/uart.json')), 'its FPGA synthesized in its own folder');
  await fails('run_process', { project: 'rp1', process: 'timing' }, 'the project \'rp1\' has no top module');
});

test('#5446 run_process node: a System\'s FPGA node synthesized on its own board; another process, or no such node, refused', async () => {
  await ok('new_project_from_example', { name: 'rp2', example: 'uart-avr' });
  const r = await ok('run_process', { project: 'rp2', process: 'synthesize', node: 'fpga', toolchain: 'silinx' });
  assert.match(r.text, /^Process "synthesize" of <node fpga> completed successfully(?! with)/m);
  assert.ok(r.text.includes('fpga: its module uart on basys2 (250), its constraints fpga/uart.ucf, built in build/nodes/fpga/.'), r.text);
  assert.ok(fs.existsSync(path.join(P.projectDir('rp2'), 'build/nodes/fpga/build/open/uart.json')), 'its netlist in its own folder');
  await fails('run_process', { project: 'rp2', process: 'timing', node: 'fpga' }, 'node: a device of the bench runs synthesize, implement, bitstream or a simulation model (not timing)');
  await fails('run_process', { project: 'rp2', process: 'synthesize', node: 'uno' }, 'no FPGA \'uno\' on the bench of \'rp2\' (fpga)');
});

test('#5446 run_process node: a System whose node\'s id is no identifier refused (its file and the id said)', async () => {
  await ok('new_project_from_example', { name: 'rp3', example: 'uart-avr' });
  // (its System its bench's, #6477: a node's id its board part's label)
  const f = path.join(P.projectDir('rp3'), BENCH), bench = JSON.parse(fs.readFileSync(f, 'utf8'));
  bench.parts.find((p) => p.label === 'fpga').label = '../x';
  fs.writeFileSync(f, JSON.stringify(bench, null, 2));
  await fails('run_process', { project: 'rp3', process: 'synthesize', node: '../x' }, `${BENCH}: '../x' is not a node's id: a letter, then letters, digits and _`);
  assert.equal(fs.existsSync(path.join(P.projectDir('rp3'), 'build')), false, 'nothing built');
});

test('#7533 unset_top of an FPGA board\'s top module in a multi-device project: that board none, the other device\'s top kept; set again; refusals, nothing written', async () => {
  await ok('new_project_from_example', { name: 'u7533', example: 'uart-avr' });
  const sysText = () => readBenchModel(fs.readFileSync(path.join(P.projectDir('u7533'), BENCH), 'utf8'), { path: BENCH }).system;
  const tops = () => sysText().nodes.map(n => [n.id, n.module ?? n.firmware ?? null]);
  assert.deepEqual(tops(), [['uno', 'uno/build/hello.hex'], ['fpga', 'uart'], ['bench', null]]);
  const r = await ok('unset_top', { project: 'u7533', top: 'UART' });
  assert.deepEqual([r.text, unlabelled(r.data)], ['u7533: \'UART\' is no longer fpga\'s top module: fpga has none (Set as Top Module makes one; the bench stays the project\'s top).', { project: 'u7533', top: BENCH, node: 'fpga', unset: 'UART' }]);
  assert.deepEqual(tops(), [['uno', 'uno/build/hello.hex'], ['fpga', null], ['bench', null]]);
  const pj = await P.readProject('u7533');
  assert.deepEqual([pj.onBench.length > 1, pj.top || ''], [true, '']);
  // refused, nothing written: no board's top now; another folder's file; a project with one top given another module
  const before = fs.readFileSync(path.join(P.projectDir('u7533'), BENCH), 'utf8');
  await fails('unset_top', { project: 'u7533', top: 'uart' }, '\'uart\' is the top module of no FPGA board of the bench: with several devices on the bench the project\'s top is its bench: Unset as Top Module unsets an FPGA board\'s top module');
  assert.equal(fs.readFileSync(path.join(P.projectDir('u7533'), BENCH), 'utf8'), before, 'nothing written');
  await ok('set_top', { project: 'u7533', top: 'uart' });
  await fails('unset_top', { project: 'u7533', top: 'uart', path: 'uno/x.vhd' }, '\'uart\' is the top module of no FPGA board of the bench: with several devices on the bench the project\'s top is its bench: Unset as Top Module unsets an FPGA board\'s top module');
  assert.equal(sysText().nodes[1].module, 'uart');
  await ok('unset_top', { project: 'u7533', top: 'uart', path: 'fpga/uart.vhd' });
  assert.equal(sysText().nodes[1].module ?? null, null);
  await ok('new_project', { name: 'v7533', board: 'nexys2' });
  await fails('unset_top', { project: 'v7533', top: 'other' }, '\'other\' is not the top module of the project \'v7533\'');
});

test('#8228 set_top / unset_top of a Library module two boards use as their top: node says which board, it listed then; refused with none', async () => {
  // (the maintainer's project: blinky-fpga, a second Basys2 on its bench, top made a Library module both list)
  await ok('new_project_from_example', { name: 'lt', example: 'blinky-fpga' });
  await ok('edit_circuit', { project: 'lt', path: BENCH, operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 900] }] });
  await ok('copy_module', { project: 'lt', module: 'top', to: 'fpga', as: 'library', submodules: false });
  const parts = () => JSON.parse(fs.readFileSync(path.join(P.projectDir('lt'), BENCH), 'utf8')).parts.map(p => [p.label, p.module ?? null, p.modules ?? []]);
  assert.deepEqual(parts(), [['basys2', 'top', ['top']], ['fpga', null, ['top']]]);
  // (before #8228: refused, its file lib/top.vhd in no board's folder)
  await fails('set_top', { project: 'lt', top: 'top' }, '\'top\' is a Library module: say which board\'s top it is (basys2, fpga)');
  const r = await ok('set_top', { project: 'lt', top: 'top', node: 'fpga' });
  assert.deepEqual([r.text.split('\n')[0], r.data.node, r.data.changed], ['lt: \'top\' is now fpga\'s top module (the bench stays the project\'s top).', 'fpga', true]);
  assert.deepEqual(parts(), [['basys2', 'top', ['top']], ['fpga', 'top', ['top']]]);
  await fails('unset_top', { project: 'lt', top: 'top', path: 'lib/top.vhd' }, '\'top\' is the top module of basys2, fpga: say which board\'s top it is no longer');
  const u = await ok('unset_top', { project: 'lt', top: 'top', node: 'basys2' });
  assert.equal(u.text.split('\n')[0], 'lt: \'top\' is no longer basys2\'s top module: basys2 has none (Set as Top Module makes one; the bench stays the project\'s top).');
  assert.deepEqual(parts(), [['basys2', null, ['top']], ['fpga', 'top', ['top']]]);
  await fails('unset_top', { project: 'lt', top: 'top', node: 'basys2' }, '\'top\' is not basys2\'s top module (it is fpga\'s)');
  assert.equal((await ok('set_top', { project: 'lt', top: 'top', node: 'basys2' })).data.node, 'basys2');
  await fails('set_top', { project: 'lt', top: 'knight', node: 'fpga' }, '\'knight\' is neither in fpga\'s folder nor in the Library');
  await fails('set_top', { project: 'lt', top: 'top', node: 'nexys9' }, 'no board \'nexys9\' on the bench (basys2, fpga)');
  // (node outside a multi-device project refused)
  await ok('new_project_from_example', { name: 'lt1', example: 'blinky-fpga' });
  await fails('set_top', { project: 'lt1', top: 'top', node: 'basys2' }, 'node: with several devices on the bench, the board whose top module top is to be');
  await fails('unset_top', { project: 'lt1', top: 'top', node: 'basys2' }, 'node: a board of a bench of several devices; the project \'lt1\' has one top');
});

test('#8723 regression: set_top / unset_top write the bench as every write does (P.writeFile): a project of a newer Silinx version refused, its bench not written', async () => {
  await ok('new_project_from_example', { name: 'n8723', example: 'uart-avr' });
  const file = path.join(P.projectDir('n8723'), 'silinx.json'), pj = fs.readFileSync(file, 'utf8');
  const newer = () => fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(pj), version: 999 }));
  const bench = path.join(P.projectDir('n8723'), BENCH);
  const refused = async (tool, args) => {
    const before = fs.readFileSync(bench, 'utf8');
    const r = await call(tool, args);
    assert.equal(r.isError, true, `${tool}: ${r.text}`);
    assert.ok(r.text.startsWith(`${tool}: 'n8723' is a project of a newer Silinx version (its format 999; this one writes`), r.text);
    assert.equal(fs.readFileSync(bench, 'utf8'), before, `${tool}: nothing written`);
  };
  newer();
  await refused('unset_top', { project: 'n8723', top: 'uart' });
  fs.writeFileSync(file, pj);
  await ok('unset_top', { project: 'n8723', top: 'uart' });
  newer();
  await refused('set_top', { project: 'n8723', top: 'uart' });
});
