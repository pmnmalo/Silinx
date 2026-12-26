// The examples on the Tang Nano 20K (#6641, its GW2AR-18C): each example's CST made from the board's pins (its display on J6,
// its anodes on J5, #8770; its LEDs LED0..LED5 then J5's, its switches on J5; BTN0 and BTN1 its S1 and S2), built by the Silinx toolchain
// through nextpnr-himbaechel-gowin and gowin_pack (Silinx's port) to its .fs, the board's 27 MHz met, no warning; the .fs byte for
// byte Apicula 0.32's (test/fixtures/gowin-pack/apicula-0.32-gw2ar-18c.json: its SHA-256, and the routed design's it was made
// from). vga on the Tang Nano 20K + VGA (#10936), built with no warning, no reference of Apicula's made for it. micro80's ROM, a 36-bit block SRAM, with no hold violation (#6847: nextpnr's chip
// database corrected, test/gowin-chipdb-timing.test.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { EXAMPLES, GOWIN_TARGETS, targetsFor, exampleBoard, exampleUcf, exampleProject, silinxFlow } from './examples-lib.mjs';
import { routedSha } from './gowin-routed-sha.mjs';

const REF = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-0.32-gw2ar-18c.json', import.meta.url), 'utf8')).examples;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const T20K = GOWIN_TARGETS.find(t => t.board === 'tangnano20k');
const ALL = EXAMPLES.filter(n => targetsFor(n, GOWIN_TARGETS).includes(T20K)), BUILT = ALL.filter(n => n !== 'vga-fpga');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-gowin-20k-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('the examples on the Tang Nano 20K: every port with a pin, vga\'s on its + VGA board; a reference for each but vga', () => {
  assert.deepEqual(ALL, EXAMPLES);
  assert.deepEqual(Object.keys(REF), BUILT);
  for (const name of ALL) assert.deepEqual(exampleUcf(name, exampleBoard(name, T20K)).unmatched, [], name);
});

describe('the examples on the Tang Nano 20K', { concurrency: 2 }, () => {
  for (const name of BUILT) {
    test(`example ${name} on the Tang Nano 20K: a CST from the board, the Silinx toolchain builds its .fs, Apicula's byte for byte`, { timeout: 600000 }, async () => {
      const { dir, project } = exampleProject(name, T20K, tmp);
      assert.match(project.constraints, /\.cst$/);
      const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
      const log = job.lines.join('\n');
      assert.equal(job.status, 'ok', log.slice(-3000));
      assert.ok(job.lines.includes('Device: gw2ar-18c-8qn88: nextpnr-himbaechel-gowin and gowin_pack.'), log.slice(0, 2000));
      // (the routed design Apicula's .fs was made from: when nextpnr or Yosys changes it, the reference is to be made again)
      assert.equal(routedSha(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'))), REF[name].routed, `${name}: the routed design is not the reference's`);
      assert.equal(sha(fs.readFileSync(path.join(dir, 'build', `${project.top}.fs`))), REF[name].fs, `${name}: the .fs is not Apicula's`);
      assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.fs \\(${REF[name].fsBytes} bytes, gowin_pack in `));
      if (name !== 'gates-fpga') assert.match(log, /Clock clk: [\d.]+ MHz \(met, 27 MHz asked\)/);
      assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
    });
  }
});

test('#10936 vga-fpga on the Tang Nano 20K + VGA: its .fs, the 27 MHz met, no warning', { timeout: 600000 }, async () => {
  const { dir, project } = exampleProject('vga-fpga', { board: 'tangnano20k-vga' }, tmp);
  const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']), log = job.lines.join('\n');
  assert.equal(job.status, 'ok', log.slice(-3000));
  assert.match(log, /Bitstream: build\/vga\.fs \(4618782 bytes, gowin_pack in /);
  assert.match(log, /Clock clk: [\d.]+ MHz \(met, 27 MHz asked\)/);
  assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
});
