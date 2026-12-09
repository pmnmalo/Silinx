// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's bench holds (#7892, core/project-devices.js): the bench asked, not the project's kind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ON_BENCH, devicesOnBench, noDevice, oneFpga } from '../core/project-devices.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { missingBench, benchWithBoard, benchWithoutBoards } from '../core/project-bench.js';
import { projectFromBench } from '../core/device-settings.js';
import { projectJsonText } from '../core/project-defaults.js';
import { CIRCUIT_ORDER } from '../core/examples.js';
import { isSystemProject } from '../core/project-kind.js';
import { mcuBoard } from '../core/system-doc.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const bench = (parts) => JSON.stringify({ name: 'bench', parts, wires: [] });
const FPGA = { name: 'f', profile: 'fpga', board: 'basys2', device: { part: 'xc3s250e', package: 'cp132', speed: '-4' }, top: 'top', files: [] };

test('the examples: no device on a Circuit example\'s bench, one FPGA on an FPGA example\'s, as their benches are made', () => {
  let n = 0;
  for (const ex of fs.readdirSync(path.join(ROOT, 'examples')).filter((e) => fs.existsSync(path.join(ROOT, 'examples', e, 'silinx.json')))) {
    const pj = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', ex, 'silinx.json'), 'utf8'));
    if (isSystemProject(pj) || mcuBoard(pj.board)) continue;   // (their benches theirs already, made otherwise)
    const read = projectFromBench(pj, missingBench(pj, []).text);
    const circuit = CIRCUIT_ORDER.includes(ex);
    assert.deepEqual([noDevice(read), oneFpga(read), devicesOnBench(read).length], [circuit, !circuit, circuit ? 0 : 1], ex);
    n++;
  }
  assert.ok(n >= 18, `${n} examples`);
});

test('#7892 regression: a single device whose board was taken off its bench has no device (its profile FPGA, its flow hidden)', () => {
  const text = missingBench(FPGA, []).text;
  assert.deepEqual([noDevice(projectFromBench(FPGA, text)), oneFpga(projectFromBench(FPGA, text))], [false, true]);
  const off = benchWithoutBoards(text).text;
  const pj = projectFromBench(FPGA, off);
  // (its profile says FPGA: the old rule, isDesignOnly, said it had one)
  assert.equal(pj.profile, 'fpga');
  assert.deepEqual([noDevice(pj), oneFpga(pj), devicesOnBench(pj)], [true, false, []]);
});

test('a circuit\'s bench given a board has a device; a board and a chip, or a processor board, is no FPGA of its own', () => {
  const circuit = { name: 'c', profile: 'logic', files: [] };
  const text = missingBench(circuit, []).text;
  assert.deepEqual([noDevice(withBenchDevices(circuit, text)), oneFpga(withBenchDevices(circuit, text))], [true, false]);
  const placed = withBenchDevices(circuit, benchWithBoard(text, 'basys2', FPGA.device));
  // (its profile still Digital Logic: the bench says what it is)
  assert.deepEqual([noDevice(placed), oneFpga(placed), placed[ON_BENCH].map((d) => d.kind)], [false, true, ['fpga']]);
  const two = withBenchDevices(FPGA, bench([{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0 }, { id: 'U1', type: 'chip:xc3s250e-cp132', x: 40, y: 0 }]));
  assert.deepEqual([noDevice(two), oneFpga(two), two[ON_BENCH].map((d) => d.kind)], [false, false, ['fpga', 'chip']]);
  const chip = withBenchDevices(FPGA, bench([{ id: 'U1', type: 'chip:xc3s250e-cp132', x: 0, y: 0 }]));
  assert.deepEqual([noDevice(chip), oneFpga(chip)], [false, true]);
});

test('a description read without its bench (or one that does not read): its profile, as it was kept', () => {
  assert.deepEqual([{ kind: 'design' }, { profile: 'logic' }, FPGA, {}, null, undefined].map(noDevice), [true, true, false, false, false, false]);
  assert.deepEqual([{ profile: 'logic' }, FPGA, { profile: 'system' }].map(oneFpga), [false, true, false]);
  for (const t of [null, 'not json', '{"parts": 3}', '[]']) assert.equal(withBenchDevices(FPGA, t), FPGA, String(t));
  assert.equal(devicesOnBench(FPGA), null);
});

test('the bench\'s devices are never written: silinx.json as it was', () => {
  const pj = projectFromBench(FPGA, missingBench(FPGA, []).text);
  assert.equal(pj[ON_BENCH].length, 1);
  const json = JSON.parse(projectJsonText('f', pj));
  assert.equal(ON_BENCH in json, false);
  const { [ON_BENCH]: devs, ...rest } = pj;
  assert.equal(devs.length, 1);
  assert.equal(projectJsonText('f', pj), projectJsonText('f', rest));
});

test('#7925 devices each in its folder, by the bench: some device and not one FPGA alone whose project holds its constraints file; read without its bench, its profile', async () => {
  const { devicesApart } = await import('../core/project-devices.js');
  const on = (pj, ...devs) => ({ ...pj, [ON_BENCH]: devs });
  const F = { id: 'basys2', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }, U = { id: 'uno', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' };
  // (whatever the profile: a System's with nothing on its bench has none apart; a Digital Logic one given two, its own)
  assert.deepEqual([on({ profile: 'system' }), on({ profile: 'logic' }, F, U), on({ profile: 'fpga', constraints: 'constraints/top.ucf' }, F), on({ profile: 'system' }, F), on({ profile: 'embedded' }, U)].map(devicesApart),
    [false, true, false, true, true]);
  assert.deepEqual([{ profile: 'system' }, { profile: 'embedded' }, FPGA, { profile: 'logic' }].map(devicesApart), [true, true, false, false]);
});
