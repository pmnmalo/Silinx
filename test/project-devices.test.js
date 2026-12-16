// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's bench holds (#7892, core/project-devices.js): the bench asked, not the project's kind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ON_BENCH, devicesOnBench, noDevice, oneFpga, oneDevice, severalDevices, systemOnBench, benchHoldsText } from '../core/project-devices.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { missingBench, benchWithBoard } from '../core/project-bench.js';
import { projectFromBench } from '../core/device-settings.js';
import { projectJsonText } from '../core/project-defaults.js';
import { CIRCUIT_ORDER } from '../core/examples.js';
import * as kind from '../core/project-kind.js';
import { mcuBoard, FOLDER_BENCH_PATH } from '../core/bench-doc.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const bench = (parts) => JSON.stringify({ name: 'bench', parts, wires: [] });
// the bench `text` with its boards' parts taken off (as the user deletes them)
const withoutBoards = (text) => { const m = JSON.parse(text); return JSON.stringify({ ...m, parts: m.parts.filter((p) => !/^fpga-/.test(p.type)) }); };
const FPGA = { name: 'f', profile: 'fpga', board: 'basys2', device: { part: 'xc3s250e', package: 'cp132', speed: '-4' }, top: 'top', files: [] };

test('the examples: no device on a Circuit example\'s bench, one FPGA on an FPGA example\'s, as their benches are made', () => {
  let n = 0;
  for (const ex of fs.readdirSync(path.join(ROOT, 'examples')).filter((e) => fs.existsSync(path.join(ROOT, 'examples', e, 'silinx.json')))) {
    const pj = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', ex, 'silinx.json'), 'utf8'));
    // (read with its bench, #7925: a project read without it is one FPGA's)
    const benchFile = path.join(ROOT, 'examples', ex, FOLDER_BENCH_PATH);
    const text = fs.existsSync(benchFile) ? fs.readFileSync(benchFile, 'utf8') : null;
    if (systemOnBench(withBenchDevices(pj, text)) || mcuBoard(pj.board)) continue;   // (their benches theirs already, made otherwise)
    const read = projectFromBench(pj, text ?? missingBench(pj, []).text);
    const circuit = CIRCUIT_ORDER.includes(ex);
    assert.deepEqual([noDevice(read), oneFpga(read), devicesOnBench(read).length], [circuit, !circuit, circuit ? 0 : 1], ex);
    n++;
  }
  assert.ok(n >= 18, `${n} examples`);
});

