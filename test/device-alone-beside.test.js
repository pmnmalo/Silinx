// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A device gives the same results alone on its bench and with other devices beside it (#11283): the same project twice,
// one with an Arduino Uno (or a second FPGA) placed next to the board and wired to nothing. What differs today has its own
// issue, and its test comes with its correction.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-alone-beside-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');

const { call, ok } = mcpTools(handle);
const place = (project, type, label, at) => ok('edit_circuit', { project, path: 'bench.circ.json', operations: [{ op: 'add', type, at, label }] });
const root = project => path.join(process.env.SILINX_WORKSPACE, project);
const devicesOf = async project => (await ok('project_info', { project })).data.devices.map(d => d.name);

/** Every file of the project `project` but its builds and kept versions: { path: its text }. */
function filesOf(project, dir = '') {
  const out = {};
  for (const e of fs.readdirSync(path.join(root(project), dir), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) { if (rel !== 'build' && rel !== '.silinx') Object.assign(out, filesOf(project, rel)); } else out[rel] = fs.readFileSync(path.join(root(project), rel), 'utf8');
  }
  return out;
}

/** The example `example` on `board` as the projects `<name>-alone` and `<name>-beside`, the second with a device more. */
async function both(name, example, board, other = 'arduino-uno') {
  const alone = `${name}-alone`, beside = `${name}-beside`;
  for (const project of [alone, beside]) await ok('new_project_from_example', { name: project, example, board });
  await place(beside, other, 'other', [600, 0]);
  assert.deepEqual(await devicesOf(beside), [board, 'other']);
  return { alone, beside };
}
/** `text` with what is each project's own left out: its name, its device's build folder, the times. */
const plain = (text, project, node) => text.replaceAll(project, 'P').replaceAll(`build/nodes/${node}/build/`, 'build/')
  .replace(/\d+(\.\d+)? s\b/g, 'N s').replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?Z?)?/g, 'DATE');

const WARNINGS = /WARNING.*/g;
const NO_PIN = [5, 6, 7].flatMap(i => [`WARNING:Place - IO 'led[${i}]' is unconstrained in PCF and will be automatically placed`,
  `WARNING:Place - the port led[${i}] has no pin (set_io in the PCF): nextpnr places it anywhere.`]).sort();

for (const other of ['arduino-uno', 'fpga-basys2']) {
  test(`an FPGA's bitstream, reports and warnings are the same alone and beside another device: ${other}`, async () => {
    const node = 'icebreaker', { alone, beside } = await both(`build-${other}`, 'blinky-fpga', node, other);
    const a = await ok('run_process', { project: alone, process: 'bitstream', toolchain: 'silinx', log_lines: 1000 });
    const b = await ok('run_process', { project: beside, process: 'bitstream', toolchain: 'silinx', node, log_lines: 1000 });
    assert.deepEqual(b.text.match(WARNINGS), a.text.match(WARNINGS));
    assert.deepEqual([...new Set(a.text.match(WARNINGS))].sort(), NO_PIN, 'the iCEBreaker has five LEDs, the example eight');
    const bin = project => fs.readFileSync(path.join(root(project), project === beside ? `build/nodes/${node}/build/top.bin` : 'build/top.bin'));
    assert.ok(bin(alone).length > 1000 && bin(alone).equals(bin(beside)), 'the same top.bin');
    for (const report of ['timing', 'synthesis', 'map', 'par']) {
      const x = await ok('get_report', { project: alone, report }), y = await ok('get_report', { project: beside, report, node });
      assert.equal(plain(y.text, beside, node), plain(x.text, alone, node), report);
    }
  });
}

test('an FPGA\'s test bench gives the same simulation alone and beside another device, with no warnings', async () => {
  const { alone, beside } = await both('sim', 'blinky-fpga', 'basys2');
  const [a, b] = [await ok('simulate', { project: alone, top: 'tb_top', time_ns: 20000 }), await ok('simulate', { project: beside, top: 'tb_top', time_ns: 20000 })];
  assert.equal(plain(b.text, beside, 'basys2'), plain(a.text, alone, 'basys2'));
  assert.doesNotMatch(a.text, /WARNING|ERROR/);
});

