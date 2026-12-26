// The MCP server's project_info gives a project's nodes (#5414, #5416's phase 2), as the Design pane shows them, from
// core/project-device-info.js: one node for an FPGA project (a System's, its device's folder, #7200's step 3) and for a design and
// simulation project, its text as before;
// a multi-device project's nodes from its System document, each with its board, module and files, said in a line of its own.
// And its System (#5416's phase 3, core/project-bench-model.js): a multi-device project's document's model, an FPGA or a design
// project's implicit one (one node as silinx.json says, no link), nothing written. And its tree (#6537): the rows every view
// of the interface draws.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';


let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-project-nodes-');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
}

test('#5414 project_info of a multi-device project: its nodes, each with its board, module and files, its folder\'s (#5488), an FPGA\'s VHDL standard (#7544); a line of them', async () => {
  await P.createProject({ name: 'ua', template: 'uart-avr' });
  const r = await call('project_info', { project: 'ua' });
  assert.deepEqual(r.data.deviceDetails, [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', module: null, lang: 'c', files: ['uno/build/hello.hex'], folder: 'uno', inFolder: ['uno/hello.asm'] },
    { id: 'fpga', kind: 'fpga', board: 'basys2', variant: '250', module: 'uart', lang: 'vhdl', vhdlStandard: '2008', files: ['fpga/uart.ucf'],
    folder: 'fpga', inFolder: ['fpga/debounce.vhd', 'fpga/sevenseg.vhd', 'fpga/uart.ucf', 'fpga/uart.vhd', 'fpga/uart_rx.vhd', 'fpga/uart_tx.vhd'] },
    { id: 'bench', kind: 'circuit', board: null, module: null, files: ['bench.circ.json'] }]);   // (the bench's at the root: no folder of its own, #7426)
  assert.ok(r.text.split('\n').includes('  devices: uno (mcu, arduino-uno: uno/build/hello.hex; uno/: 1 file(s)); fpga (fpga, basys2: module uart: fpga/uart.ucf; fpga/: 6 file(s)); bench (circuit: bench.circ.json)'), r.text);
});

test('#5414 project_info of an FPGA project and of a design project: its one node (no implicit one, #7200\'s step 3); no nodes line', async () => {
  await P.createProject({ name: 'bl', template: 'blinky-fpga' });
  const f = await call('project_info', { project: 'bl' });
  assert.deepEqual(f.data.deviceDetails.map(n => [n.id, n.kind, 'implicit' in n, n.board, n.module, n.files, n.folder]), [['basys2', 'fpga', false, 'basys2', 'top', ['basys2/constraints/top.ucf'], 'basys2']]);
  assert.ok(f.data.deviceDetails[0].inFolder.includes('basys2/constraints/top.ucf'), String(f.data.deviceDetails[0].inFolder));
  assert.doesNotMatch(f.text, /nodes:/);
  await P.createProject({ name: 'dl', start: 'circuit' });
  const d = await call('project_info', { project: 'dl' });
  assert.deepEqual(d.data.deviceDetails, [{ id: 'design', kind: 'design', board: null, module: null, lang: 'vhdl', files: [] }]);
  assert.doesNotMatch(d.text, /nodes:/);
});