test('#7892 regression: a single device whose board was taken off its bench has no device (its profile FPGA, its flow hidden)', () => {
  const text = missingBench(FPGA, []).text;
  assert.deepEqual([noDevice(projectFromBench(FPGA, text)), oneFpga(projectFromBench(FPGA, text))], [false, true]);
  const off = withoutBoards(text);
  assert.notEqual(off, text);
  const pj = projectFromBench(FPGA, off);
  // (its description says FPGA: the old rule, isDesignOnly, said it had one)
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

test('#7925 a description read without its bench (or one that does not read): one FPGA\'s, whatever its stored profile or kind', () => {
  assert.deepEqual([{ kind: 'design' }, { profile: 'logic' }, FPGA, {}, null, undefined].map(noDevice), [false, false, false, false, false, false]);
  assert.deepEqual([{ profile: 'logic' }, FPGA, { profile: 'system' }, { kind: 'system' }].map(oneFpga), [true, true, true, true]);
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

test('#7925 devices each in its folder, by the bench: some device and not one FPGA alone whose project holds its constraints file; read without its bench, not (one FPGA\'s)', async () => {
  const { devicesApart } = await import('../core/project-devices.js');
  const on = (pj, ...devs) => ({ ...pj, [ON_BENCH]: devs });
  const F = { id: 'basys2', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }, U = { id: 'uno', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' };
  // (whatever the profile: a System's with nothing on its bench has none apart; a Digital Logic one given two, its own)
  assert.deepEqual([on({ profile: 'system' }), on({ profile: 'logic' }, F, U), on({ profile: 'fpga', constraints: 'constraints/top.ucf' }, F), on({ profile: 'system' }, F), on({ profile: 'embedded' }, U)].map(devicesApart),
    [false, true, false, true, true]);
  assert.deepEqual([{ profile: 'system' }, { profile: 'embedded' }, FPGA, { profile: 'logic' }, { kind: 'system' }].map(devicesApart), [false, false, false, false, false]);
});

test('#7925 A3 oneDevice, severalDevices, systemOnBench: the bench asked (whatever its description says)', () => {
  const on = (pj, ...devs) => ({ ...pj, [ON_BENCH]: devs });
  const F = { id: 'basys2', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }, C = { id: 'U1', kind: 'chip', board: null, type: 'chip:xc3s250e-cp132' };
  const U = { id: 'uno', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' }, T = { id: 'T1', kind: 'instrument', board: null, type: 'node:terminal' };
  const benches = [on({ profile: 'system' }), on({ profile: 'logic' }, F), on({}, C), on({ profile: 'fpga' }, U), on({}, T), on({ profile: 'fpga' }, F, U), on({}, F, C)];
  assert.deepEqual(benches.map(oneDevice), [false, true, true, true, false, false, false]);
  assert.deepEqual(benches.map(severalDevices), [false, false, false, false, true, true, true]);
  // (a processor board alone a System's machinery, #5874; an FPGA or a chip alone not)
  assert.deepEqual(benches.map(systemOnBench), [false, false, false, true, true, true, true]);
  assert.equal(kind.systemOnBench, systemOnBench, 'project-kind.js gives project-devices.js\'s systemOnBench (#8645, isSystemProject before)');
  assert.equal(kind.isSystemProject, undefined, 'no name of a type of project (#8645)');
  // (read from a bench: a processor board's, a board and a chip)
  const uno = withBenchDevices({ name: 'u' }, bench([{ id: 'U1', type: 'arduino-uno', x: 0, y: 0 }]));
  assert.deepEqual([uno[ON_BENCH].map((d) => d.kind), oneDevice(uno), severalDevices(uno), systemOnBench(uno)], [['mcu'], true, false, true]);
  const two = withBenchDevices({ name: 't' }, bench([{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0 }, { id: 'U1', type: 'chip:xc3s250e-cp132', x: 40, y: 0 }]));
  assert.deepEqual([oneDevice(two), severalDevices(two), systemOnBench(two)], [false, true, true]);
});

test('#7925 oneDevice, severalDevices, systemOnBench read without the bench: one FPGA\'s, whatever the description says', () => {
  const said = [{ profile: 'logic' }, { kind: 'design' }, FPGA, {}, { profile: 'system', board: 'arduino-uno' }, { profile: 'embedded', board: 'pico' }, { profile: 'system', board: null }, { kind: 'system' }, null];
  assert.deepEqual(said.map(oneDevice), said.map(() => true));
  assert.deepEqual(said.map(severalDevices), said.map(() => false));
  assert.deepEqual(said.map(systemOnBench), said.map(() => false));
});

test('#7925 benchHoldsText: what the bench holds, as Open Project\'s list says it (no type of project)', () => {
  const on = (pj, ...devs) => ({ ...pj, [ON_BENCH]: devs });
  const F = { id: 'basys2', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }, C = { id: 'U1', kind: 'chip', board: null, type: 'chip:xc3s250e-cp132' };
  const U = { id: 'uno', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' }, T = { id: 'T1', kind: 'instrument', board: null, type: 'node:terminal' };
  // (no device, whatever its profile; one device its board, a chip's the project's own board, else none; several their count)
  assert.deepEqual([on({ profile: 'system' }), on({ board: 'nexys2' }, F), on({}, U), on({ board: 'basys2' }, C), on({}, C), on({}, F, U), on({}, F, U, T)].map(benchHoldsText),
    ['no device', 'basys2', 'arduino-uno', 'basys2', '', '2 devices', '3 devices']);
  // (read without its bench: its board, '' with none, whatever its stored profile or kind)
  assert.deepEqual([FPGA, { profile: 'logic' }, { kind: 'system', board: null }, null].map(benchHoldsText), ['basys2', '', '', '']);
  // (read from a bench)
  assert.equal(benchHoldsText(withBenchDevices({ name: 't' }, bench([{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0 }, { id: 'U1', type: 'arduino-uno', x: 40, y: 0 }]))), '2 devices');
  assert.equal(benchHoldsText(withBenchDevices({ name: 'c' }, bench([]))), 'no device');
});