test('modules renamed, moved to the Library and back, copied and ejected leave the same files alone and beside another device', async () => {
  const { alone, beside } = await both('edit', 'blinky-fpga', 'basys2');
  const steps = [
    ['rename_module', { module: 'knight', to: 'rider' }],
    ['move_to_library', { module: 'bcd_counter' }],
    ['make_local_copy', { module: 'bcd_counter', node: 'basys2' }],
    ['rename_file', { from: 'basys2/src/speed_ctrl.asm.json', to: 'basys2/src/speed_copy.asm.json', copy: true }],
    ['remove_from_project', { path: 'basys2/src/sevenseg.v' }],
    ['add_to_project', { path: 'basys2/src/sevenseg.v' }],
  ];
  for (const [tool, args] of steps) {
    const a = await call(tool, { project: alone, ...args }), b = await call(tool, { project: beside, ...args });
    assert.equal(b.isError, a.isError, `${tool}: ${a.text} / ${b.text}`);
    assert.ok(!a.isError, `${tool}: ${a.text}`);
    assert.equal(plain(b.text, beside, 'basys2'), plain(a.text, alone, 'basys2'), tool);
  }
  const { 'bench.circ.json': _a, ...a } = filesOf(alone), { 'bench.circ.json': _b, ...b } = filesOf(beside);
  const src = o => Object.fromEntries(Object.entries(o).filter(([f]) => /^(basys2|lib)\//.test(f)));
  assert.ok(Object.keys(src(a)).length > 5);
  assert.deepEqual(src(b), src(a));
});

test('a second device placed and taken away leaves the project as it was', async () => {
  for (const [example, board, other, name] of [['blinky-fpga', 'nexys3', 'arduino-uno', 'fpga'], ['blinky-arduino', undefined, 'fpga-basys2', 'uno']]) {
    const project = `away-${name}`;
    await ok('new_project_from_example', { name: project, example, ...(board ? { board } : {}) });
    const before = { files: filesOf(project), info: (await ok('project_info', { project })).text };
    await place(project, other, 'other', [600, 0]);
    const part = (await ok('project_info', { project })).data.devices.find(d => d.name === 'other').id;
    await ok('edit_circuit', { project, path: 'bench.circ.json', operations: [{ op: 'delete', id: part }], delete_folders: true });
    assert.equal((await ok('project_info', { project })).text, before.info);
    assert.deepEqual(Object.keys(filesOf(project)).sort(), Object.keys(before.files).sort());
  }
});

test('a Library module changed makes every FPGA that uses it out of date, and one that fails leaves the others built', async () => {
  const project = 'shared', gate = op => `module gate(input a, input b, output y);\n  assign y = a ${op} b;\nendmodule\n`;
  await ok('new_project', { name: project, start: 'multi' });
  for (const [type, label, x] of [['arduino-uno', 'uno', 0], ['fpga-icebreaker', 'aa', 300], ['fpga-colorlight-i5', 'bb', 600]]) await place(project, type, label, [x, 0]);
  assert.deepEqual(await devicesOf(project), ['uno', 'aa', 'bb']);
  await ok('write_file', { project, path: 'aa/src/gate.v', text: gate('&') });
  for (const node of ['aa', 'bb']) {
    await ok('write_file', { project, path: `${node}/src/top_${node}.v`, text: `module top_${node}(input a, input b, output y);\n  gate u(.a(a), .b(b), .y(y));\nendmodule\n` });
    await ok('set_top', { project, top: `top_${node}`, node });
    await ok('pin_planning', { project, node });
  }
  await ok('copy_module', { project, module: 'gate', node: 'aa', to: 'bb', as: 'library' });
  const build = async () => (await call('run_process', { project, process: 'build', log_lines: 1000 })).text;
  assert.match(await build(), /Build: 2 device\(s\) built \(aa, bb\), 0 failed, 1 left as they were \(uno\)/);
  assert.match(await build(), /Build: 0 device\(s\) built, 0 failed, 3 left as they were \(aa, bb, uno\)/);
  await ok('write_file', { project, path: 'lib/gate.v', text: gate('|') });
  assert.match(await build(), /Build: 2 device\(s\) built \(aa, bb\), 0 failed, 1 left as they were \(uno\)/);
  await ok('write_file', { project, path: 'bb/src/top_bb.v', text: 'module top_bb(input a, output y);\n  assign y = a +;\nendmodule\n' });
  assert.match(await build(), /Build: 0 device\(s\) built, 1 failed \(bb\), 2 left as they were \(aa, uno\)/);
});

test('three FPGAs of one board with the same top, file, port and constraints names each keep their own', async () => {
  const project = 'identical', ops = { d1: '&', d2: '|', d3: '^' }, nodes = Object.keys(ops);
  const gate = expr => `module gate(input a, input b, output y);\n  assign y = ${expr};\nendmodule\n`;
  await ok('new_project', { name: project, start: 'multi' });
  await place(project, 'arduino-uno', 'uno', [0, 600]);
  for (const [i, node] of nodes.entries()) {
    await place(project, 'fpga-icebreaker', node, [i * 400, 0]);
    await ok('write_file', { project, path: `${node}/src/top.v`, text: 'module top(input a, input b, output y);\n  gate u(.a(a), .b(b), .y(y));\nendmodule\n' });
    await ok('write_file', { project, path: `${node}/src/gate.v`, text: gate(`a ${ops[node]} b`) });
    await ok('write_file', { project, path: `${node}/sim/tb.v`, text: `module tb;
  reg a = 0, b = 0; wire y;
  top uut(.a(a), .b(b), .y(y));
  initial begin
    #10 $display("00 %b", y); a = 1; #10 $display("10 %b", y); b = 1; #10 $display("11 %b", y); $finish;
  end
endmodule\n` });
    await ok('set_top', { project, top: 'top', node });
    await ok('pin_planning', { project, node });
  }
  // each simulated with its own gate; without the device, asked
  const seen = {};
  for (const node of nodes) seen[node] = (await ok('simulate', { project, top: 'tb', node, time_ns: 100 })).text.match(/\b[01][01] [01]$/gm);
  assert.deepEqual(seen, { d1: ['00 0', '10 0', '11 1'], d2: ['00 0', '10 1', '11 1'], d3: ['00 0', '10 1', '11 0'] });
  assert.match((await call('simulate', { project, top: 'tb', time_ns: 100 })).text, /'tb' is a module of d1 and of d2 and of d3: say which one's it is \(node\)/);
  // each built from its own; one changed alone is alone out of date
  const build = async () => (await ok('run_process', { project, process: 'build', log_lines: 1000 })).text;
  const image = node => fs.readFileSync(path.join(root(project), `build/nodes/${node}/build/top.bin`)).toString('base64');
  assert.match(await build(), /Build: 3 device\(s\) built \(d1, d2, d3\), 0 failed/);
  assert.equal(new Set(nodes.map(image)).size, 3, 'three designs, three images');
  const was = Object.fromEntries(nodes.map(n => [n, image(n)]));
  await ok('write_file', { project, path: 'd2/src/gate.v', text: gate('~a') });
  assert.match(await build(), /Build: 1 device\(s\) built \(d2\), 0 failed/);
  assert.deepEqual(nodes.map(n => image(n) === was[n]), [true, false, true]);
});
