// The logic analyzer of an FPGA of a bench of several (#11281), by the MCP: two Basys2, each its own top, its own settings (on the
// bench, beside its constraints), its own board, found by its USB serial number (adepttool's stand-ins: each board its own core),
// and its own capture, build/nodes/<id>/capture.json, kept by its next build; the refusals. (Python 3 needed for the capture.)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

const fixture = (f) => fileURLToPath(new URL(`./fixtures/${f}`, import.meta.url));
const PY = ['python3', 'python'].map((c) => spawnSync(c, ['-c', 'import sys; print(sys.executable if sys.version_info[0] == 3 else "")'], { encoding: 'utf8' }).stdout?.trim()).find(Boolean) || '';
const skip = (!PY && 'no Python 3 here') || (process.platform === 'win32' && 'the USB listing\'s stand-in is a script');
const tmp = await scratchEnv('silinx-capture-node-');
after(() => { delete process.env.SILINX_ILA_STUB; fs.rmSync(tmp, { recursive: true, force: true }); });
fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify({ mode: 'silinx', paths: { adepttool: fixture('adepttool-stub'), adepttoolPython: PY,
  'usb-devices': fixture('usb-devices-stub/usb-devices'), 'arduino-cli': path.join(tmp, 'none') } }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { call, ok } = mcpTools(handle);
const top = (n) => `module top(input clk, output led);\n  reg [${n - 1}:0] count = 0;\n  always @(posedge clk) count <= count + 1'b1;\n  assign led = count[${n - 1}];\nendmodule\n`;
const UCF = 'NET "clk" LOC = "B8";\nNET "led" LOC = "M5";\n';
const BENCH = 'bench.circ.json', SERIAL = { aa: '10146A2B3C4E', bb: '10146A2B3C4D' };   // (aa's board is the second adepttool lists)
const partsOf = async (name) => Object.fromEntries(JSON.parse(await P.readFile(name, BENCH)).parts.map((p) => [p.label, p]));
const board = { vendor: '1443', product: '0007', name: 'Digilent Basys2' };
const connect = (n) => fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'usb-devices.json'), JSON.stringify(Array.from({ length: n }, () => board)));
const core = (width, from) => ({ width, depth: 16, fill: 2, samples: Array.from({ length: 16 }, (_, k) => (from + k).toString(16)) });
const CAP = { probes: ['count'], clock: 'clk', depth: 16, pre: 2 };

