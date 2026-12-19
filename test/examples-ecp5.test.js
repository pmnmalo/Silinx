// The examples on the ECP5's boards (#2302): each example's LPF made from the board's pins (the ULX3S's display on its GPIO
// header; vga on the ULX3S with its VGA on the header, ulx3s-vga; the OrangeCrab's, #6639, on its Feather headers, vga on the
// orangecrab-vga), built by the Silinx toolchain to its .bit through nextpnr-ecp5 and ecppack, the board's clock met; the
// ports the board has no pin for warned, by Silinx and by nextpnr (the ULX3S: isqrt's and micro80's sw<4..7>; the
// OrangeCrab: led<2..7>, btn<2..3>, sw<4..7> and the UART), every other example with no warning. The Colorlight i5 (#6640, its
// LFE5U-25F): every port of every example (vga's too) on its extension board's Pmods (the LEDs the module's D2, then P5's,
// #8481), no warning. The ULX3S's 12F, 25F and 45F (#8958): its 85F's pins and warnings, each size's device and bitstream.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, ECP5_TARGETS, exampleBoard, targetName, exampleProject, exampleUcf, silinxFlow } from './examples-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-ecp5-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const bits = (p, from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${p}[${from + i}]`);
const SW = bits('sw', 4, 7), LED = bits('led', 2, 7), BTN = bits('btn', 2, 3);
// each board's ports with no pin, by example (the ranges exampleUcf reports, and the ports nextpnr warns of)
const NO_PIN = {
  ulx3s: { 'isqrt-fpga': [['sw[4..]'], SW], 'micro80-fpga': [['sw[4..]'], SW], 'selftest-fpga': [['sw[4..]'], SW] },
  orangecrab: {
    'traffic-fpga': [['led[2..]'], LED], 'blinky-fpga': [['led[2..]'], LED],
    'pong-fpga': [['btn[2..]', 'led[2..]'], [...BTN, ...LED]], 'stopwatch-fpga': [['btn[2..]', 'led[2..]'], [...BTN, ...LED]],
    'clock-fpga': [['btn[2..]', 'led[2..]'], [...BTN, ...LED]], 'isqrt-fpga': [['sw[4..]'], SW],
    'uart-fpga': [['rx', 'tx', 'led[2..]'], ['rx', 'tx', ...LED]], 'micro80-fpga': [['sw[4..]', 'led[2..]'], [...SW, ...LED]],
    'lock-fpga': [['btn[2..]', 'led[2..]'], ['btn[2]', ...LED]], 'selftest-fpga': [['sw[4..]', 'btn[2..]', 'led[2..]'], [...SW, ...BTN, ...LED]],
  },
  'colorlight-i5': {},
};
const noPin = (t, name) => NO_PIN[t.board.replace(/-vga$/, '')][name] || [[], []];
// each board's device, clock and bitstream's size (a block RAM's initial values adding to it)
const BOARD = {
  ulx3s: { device: 'lfe5u-85f-6cabga381', mhz: 25, bit: 1927725, bitOf: { 'stopwatch-fpga': 1930043, 'micro80-fpga': 1932361 } },
  orangecrab: { device: 'lfe5u-25f-8csfbga285', mhz: '48.000768', bit: 582370, bitOf: { 'stopwatch-fpga': 584688, 'micro80-fpga': 587006 } },
  'colorlight-i5': { device: 'lfe5u-25f-6cabga381', mhz: 25, bit: 582369, bitOf: { 'stopwatch-fpga': 584687, 'micro80-fpga': 587005 } },
  // the ULX3S's other sizes (#8958): the 12F's die the 25F's, its bitstream as long
  'ulx3s-12f': { device: 'lfe5u-12f-6cabga381', mhz: 25, bit: 582369, bitOf: { 'stopwatch-fpga': 584687, 'micro80-fpga': 587005 } },
  'ulx3s-25f': { device: 'lfe5u-25f-6cabga381', mhz: 25, bit: 582369, bitOf: { 'stopwatch-fpga': 584687, 'micro80-fpga': 587005 } },
  'ulx3s-45f': { device: 'lfe5u-45f-6cabga381', mhz: 25, bit: 1032325, bitOf: { 'stopwatch-fpga': 1034643, 'micro80-fpga': 1036961 } },
};
// a target's entry of BOARD: its variant's, its -vga board's its own board's
const boardOf = t => BOARD[[t.board.replace(/-vga$/, ''), t.variant].filter(Boolean).join('-')];

