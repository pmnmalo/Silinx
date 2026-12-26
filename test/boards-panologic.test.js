// The Pano Logic G1 (#10099, Quiddle11's board): its I/O list against the XC3S1600E's FG320 pinout, the constraints New
// Project writes for it, a design on its clock, its button and its LEDs built by the Silinx toolchain, and what the examples
// lack on it (the examples on its chip, with the Nexys2-1200's pins: test/examples-xc3s1600e.test.js).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBoard, resolveBoard } from '../core/devices.js';
import { PACKAGE_IO_S3 } from '../core/package-io-s3.js';
import { inputOnlyPins } from '../core/input-only-pins.js';
import { boardConstraintsFile, misplacedPorts, resourceKind } from '../core/board-constraints.js';
import { openStatus } from '../server/open-flow.js';
import { parseBitHeader } from '../server/programmer.js';
import { EXAMPLES, exampleProject, exampleUcf, silinxFlow } from './examples-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-panologic-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');   // (the shipped device descriptions, never the user's own)
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const b = findBoard('panologic-g1'), r = resolveBoard('panologic-g1');
const board = { ...r.board, device: r.device, resources: r.resources };
const port = (name, dir, width = 1) => ({ name, dir, width, msb: width > 1 ? width - 1 : null, lsb: width > 1 ? 0 : null });

test('#10099 the Pano Logic G1: every pin on its chip\'s package, once; no output on an input-only pin; its clock on a clock pin', async () => {
  assert.deepEqual(b.device, { family: 'spartan3e', part: 'xc3s1600e', package: 'fg320', speed: '-5' });
  const io = new Set(Object.values(PACKAGE_IO_S3['xc3s1600e-fg320']).flat().flatMap((x) => String(x).split(/\s+/)).map((x) => x.toUpperCase()));
  const pins = b.resources.flatMap((x) => x.pins), only = await inputOnlyPins(b.device);
  assert.equal(new Set(pins).size, pins.length);
  for (const p of pins) assert.ok([...io].some((x) => x === p || x.startsWith(`${p}:`)), p);
  assert.deepEqual(b.resources.filter((x) => x.pins.some((p) => only.includes(p))).map((x) => [x.name, x.dir]), [['clk', 'in'], ['btn', 'in']]);
  assert.deepEqual(['led', 'btn', 'clk'].map(resourceKind), ['led', 'btn', 'clk']);
});

test('#10099 the Pano Logic G1: New Project\'s constraints, each port on its part, those with none left out', () => {
  const f = boardConstraintsFile('top', [port('clk', 'in'), port('btn', 'in'), port('led', 'out', 4)], board);
  const locs = Object.fromEntries([...f.text.matchAll(/^NET "([^"]+)"\s+LOC = "(\w+)"/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(locs, { clk: 'U10', btn: 'R7', 'led<0>': 'H1', 'led<1>': 'L1', 'led<2>': 'L3' });
  assert.match(f.text, /TIMESPEC "TS_clk" = PERIOD "clk" 10 ns/);
  assert.deepEqual(misplacedPorts(board, Object.fromEntries(Object.entries(locs).map(([k, loc]) => [k, { loc }]))), []);
});

// a counter on the LEDs, its button clearing it: every port on a pin of the board
const BLINK = `module blink(input wire clk, input wire btn, output wire [2:0] led);
  reg [26:0] n = 0;
  always @(posedge clk) n <= btn ? 27'd0 : n + 27'd1;
  assign led = n[26:24];
endmodule
`;

test('#10099 the Pano Logic G1: a design on its clock, button and LEDs built to its bitstream, no warnings', { timeout: 300000 }, async () => {
  const s = openStatus(b.device);
  assert.deepEqual([s.available, s.shipped, s.reason], [true, true, 'xc3s1600efg320-5: device description (shipped with Silinx) and bit database']);
  const dir = path.join(tmp, 'blink');
  for (const d of ['src', 'constraints']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/blink.v'), BLINK);
  fs.writeFileSync(path.join(dir, 'constraints/blink.ucf'), boardConstraintsFile('blink', [port('clk', 'in'), port('btn', 'in'), port('led', 'out', 3)], board).text);
  const project = { name: 'blink', board: 'panologic-g1', device: b.device, top: 'blink', constraints: 'constraints/blink.ucf', files: [{ path: 'src/blink.v', lang: 'verilog', role: 'design' }] };
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify(project));
  const job = await silinxFlow(dir, project), log = job.lines.join('\n');
  assert.equal(job.status, 'ok', log.slice(-3000));
  assert.match(log, /Netlist of <blink> read; constraints: blink\.ucf, 5 pin location\(s\), 1 PERIOD constraint\(s\)\./);
  assert.match(log, /All signals are completely routed\./);
  assert.match(log, /All constraints were met\./);
  assert.match(log, /Bitstream: build\/blink\.bit \(\d+ bytes, every feature in the bit database\)/);
  assert.deepEqual(job.lines.filter((l) => /warning|error/i.test(l)), []);
  assert.equal(parseBitHeader(fs.readFileSync(path.join(dir, 'build/blink.bit'))).part, '3s1600efg320');
});

// the ports of each example the board has no part for (no switch, no display, one button, three LEDs, no serial port; the colours of
// its VGA, behind a converter, are not in its description)
const DISPLAY = ['seg', 'dp', 'an'], MISSING = {
  'gates-fpga': ['sw'], 'traffic-fpga': ['sw', 'led[3..]', ...DISPLAY], 'blinky-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY],
  'pong-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY], 'stopwatch-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY],
  'clock-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY], 'vga-fpga': ['sw', 'btn[1..]', 'vga_red', 'vga_green', 'vga_blue'],
  'isqrt-fpga': ['sw', ...DISPLAY], 'uart-fpga': ['rx', 'tx', 'led[3..]', ...DISPLAY], 'micro80-fpga': ['sw', 'led[3..]', ...DISPLAY],
  'lock-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY], 'selftest-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY],
};

test('#10099 the Pano Logic G1: every example has ports with no pin on it, and its build is refused, never put on other pins', async () => {
  assert.deepEqual(Object.keys(MISSING), EXAMPLES);
  for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, { board: 'panologic-g1' }).unmatched.sort(), [...MISSING[name]].sort(), name);
  const { dir, project } = exampleProject('gates-fpga', { board: 'panologic-g1' }, tmp);
  const job = await silinxFlow(dir, project);
  assert.equal(job.status, 'error');
  assert.deepEqual(job.lines.filter((l) => /warning|error/i.test(l)), ['ERROR: 4 top-level port bit(s) have no pin location (LOC) for the panologic-g1 board: sw<0>, sw<1>, sw<2>, sw<3>. '
    + 'Assign them in I/O Pin Planning (or remove the board in Design Properties).']);
});
