// The examples built on the boards (#6991: test/examples.test.js's, a test file within 15 minutes): the Spartan-3E's and the
// Spartan-6's (boardTests: examples.test.js the Basys2's, examples-nexys2, examples-nexys2-1200, examples-nexys3, examples-atlys and
// examples-mimas-v2 the others'), the iCE40's (ice40BoardTests: examples-nexys3.test.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, targetsOf, S3E_KIT_TARGETS, ICE40_TARGETS, targetsFor, exampleBoard, targetName, exampleProject, silinxFlow, expectedWarnings, isNotMet } from './examples-lib.mjs';

// known failures, with their issue: the test still runs, as a todo
const KNOWN = {};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-'));
// the shipped device descriptions, never ones built in the user's ~/.silinx/devices
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
/** The examples on the boards of the Spartan-3E and the Spartan-6 named (TARGETS' board: basys2, nexys2, nexys3, atlys, mimas-v2; S3E_KIT_TARGETS', s3e-starter);
 *  `variant`: a board's targets of this variant alone (the Nexys2's two, a file each, #10331). */
export function boardTests(boards, { variant = null } = {}) {
  // two builds at a time: each runs in its own process (server/open-flow-run.js), and one after another
  // they took most of the unit tests' time
  describe('the examples on every board', { concurrency: 2 }, () => {
    for (const name of EXAMPLES) {
      for (const t of [...targetsOf(name), ...targetsFor(name, S3E_KIT_TARGETS)].filter(x => boards.includes(x.board) && (!variant || !x.variant || x.variant === variant))) {
        test(`example ${name} on the ${targetName(t)}: the Silinx toolchain builds the bitstream, its board's warnings alone`, { timeout: 600000, todo: KNOWN[`${name}-${targetName(t)}`] || KNOWN[name] }, async () => {
          const { dir, project } = exampleProject(name, t, tmp);
          const job = await silinxFlow(dir, project);
          const log = job.lines.join('\n');
          assert.equal(job.status, 'ok', log.slice(-3000));
          // (the Spartan-6's parts, #732: the steps the toolchain has for them, every one the test runs)
          // (its speed grade the board's: the Mimas V2's -2, #7066)
          assert.match(log, project.device.family === 'spartan6' ? new RegExp(`Device: ${project.device.part}${project.device.package}${project.device.speed}: the Spartan-6: synthesis, `)
            : new RegExp(`Device: ${project.device.part}${project.device.package}-4: device description \\(shipped with Silinx\\) and bit database\\.`));
          assert.match(log, /All signals are completely routed\./);
          assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.bit \\(\\d+ bytes, every feature in the bit database\\)`));
          // a combinational example (gates) has no clock, so no PERIOD constraint to meet
          // (one that does not meet its clock, NOT_MET: exactly as expected, in expectedWarnings)
          if (isNotMet(name, t.board)) assert.doesNotMatch(log, /constraints were met/);
          else if (/PERIOD/.test(fs.readFileSync(path.join(dir, project.constraints), 'utf8'))) assert.match(log, /All constraints were met\./);
          else assert.match(log, /No timing constraints \(PERIOD\) in the UCF\./);
          assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), expectedWarnings(name, t.board, job.lines));
        });
      }
    }
  });
}

// (#2517) the examples on the iCEBreaker: the display and the switches on its Pmods, vga on its PmodVGA; the ports the
// board has no pin for (5 LEDs, three more on the pins of switches 1 to 3 in stopwatch and uart, which leave them free, #10934; 3 buttons, the PmodSWT's
// 4 switches), each warned, by Silinx and by nextpnr; on the iCEstick
// (#6637) too. (#6638) the UPduino v3's: every port of the two it builds on a pin of its headers, no warning
const LEDS = ['led[5]', 'led[6]', 'led[7]'];
const ICEBREAKER_NO_PIN = { 'gates-fpga': [], 'traffic-fpga': LEDS, 'blinky-fpga': LEDS, 'pong-fpga': ['btn[3]', ...LEDS], 'stopwatch-fpga': ['btn[3]'], 'clock-fpga': ['btn[3]', ...LEDS],
  'vga-fpga': ['sw', 'btn[3]'], 'isqrt-fpga': ['sw[4]', 'sw[5]', 'sw[6]', 'sw[7]'], 'uart-fpga': [], 'micro80-fpga': ['sw[4]', 'sw[5]', 'sw[6]', 'sw[7]', ...LEDS], 'lock-fpga': LEDS,
  'selftest-fpga': ['sw[4]', 'sw[5]', 'sw[6]', 'sw[7]', 'btn[3]', ...LEDS] };
// (#6637) the iCEstick: its 8 switches and 4 buttons on its headers, its 5 LEDs: led[5..7] alone warned (none on gates, vga
// and isqrt, which light no more than 5); its HX1K's .bin
const ICESTICK_NO_PIN = Object.fromEntries(EXAMPLES.map(n => [n, ['gates-fpga', 'vga-fpga', 'isqrt-fpga'].includes(n) ? [] : LEDS]));
const ICE40_NO_PIN = { icebreaker: ICEBREAKER_NO_PIN, 'icebreaker-vga': ICEBREAKER_NO_PIN, icestick: ICESTICK_NO_PIN, 'icestick-vga': ICESTICK_NO_PIN,
  // (#10933)
  upduino: Object.fromEntries(EXAMPLES.map(n => [n, []])), 'upduino-vga': { 'vga-fpga': [] } };
const ICE40_BIN = { icebreaker: 104090, 'icebreaker-vga': 104090, icestick: 32220, 'icestick-vga': 32220, upduino: 104090, 'upduino-vga': 104090 };
/** The examples on the iCE40's boards. */
export function ice40BoardTests() {
  describe('the examples on the iCE40\'s boards', { concurrency: 2 }, () => {
    for (const name of EXAMPLES) {
      for (const t of targetsFor(name, ICE40_TARGETS).map(x => exampleBoard(name, x))) {
        test(`example ${name} on the ${targetName(t)}: a PCF from the board, the Silinx toolchain builds the .bin, the ports with no pin warned`, { timeout: 600000 }, async () => {
          const { dir, project } = exampleProject(name, t, tmp);
          assert.match(project.constraints, /\.pcf$/);
          const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
          const log = job.lines.join('\n');
          assert.equal(job.status, 'ok', log.slice(-3000));
          assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.bin \\(${ICE40_BIN[t.board]} bytes, icepack\\)`));
          // a clocked example: the board's 12 MHz met
          const clocked = /set_frequency clk 12/.test(fs.readFileSync(path.join(dir, project.constraints), 'utf8'));
          assert.equal(clocked, name !== 'gates-fpga');
          // (vga's on both, #10609: its pixels' clock alone, made by the PLL, 25.125 MHz, which nextpnr rounds up to 25.14; the
          // board's 12 MHz goes to the PLL only, with no flip-flop on it to time)
          if (name === 'vga-fpga') assert.deepEqual(job.lines.filter(l => /^Clock /.test(l)).map(l => l.replace(/: [\d.]+ MHz/, ': F')), ['Clock pclk: F (met, 25.14 MHz asked)']);
          else if (clocked) assert.match(log, /Clock clk\S*: [\d.]+ MHz \(met, 12 MHz asked\)/);
          const no = ICE40_NO_PIN[t.board][name];
          assert.deepEqual(job.lines.filter(l => /warning/i.test(l)).sort(), [
            ...no.map(p => `WARNING:Place - the port ${p} has no pin (set_io in the PCF): nextpnr places it anywhere.`),
            ...no.map(p => `WARNING:Place - IO '${p}' is unconstrained in PCF and will be automatically placed`)].sort());
        });
      }
    }
  });
}
