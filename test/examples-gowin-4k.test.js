// The examples on the Tang Nano 4K (#6961, its GW1NSR-4C): each example's CST made from the board's pins (its display on P7, its
// point on P6; its first LED the board's, #9792, the others, its switches, BTN2 and BTN3 on P6, BTN0 and BTN1 its keys; vga on the tangnano4k-vga, on P7), each pin at its bank's
// voltage, built by the Silinx toolchain through nextpnr-himbaechel-gowin and gowin_pack (Silinx's port) to its .fs, the board's
// 27 MHz met; the .fs byte for byte Apicula 0.32's (test/fixtures/gowin-pack/apicula-0.32-gw1ns-4.json: its SHA-256, and the
// routed design's it was made from). No warnings. Not isqrt nor micro80 (8 switches: the board's headers have room for 4), nor
// uart (no UART on the board).
// (#11463: stopwatch's two-port block RAM has two more bits, as Apicula 2b32dffb sets them; checked, then its .fs is 0.32's without them: asBefore; #11835: the inputs' PCI clamp is on, off in 0.32: withoutClamp)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { EXAMPLES, GOWIN_TARGETS, targetsFor, exampleBoard, exampleUcf, exampleProject, silinxFlow } from './examples-lib.mjs';
import { routedSha } from './gowin-routed-sha.mjs';
import { asBefore, withoutClamp } from './gowin-fs-lib.mjs';
import { escRegExp } from '../core/escape.js';

const REF = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-0.32-gw1ns-4.json', import.meta.url), 'utf8')).examples;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const T4K = GOWIN_TARGETS.find(t => t.board === 'tangnano4k');
const BUILT = EXAMPLES.filter(n => targetsFor(n, GOWIN_TARGETS).includes(T4K));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-gowin-4k-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('the examples on the Tang Nano 4K: all but isqrt, uart, micro80 and selftest, every port with a pin; a reference for each', () => {
  assert.deepEqual(BUILT, EXAMPLES.filter(n => !['isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'selftest-fpga'].includes(n)));
  assert.deepEqual(Object.keys(REF), BUILT);
  for (const name of BUILT) assert.deepEqual(exampleUcf(name, exampleBoard(name, T4K)).unmatched, [], name);
  // (of the ones left out, selftest's and micro80's switches 4..7, uart's rx and tx have no pin; isqrt's have, built below, #10932)
  assert.deepEqual(['isqrt-fpga', 'uart-fpga', 'micro80-fpga'].map(n => exampleUcf(n, T4K).unmatched), [[], ['rx', 'tx'], ['sw[4..]']]);
  assert.deepEqual(exampleUcf('selftest-fpga', T4K).unmatched, ['sw[4..]']);
  assert.equal(exampleBoard('vga-fpga', T4K).board, 'tangnano4k-vga');
});

describe('the examples on the Tang Nano 4K', { concurrency: 2 }, () => {
  for (const name of BUILT) {
    test(`example ${name} on the Tang Nano 4K: a CST from the board, the Silinx toolchain builds its .fs, Apicula's byte for byte`, { timeout: 600000 }, async () => {
      const t = exampleBoard(name, T4K);
      const { dir, project } = exampleProject(name, t, tmp);
      assert.match(project.constraints, /\.cst$/);
      const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
      const log = job.lines.join('\n');
      assert.equal(job.status, 'ok', log.slice(-3000));
      assert.ok(job.lines.includes('Device: gw1nsr-4c-6qn48: nextpnr-himbaechel-gowin and gowin_pack.'), log.slice(0, 2000));
      // (the routed design Apicula's .fs was made from: when nextpnr or Yosys changes it, the reference is to be made again)
      assert.equal(routedSha(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'))), REF[name].routed, `${name}: the routed design is not the reference's`);
      assert.equal(sha(await asBefore(`tangnano4k ${name}`, await withoutClamp(fs.readFileSync(path.join(dir, 'build', `${project.top}.fs`)), fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'), 'utf8'), 'GW1NS-4'))), REF[name].fs, `${name}: the .fs is not Apicula's`);
      assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.fs \\(${REF[name].fsBytes} bytes, gowin_pack in `));
      const cst = fs.readFileSync(path.join(dir, project.constraints), 'utf8');
      const clocked = /create_clock -name clk -period 37\.037 \[get_ports \{clk\}\]/.test(cst);
      assert.equal(clocked, name !== 'gates-fpga');
      if (clocked) assert.match(log, /Clock clk: [\d.]+ MHz \(met, 27 MHz asked\)/);
      // (each pin at its bank's voltage: bank 3 at 1.8 V, the HDMI's bank 2 at 2.5 V, bank 1 at 3.3 V)
      for (const [pin, std] of [['17', 'LVCMOS18'], ['30', 'LVCMOS25'], ['10', 'LVCMOS33'], ['14', 'LVCMOS18']]) {
        const net = new RegExp(`IO_LOC "([^"]+)" ${pin};`).exec(cst)?.[1];
        if (net) assert.match(cst, new RegExp(`IO_PORT "${escRegExp(net)}" IO_TYPE=${std}\\b`), `${name}: pin ${pin}`);
      }
      assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
    });
  }
});

// (#10932: the examples whose switches 4 to 7 or serial port are on pins the design leaves free, core/spare-parts.js: built, with no reference
// of Apicula's yet)
for (const name of ['isqrt-fpga']) test(`#10932 example ${name} on the Tang Nano 4K: every port with a pin, its .fs built, nextpnr's two warnings of general routing`, { timeout: 600000 }, async () => {
  const { dir, project } = exampleProject(name, T4K, tmp), job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']), log = job.lines.join('\n');
  assert.equal(job.status, 'ok', log.slice(-3000));
  assert.ok(job.lines.includes('Device: gw1nsr-4c-6qn48: nextpnr-himbaechel-gowin and gowin_pack.'), log.slice(0, 2000));
  assert.match(log, /Clock clk: [\d.]+ MHz \(met, 27 MHz asked\)/);
  // (nextpnr's: two of the switches' nets on its general routing, as others are on the Tang Nano 9K, test/examples-gowin.test.js)
  const warnings = job.lines.filter(l => /warning/i.test(l));
  assert.equal(warnings.length, 2, warnings.join('\n'));
  assert.deepEqual(warnings.filter(l => !/^WARNING:Place - Failed to route net 'swon\[\d\]' from \S+ to \S+ using dedicated routing\.$/.test(l)), []);
});
