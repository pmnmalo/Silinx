// The examples on the Tang Primer 25K (#6642, its GW5A-25A): each example's CST made from the board's pins (its LEDs the Dock's two, #9792, then on J4, its
// switches on J5, its buttons on J6, its display on J6 and J3; vga on the tangprimer25k-vga), built by the Silinx toolchain
// through nextpnr-himbaechel-gowin and gowin_pack (Silinx's port, #6864) to its .fs, the board's 50 MHz met; the .fs byte for
// byte Apicula 0.32's but for the used pins' fuses (test/fixtures/gowin-pack/apicula-0.32-gw5a-25a.json: its SHA-256, and the routed design's it was made
// from; Apicula's gowin_pack given the board's --ready_as_gpio and --done_as_gpio, its LEDs on the READY and DONE pins). Their
// warnings: nextpnr's nets routed through the general routing where its dedicated routing did not reach, as many as listed
// here; nothing else (micro80's ROM, a 36-bit block SRAM, with no hold violation since #6847).
// (the pins a design uses have their own fuses alone, #11466: its .fs is Apicula 0.32's once an unused pin's are put back, asApicula032)
// (#11463: stopwatch's two-port block RAM has two more bits, as Apicula 2b32dffb sets them; checked, then its .fs is 0.32's without them: asBefore)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { EXAMPLES, GOWIN_TARGETS, targetsFor, exampleBoard, exampleUcf, exampleProject, silinxFlow } from './examples-lib.mjs';
import { routedSha } from './gowin-routed-sha.mjs';
import { asApicula032, asBefore } from './gowin-fs-lib.mjs';

const REF = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-0.32-gw5a-25a.json', import.meta.url), 'utf8')).examples;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const T25K = GOWIN_TARGETS.find(t => t.board === 'tangprimer25k');
const BUILT = EXAMPLES.filter(n => targetsFor(n, GOWIN_TARGETS).includes(T25K));
// nextpnr's warnings of each example (seed 1): "Failed to route net … using dedicated routing."
const DEDICATED = { 'gates-fpga': 2, 'traffic-fpga': 1, 'blinky-fpga': 16, 'pong-fpga': 20, 'stopwatch-fpga': 1, 'clock-fpga': 5, 'vga-fpga': 1, 'isqrt-fpga': 2, 'uart-fpga': 0, 'micro80-fpga': 2, 'lock-fpga': 2, 'selftest-fpga': 3 };
const FALLBACK = /^WARNING:Place - Failed to route net '[^']+' from \S+ to \S+ using dedicated routing\.$/;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-gowin-25k-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('the examples on the Tang Primer 25K: all of them, every port with a pin; a reference for each', () => {
  assert.deepEqual(BUILT, EXAMPLES);
  assert.deepEqual(Object.keys(REF), BUILT);
  assert.deepEqual(Object.keys(DEDICATED), BUILT);
  for (const name of BUILT) assert.deepEqual(exampleUcf(name, exampleBoard(name, T25K)).unmatched, [], name);
  assert.equal(exampleBoard('vga-fpga', T25K).board, 'tangprimer25k-vga');
});

// (#10933: the examples with the display on the + VGA board, whose build stopped at its ports with no pin before; no reference of Apicula's)
for (const name of ['isqrt-fpga', 'selftest-fpga']) test(`#10933 example ${name} on the Tang Primer 25K + VGA: every port with a pin, its .fs built, nextpnr's warnings of general routing alone`, { timeout: 600000 }, async () => {
  const t = { board: 'tangprimer25k-vga' };
  assert.deepEqual(exampleUcf(name, t).unmatched, []);
  const { dir, project } = exampleProject(name, t, tmp), job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']), log = job.lines.join('\n');
  assert.equal(job.status, 'ok', log.slice(-3000));
  assert.ok(job.lines.includes('Device: gw5a-25a-1mg121: nextpnr-himbaechel-gowin and gowin_pack.'), log.slice(0, 2000));
  assert.match(log, /Clock clk: [\d.]+ MHz \(met, 50 MHz asked\)/);
  assert.ok(fs.existsSync(path.join(dir, 'build', `${project.top}.fs`)));
  const warnings = job.lines.filter(l => /warning/i.test(l));
  assert.deepEqual(warnings.filter(l => !FALLBACK.test(l)), []);
  assert.equal(warnings.length, DEDICATED[name], warnings.join('\n'));
});

describe('the examples on the Tang Primer 25K', { concurrency: 2 }, () => {
  for (const name of BUILT) {
    test(`example ${name} on the Tang Primer 25K: a CST from the board, the Silinx toolchain builds its .fs, Apicula's byte for byte`, { timeout: 600000 }, async () => {
      const t = exampleBoard(name, T25K);
      const { dir, project } = exampleProject(name, t, tmp);
      assert.match(project.constraints, /\.cst$/);
      const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
      const log = job.lines.join('\n');
      assert.equal(job.status, 'ok', log.slice(-3000));
      assert.ok(job.lines.includes('Device: gw5a-25a-1mg121: nextpnr-himbaechel-gowin and gowin_pack.'), log.slice(0, 2000));
      // (the routed design Apicula's .fs was made from: when nextpnr or Yosys changes it, the reference is to be made again)
      assert.equal(routedSha(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'))), REF[name].routed, `${name}: the routed design is not the reference's`);
      assert.equal(sha(await asApicula032(await asBefore(`tangprimer25k ${name}`, fs.readFileSync(path.join(dir, 'build', `${project.top}.fs`))), fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'), 'utf8'))), REF[name].fs, `${name}: the .fs is not Apicula's`);
      assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.fs \\(${REF[name].fsBytes} bytes, gowin_pack in `));
      const clocked = /create_clock -name clk -period 20\.000 \[get_ports \{clk\}\]/.test(fs.readFileSync(path.join(dir, project.constraints), 'utf8'));
      assert.equal(clocked, name !== 'gates-fpga');
      if (clocked) assert.match(log, /Clock clk: [\d.]+ MHz \(met, 50 MHz asked\)/);
      const warnings = job.lines.filter(l => /warning/i.test(l));
      assert.deepEqual(warnings.filter(l => !FALLBACK.test(l)), []);
      assert.equal(warnings.length, DEDICATED[name], warnings.join('\n'));
    });
  }
});