test('the examples\' ports on the ECP5\'s boards: every one with a pin but those the board lacks', () => {
  for (const t of ECP5_TARGETS) {
    for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, exampleBoard(name, t)).unmatched, noPin(t, name)[0], `${name} on ${t.board}`);
  }
  assert.deepEqual(exampleBoard('vga-fpga', ECP5_TARGETS[0]), { board: 'ulx3s-vga' });
  assert.deepEqual(exampleBoard('vga-fpga', ECP5_TARGETS[1]), { board: 'orangecrab-vga' });
  // (#8958) the ULX3S's sizes: vga on the ulx3s-vga of the same size
  for (const v of ['12f', '25f', '45f']) assert.deepEqual(exampleBoard('vga-fpga', { board: 'ulx3s', variant: v }), { board: 'ulx3s-vga', variant: v });
});

const I5 = ECP5_TARGETS.find(t => t.board === 'colorlight-i5');
test('#6640 the examples\' ports on the Colorlight i5: every one with a pin, the LEDs the module\'s D2 then P5\'s for a top with LED_LOW (#8481, #8542)', () => {
  for (const name of EXAMPLES) {
    const t = exampleBoard(name, I5);
    assert.deepEqual(t, { board: 'colorlight-i5' }, name);
    const u = exampleUcf(name, t);
    assert.deepEqual(u.unmatched, [], name);
    // (D2, U16, led<0>'s alone for a top with LED_LOW; led<1>, P5's second pin; gates', a schematic with none, P5's whole,
    // #8542)
    const own = /"led\[0\]"/.test(u.text) && name !== 'gates-fpga';
    assert.equal([...u.text.matchAll(/SITE "U16"/g)].length, own ? 1 : 0, name);
    if (own) assert.match(u.text, /LOCATE COMP "led\[0\]" SITE "U16";/, name);
    if (/"led\[1\]"/.test(u.text)) assert.match(u.text, /LOCATE COMP "led\[1\]" SITE "G5";/, name);
  }
  // (vga's colours and syncs on the Pmods, each pin once)
  const vga = exampleUcf('vga-fpga', I5).text;
  const sites = [...vga.matchAll(/SITE "(\w+)"/g)].map(m => m[1]);
  assert.ok(/LOCATE COMP "vga_hsync"/.test(vga) && /LOCATE COMP "vga_red\[0\]"/.test(vga), vga);
  assert.equal(new Set(sites).size, sites.length);
});

describe('the examples on the ECP5\'s boards', { concurrency: 2 }, () => {
  for (const name of EXAMPLES) {
    for (const t of ECP5_TARGETS.map(x => exampleBoard(name, x))) {
      test(`example ${name} on the ${targetName(t)}: an LPF from the board, the Silinx toolchain builds the .bit, the ports with no pin warned`, { timeout: 600000 }, async () => {
        const { dir, project } = exampleProject(name, t, tmp);
        assert.match(project.constraints, /\.lpf$/);
        const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
        const log = job.lines.join('\n');
        assert.equal(job.status, 'ok', log.slice(-3000));
        const b = boardOf(t);
        assert.ok(log.includes(`Device: ${b.device}: nextpnr-ecp5 and ecppack.`), log.slice(-3000));
        assert.ok(log.includes(`Bitstream: build/${project.top}.bit (${b.bitOf[name] || b.bit} bytes, ecppack)`), log.slice(-3000));
        // a clocked example: the board's clock met
        const clocked = fs.readFileSync(path.join(dir, project.constraints), 'utf8').includes(`FREQUENCY PORT "clk" ${b.mhz} MHZ;`);
        assert.equal(clocked, name !== 'gates-fpga');
        if (clocked) assert.match(log, new RegExp(`Clock clk: [\\d.]+ MHz \\(met, ${Math.round(b.mhz)} MHz asked\\)`));
        const no = noPin(t, name)[1];
        assert.deepEqual(job.lines.filter(l => /warning/i.test(l)).sort(), [
          ...no.map(p => `WARNING:Place - the port ${p} has no pin (LOCATE in the LPF): nextpnr places it anywhere.`),
          ...no.map(p => `WARNING:Place - IO '${p}' is unconstrained in LPF and will be automatically placed`)].sort());
      });
    }
  }
});
