// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A bare FPGA (a `chip:` part) beside another device (#11297): each device's settings written on the bench, whatever
// stands beside it: top modules, pins, a sketch's firmware, a build. Before, "its board (none) has no part to place on
// the bench" for every device of the bench.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { benchFromSystem, readBenchModel, systemFileText } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';

const tmp = await scratchEnv('silinx-bare-beside-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { call, ok } = mcpTools(handle);
const BENCH = 'bench.circ.json';
const HDL = 'module top(input a, input b, output y);\n  assign y = a & b;\nendmodule\n';
const bench = parts => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'verilog', parts, wires: [] });
const partsOf = project => JSON.parse(fs.readFileSync(path.join(process.env.SILINX_WORKSPACE, project, BENCH), 'utf8')).parts;

for (const chip of ['chip:xc3s250e-cp132', 'chip:ice40hx1k-tq144']) {
  test(`a setting is written on the bench of a bare FPGA and another device, the parts kept: ${chip}`, () => {
    const parts = [{ id: 'U1', type: chip, x: 0, y: 0, label: 'c' }, { id: 'A1', type: 'arduino-uno', x: 60, y: 0, label: 'uno' }];
    for (const list of [parts, [...parts].reverse()]) {
      const text = bench(list), { system, error } = readBenchModel(text, { path: BENCH });
      assert.equal(error, undefined);
      system.nodes.find(n => n.id === 'c').module = 'top';
      system.nodes.find(n => n.id === 'uno').firmware = 'uno/build/uno.hex';
      const out = JSON.parse(systemFileText(BENCH, system, text)).parts;
      assert.deepEqual(out.map(p => [p.id, p.type, p.label, p.x, p.y]), list.map(p => [p.id, p.type, p.label, p.x, p.y]));
      assert.equal(out.find(p => p.label === 'c').module, 'top');
      assert.equal(out.find(p => p.label === 'uno').firmware, 'uno/build/uno.hex');
    }
  });
}

test('a bare FPGA not on the bench yet is placed as its chip; a node of no board and no known chip is refused', () => {
  const opts = { defOf: partDef, boardType: b => (b ? `fpga-${b}` : null) };
  const sys = chip => ({ name: 's', links: [], nodes: [{ id: 'c', kind: 'fpga', board: null, module: 'top', interfaces: [], ...(chip ? { chip } : {}) }] });
  const r = benchFromSystem(sys('xc3s250e-cp132'), {}, opts);
  assert.deepEqual(r.model?.parts.map(p => [p.type, p.label, p.module]), [['chip:xc3s250e-cp132', 'c', 'top']]);
  assert.deepEqual(r.warnings, []);
  for (const chip of [null, 'nothing-x1']) assert.deepEqual(benchFromSystem(sys(chip), {}, opts), { error: 'c: its board (none) has no part to place on the bench' });
});

test('a bare FPGA, a Basys2 and an Arduino Uno on one bench: every top module, the pins, the sketch and the builds', async () => {
  const project = 'bare';
  await ok('new_project', { name: project, start: 'multi' });
  await ok('edit_circuit', { project, path: BENCH, operations: [['chip:ice40hx1k-tq144', 'c'], ['fpga-basys2', 'b'], ['arduino-uno', 'uno']].map(([type, label], i) => ({ op: 'add', type, at: [i * 200, 0], label })) });
  for (const node of ['c', 'b']) {
    await ok('write_file', { project, path: `${node}/src/top.v`, text: HDL });
    assert.equal((await ok('set_top', { project, node, top: 'top' })).data.node, node);
  }
  const pins = await ok('pin_planning', { project, node: 'c', pins: { a: '1', b: '2', y: '3' } });
  assert.deepEqual([pins.data.assigned, pins.data.unassigned.length], [3, 0]);
  await ok('pin_planning', { project, node: 'b', pins: { a: 'P11', b: 'L3', y: 'M5' } });
  for (const node of ['c', 'b']) assert.equal(partsOf(project).find(p => p.label === node).module, 'top');
  assert.equal(partsOf(project).find(p => p.label === 'c').constraints, pins.data.path);
  // (the chip's own build on a bench of several devices is refused by decision: core/bench-fpga-project.js chipNotRun)
  const built = await ok('run_process', { project, process: 'bitstream', toolchain: 'silinx', node: 'b', log_lines: 1000 });
  assert.deepEqual(built.text.match(/(WARNING|ERROR).*/g), null);
  // (the Uno's firmware set, so that it runs)
  await ok('write_file', { project, path: 'uno/src/uno.ino', text: 'void setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, HIGH); }\n' });
  await ok('set_top', { project, node: 'uno', top: 'uno/src/uno.ino' });
  const fw = await call('run_process', { project, process: 'firmware', node: 'uno' });
  assert.doesNotMatch(fw.text, /has no part to place/);
  assert.equal(fw.isError, false, fw.text);
  assert.match(partsOf(project).find(p => p.label === 'uno').firmware, /\.hex$/);
});