test('#5414 #7925 project_info of a multi-device project with no System document nor bench: one FPGA\'s, the default, whatever its description said', async () => {
  await P.createProject({ name: 'sx', start: 'multi' });
  // (a new one's its bench alone, #6477: removed, none; its description of before, format 5, saying it a System: with no
  // bench it is one FPGA's, its stored profile not read, #7925; no bench made for it: a System's is its own)
  fs.rmSync(path.join(P.projectDir('sx'), 'bench.circ.json'));
  const file = path.join(P.projectDir('sx'), 'silinx.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), version: 5, profile: 'system' }, null, 2));
  const r = await call('project_info', { project: 'sx' });
  assert.deepEqual(r.data.deviceDetails, [{ id: 'fpga', kind: 'fpga', board: null, module: null, lang: 'vhdl', files: [] }]);
  assert.equal(fs.existsSync(path.join(P.projectDir('sx'), 'bench.circ.json')), false);
  assert.deepEqual(r.text.split('\n'), ['sx: top (none), test bench (none), no board (no device), constraints (none)', '  stored in the folder <workspace>/sx on the disk; last back-up: none recorded']);
});

test('#5416 project_info\'s system: a multi-device project\'s document, an FPGA project\'s and a design project\'s implicit; nothing written', async () => {
  const ua = await call('project_info', { project: 'ua' });
  // (its System document migrated onto its bench when the MCP opened it, #6477: its System its bench's, its name its document's kept)
  assert.deepEqual([ua.data.benchModel.name, ua.data.benchModel.nodes.map((n) => n.id)], ['uart_avr', ['uno', 'fpga', 'bench']]);
  // (its device its bench part's, format 5, #7892: read as the project is)
  const read = await P.readProject('bl');
  const before = fs.readdirSync(P.projectDir('bl'), { recursive: true }).sort();
  const desc = fs.readFileSync(path.join(P.projectDir('bl'), 'silinx.json'), 'utf8');
  const bl = await call('project_info', { project: 'bl' });
  assert.deepEqual(bl.data.benchModel, { format: 'silinx-system', version: 2, name: 'bl', links: [], nodes: [{ id: 'basys2', kind: 'fpga', module: 'top', board: 'basys2', variant: '250',
    device: read.device, constraints: 'basys2/constraints/top.ucf', lang: 'vhdl', pins: {}, interfaces: [], x: 0, y: 0 }] });
  assert.deepEqual([fs.readdirSync(P.projectDir('bl'), { recursive: true }).sort(), fs.readFileSync(path.join(P.projectDir('bl'), 'silinx.json'), 'utf8')], [before, desc]);
  const dl = await call('project_info', { project: 'dl' });
  assert.deepEqual(dl.data.benchModel.nodes.map(n => [n.id, n.kind, 'implicit' in n, n.board]), [['design', 'design', false, null]]);
  const sx = await call('project_info', { project: 'sx' });   // (no bench: one FPGA's, #7925)
  assert.deepEqual([sx.data.benchModel.nodes.map((n) => [n.id, n.kind, n.board]), sx.data.benchModel.links], [[['fpga', 'fpga', null]], []]);
});

test('#6314 project_info\'s benches (#6466): a circuit holding boards, the devices on it; a line of them; none for the others', async () => {
  await P.createProject({ name: 'ca', template: 'clock-arduino' });
  const ca = await call('project_info', { project: 'ca' });
  assert.deepEqual(ca.data.benches, [{ node: 'bench', circuit: 'bench.circ.json', devices: ['uno'] }]);
  assert.ok(ca.text.split('\n').includes('  benches: bench.circ.json (bench): uno'), ca.text);
  await P.createProject({ name: 'ap', template: 'adc-pmod' });
  const ap = await call('project_info', { project: 'ap' });
  // (its FPGA alone on its bench: a single device, what it is its bench's, format 6, #7925: none)
  assert.deepEqual(ap.data.benches, []);
  // (uart-avr on its bench, #6328: its two boards)
  const ua = await call('project_info', { project: 'ua' });
  assert.deepEqual(ua.data.benches, [{ node: 'bench', circuit: 'bench.circ.json', devices: ['uno', 'fpga'] }]);
  assert.ok(ua.text.split('\n').includes('  benches: bench.circ.json (bench): uno, fpga'), ua.text);
  // (an FPGA project, a design project: none, no line)
  for (const p of ['bl', 'dl']) {
    const r = await call('project_info', { project: p });
    assert.deepEqual(r.data.benches, [], p);
    assert.doesNotMatch(r.text, /benches:/, p);
  }
});

test('#6537 project_info: a System\'s and a single device project\'s tree, the rows every view of the interface draws; an FPGA project\'s its bench (#6834)', async () => {
  const ua = await call('project_info', { project: 'ua' });
  // (its bench its top, #6633: no System row)
  assert.deepEqual(ua.data.tree, { kind: 'bench', node: 'bench', circuit: 'bench.circ.json', system: true, name: 'uart_avr', children: [
    { kind: 'node', node: 'uno', children: [] }, { kind: 'node', node: 'fpga', children: [] }] });
  const lines = ua.text.split('\n');
  const at = lines.indexOf('  tree (the rows of the Design pane and of Simulate and Implement):');
  assert.deepEqual(lines.slice(at + 1, at + 4), ['    ua (bench.circ.json)', '      uno', '      fpga']);
  // (a processor board's single device project: its shield its Bench, its board under it; no System, no shield row)
  await P.createProject({ name: 'ba', template: 'blinky-arduino' });
  const ba = await call('project_info', { project: 'ba' });
  assert.deepEqual(ba.data.tree, { kind: 'bench', node: 'bench', circuit: 'bench.circ.json', board: 'uno', children: [{ kind: 'node', node: 'uno', children: [] }] });
  assert.match(ba.text, /\n {2}tree \(the rows of the Design pane and of Simulate and Implement\):\n {4}ba \(bench\.circ\.json\)\n {6}uno\n/);
  const bl = await call('project_info', { project: 'bl' });
  // (an FPGA project's: its bench, its board's node under it, #6834)
  assert.deepEqual(bl.data.tree, { kind: 'bench', node: 'bench', circuit: 'bench.circ.json', children: [{ kind: 'node', node: 'basys2', label: 'Basys2 (xc3s250e-4-cp132)', children: [] }] });
  assert.match(bl.text, /\n {2}tree \(the rows of the Design pane and of Simulate and Implement\):\n {4}bl \(bench\.circ\.json\)\n {6}Basys2 \(xc3s250e-4-cp132\)\n/);
});

test('#10767 new_project start multi: its bench as bench, no system, its old key', async () => {
  const r = await call('new_project', { name: 'empty-bench', start: 'multi' });
  assert.deepEqual(r.data, { project: 'empty-bench', board: null, bench: 'bench.circ.json', devices: [], trusted: false });
});

test('#7926 project_info: the devices in detail as deviceDetails, the bench\'s model as benchModel; no nodes nor system, their old keys (#10767)', async () => {
  await P.createProject({ name: 'ua7926', template: 'uart-avr' });
  const { data } = await call('project_info', { project: 'ua7926' });
  assert.deepEqual(data.deviceDetails.find((n) => n.id === 'uno')?.kind, 'mcu');
  assert.equal(data.benchModel.name, 'uart_avr');
  assert.deepEqual(['nodes' in data, 'system' in data], [false, false]);
  // (a project with no device: the same keys)
  await call('new_project', { name: 'nd7926', start: 'circuit' });
  const nd = (await call('project_info', { project: 'nd7926' })).data;
  assert.ok('deviceDetails' in nd && 'benchModel' in nd);
  assert.deepEqual(['nodes' in nd, 'system' in nd], [false, false]);
});