async function two(name) {
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: BENCH, operations: ['aa', 'bb'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  for (const [node, n] of [['aa', 4], ['bb', 5]]) {
    await ok('write_file', { project: name, path: `${node}/constraints/top.ucf`, text: UCF });
    await ok('write_file', { project: name, path: `${node}/top.v`, text: top(n) });
    await ok('set_top', { project: name, node, top: 'top' });
  }
  await P.trustProject(name);
}

test('#11281 capture_settings with node: each device its own, on the bench; shown, changed, cleared; refused', async () => {
  await two('set');
  assert.equal((await call('capture_settings', { project: 'set' })).text, 'capture_settings: node: the FPGA of the bench whose logic analyzer it is (its label)');
  assert.equal((await ok('capture_settings', { project: 'set', node: 'aa' })).text, 'set, aa: no capture (capture_settings with probes, clock and depth adds one).');
  const r = await ok('capture_settings', { project: 'set', node: 'aa', ...CAP });
  assert.equal(r.text.split('\n')[0], 'Capture: count (4 bits); 4 bits x 16 samples on clk, 2 before the trigger: the first sample.');
  assert.equal((await ok('capture_settings', { project: 'set', node: 'bb', ...CAP })).data.width, 5, 'its own design');
  await ok('capture_settings', { project: 'set', node: 'aa', depth: 32 });
  let parts = await partsOf('set');
  assert.deepEqual([parts.aa.capture.depth, parts.bb.capture.depth, 'capture' in await P.readProject('set')], [32, 16, false]);
  await ok('capture_settings', { project: 'set', node: 'aa', clear: true });
  parts = await partsOf('set');
  assert.deepEqual(['capture' in parts.aa, parts.bb.capture.depth], [false, 16]);
  for (const tool of ['capture_settings', 'capture']) assert.equal((await call(tool, { project: 'set', node: 'zz' })).text, `${tool}: node: no device 'zz' on the bench (aa, bb)`);
  assert.equal((await call('capture', { project: 'set', node: 'aa' })).text, 'capture: the device aa has no capture (capture_settings sets one, then Implement and program the board)');
});

test('#11281 capture_settings with node: the bench changed between its read and its write: refused, that change kept; run again, both', async (t) => {
  await two('late');
  const { default: fsp } = await import('node:fs/promises'), readFile = fsp.readFile, full = path.join(P.projectDir('late'), BENCH);
  // (the interface's edit, written just before the text on the disk is compared with the one the tool read)
  const edited = JSON.parse(fs.readFileSync(full, 'utf8'));
  edited.parts.find((p) => p.label === 'bb').x = 777;
  let late = `${JSON.stringify(edited, null, 2)}\n`;
  const mock = t.mock.method(fsp, 'readFile', async (f, ...a) => { if (late && String(f).endsWith(BENCH) && /writeOver/.test(new Error().stack)) { fs.writeFileSync(full, late); late = null; } return readFile(f, ...a); });
  const r = await call('capture_settings', { project: 'late', node: 'aa', ...CAP });
  mock.mock.restore();
  assert.equal(late, null, 'edited between the two');
  assert.equal(r.text, "capture_settings: 'bench.circ.json' was changed meanwhile (by another window, tab or tool): not written over, the capture's settings as they were; run capture_settings again");
  const now = async () => { const p = await partsOf('late'); return [p.bb.x, p.aa.capture?.depth]; };
  assert.deepEqual(await now(), [777, undefined]);
  await ok('capture_settings', { project: 'late', node: 'aa', ...CAP });
  assert.deepEqual(await now(), [777, 16]);
});

test('#11281 capture with node: its own board by its USB serial number, its own file, kept by its next build', { skip, timeout: 600000 }, async () => {
  await two('cap');
  const bench = JSON.parse(await P.readFile('cap', BENCH));
  for (const p of bench.parts) p.usb = { serial: SERIAL[p.label] };
  await P.writeFile('cap', BENCH, JSON.stringify(bench));
  for (const node of ['aa', 'bb']) await ok('capture_settings', { project: 'cap', node, ...CAP });
  connect(2);
  process.env.SILINX_ILA_STUB = JSON.stringify({ boards: 2, cores: [core(5, 1), core(4, 0)] });
  const a = await ok('capture', { project: 'cap', node: 'aa', timeout_s: 5 }), b = await ok('capture', { project: 'cap', node: 'bb', timeout_s: 5 });
  assert.match(a.text, /Saved in build\/nodes\/aa\/capture\.json\./);
  assert.doesNotMatch(a.text + b.text, /WARNING|ERROR/);
  assert.deepEqual([a.data.probes[0].samples.slice(0, 2), b.data.probes[0].samples.slice(0, 2)], [['0x0', '0x1'], ['0x1', '0x2']]);
  const file = (node) => path.join(P.projectDir('cap'), 'build', 'nodes', node, 'capture.json');
  assert.deepEqual(['aa', 'bb'].map((n) => JSON.parse(fs.readFileSync(file(n), 'utf8')).probes[0].width), [4, 5]);
  assert.equal(fs.existsSync(path.join(P.projectDir('cap'), 'build', 'capture.json')), false);
  // (its next build keeps its last capture, and inserts its own core alone)
  await ok('capture_settings', { project: 'cap', node: 'bb', clear: true });
  const kept = fs.readFileSync(file('aa'), 'utf8');
  const built = [];
  for (const node of ['aa', 'bb']) built.push((await ok('run_process', { project: 'cap', process: 'synthesize', node })).text);
  assert.deepEqual(built.map((t) => t.split('\n').filter((l) => /WARNING|ERROR|Logic analyzer/.test(l))), [['Logic analyzer: count[4]; 4 bits x 16 samples on clk, 2 before the trigger (the first sample); no block RAM (distributed RAM), read over JTAG USER1 (BSCAN_SPARTAN3).'], []]);
  assert.equal(fs.readFileSync(file('aa'), 'utf8'), kept);
  // its board not connected: said, no other board read
  connect(1);
  process.env.SILINX_ILA_STUB = JSON.stringify({ boards: 1, cores: [core(5, 1)] });
  assert.match((await call('capture', { project: 'cap', node: 'aa' })).text, /^capture: aa: no board connected for it \(Digilent Basys2, USB 1443, serial 10146A2B3C4E\)/);
  connect(0);
  assert.match((await call('capture', { project: 'cap', node: 'aa' })).text, /^capture: aa: no board connected for it /);
});

test('#11281 a capture is never read from another device\'s board: renamed, its own board by its new name; the names exchanged outside Silinx, refused', { skip, timeout: 600000 }, async () => {
  await two('ren');
  const { setLocalSerial } = await import('../server/board-serials.js'), pj = await P.readProject('ren'), was = await partsOf('ren'), dir = P.projectDir('ren');
  for (const node of ['aa', 'bb']) { await ok('capture_settings', { project: 'ren', node, ...CAP }); await setLocalSerial(pj, 'ren', node, SERIAL[node], was[node].id); }
  connect(2);
  process.env.SILINX_ILA_STUB = JSON.stringify({ boards: 2, cores: [core(5, 1), core(4, 0)] });
  // the bench with the parts of aa and bb under other names, their folders with them
  const named = async (to) => JSON.stringify({ ...JSON.parse(await P.readFile('ren', BENCH)), parts: JSON.parse(await P.readFile('ren', BENCH)).parts.map((p) => (to[p.id] ? { ...JSON.parse(JSON.stringify(p).replaceAll(`"${p.label}/`, `"${to[p.id]}/`)), label: to[p.id] } : p)) });
  const width = (r) => r.data.probes[0].width;
  await ok('edit_circuit', { project: 'ren', path: BENCH, operations: [{ op: 'set', id: was.aa.id, label: 'left' }] });
  assert.equal(width(await ok('capture', { project: 'ren', node: 'left', timeout_s: 5 })), 4);
  assert.match((await call('capture', { project: 'ren', node: 'aa' })).text, /^capture: .*aa/);
  // (as a pull writes it: Silinx is not told)
  fs.writeFileSync(path.join(dir, BENCH), await named({ [was.aa.id]: 'bb', [was.bb.id]: 'left' }));
  for (const [a, b] of [['left', 'x'], ['bb', 'left'], ['x', 'bb']]) fs.renameSync(path.join(dir, a), path.join(dir, b));
  for (const node of ['left', 'bb']) {
    const r = await call('capture', { project: 'ren', node });
    assert.match(r.text, new RegExp(`^capture: ${node}: the bench's devices were renamed since its board was stored \\(connected: .*\\): identify it, or give its board's serial number again$`));
  }
});

test('#11290 an FPGA alone on its bench by its own name: its capture is the project\'s, as with none; another name refused, nothing written', { skip }, async () => {
  const project = 'alone', node = 'basys2', no = (tool) => `${tool}: node: no device 'zz' on the bench (basys2)`;
  await ok('new_project', { name: project, board: 'basys2' });
  await ok('write_file', { project, path: 'basys2/constraints/top.ucf', text: UCF });
  await ok('write_file', { project, path: 'basys2/src/top.v', text: top(4) });
  await ok('set_top', { project, top: 'top' });
  await P.trustProject(project);
  const same = async (tool, args = {}) => {
    const [a, b] = [await call(tool, { project, ...args }), await call(tool, { project, ...args, node })];
    assert.deepEqual([b.isError, b.text], [a.isError, a.text], tool);
    return b;
  };
  assert.equal((await same('capture_settings')).text, 'alone: no capture (capture_settings with probes, clock and depth adds one).');
  // (in another case: the same device)
  assert.equal((await ok('capture_settings', { project, node: 'BASYS2', ...CAP })).data.width, 4);
  const kept = (await P.readProject(project)).capture;
  assert.deepEqual([kept.probes, kept.depth], [['count'], 16], 'the project\'s own');
  assert.match((await same('capture_settings')).text, /^Capture: count \(4 bits\); 4 bits x 16 samples on clk, 2 before the trigger: the first sample\.$/m);
  for (const [tool, args] of [['capture_settings', { clear: true }], ['capture', {}]]) assert.equal((await call(tool, { project, node: 'zz', ...args })).text, no(tool));
  assert.deepEqual((await P.readProject(project)).capture, kept, 'not cleared');
  // (the board: a stand-in)
  connect(1);
  process.env.SILINX_ILA_STUB = JSON.stringify({ boards: 1, cores: [core(4, 3)] });
  const r = await same('capture', { timeout_s: 5 });
  assert.equal(r.isError ?? false, false, r.text);
  assert.match(r.text, /Saved in build\/capture\.json\./);
  assert.equal(fs.existsSync(path.join(P.projectDir(project), 'build', 'nodes')), false);
  assert.equal((await ok('capture_settings', { project, node, clear: true })).text, 'alone: no capture (Implement adds no logic analyzer).');
  assert.equal((await P.readProject(project)).capture ?? null, null);
});
