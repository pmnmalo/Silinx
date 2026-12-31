// The test rig's logic analyzer (#1830, scripts/rig/capture.mjs, docs/TEST-RIG.md), never a real board: the samples expected
// of each example by its simulation, against what its counters say; a design whose samples do not repeat, or whose trigger
// does not come, refused; then the whole cycle on simulated Basys2 boards (scripts/rig/sim-fpga.mjs: the logic analyzer's own
// core simulated around the design): one right, one that reads a bit wrong, one whose trigger never comes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT, POSIX_ONLY } from './server-helpers.js';
import { CAPTURES, captureDifference, captureOf, expectedCapture } from '../scripts/rig/capture.mjs';
import { simulatedRig } from '../scripts/rig/simulated.mjs';
import { deviceByKey } from '../core/bench-program.js';

let tmp, sim, runCase, reportLines;
before(async () => {
  tmp = await scratchEnv('silinx-rig-capture-');
  if (POSIX_ONLY) return;
  sim = simulatedRig(path.join(tmp, 'sim'), [{ id: 'other', board: 'basys2' }, { id: 'right', board: 'basys2' }, { id: 'wrong', board: 'basys2', fault: 'wrong' }, { id: 'silent', board: 'basys2', fault: 'silent' }]);
  Object.assign(process.env, sim.env);
  ({ runCase, reportLines } = await import('../scripts/rig/run.mjs'));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const sourcesOf = (example) => fs.readdirSync(path.join(ROOT, 'examples', example, 'src')).filter((f) => f.endsWith('.vhd'))
  .map((f) => ({ path: `src/${f}`, lang: 'vhdl', text: fs.readFileSync(path.join(ROOT, 'examples', example, 'src', f), 'utf8') }));
const hex = (values) => values.map((v) => `0x${v.toString(16)}`);
const from = (first, step = () => 1) => Array.from({ length: 16 }, (_, k) => k).reduce((a, k) => [...a, k ? a[k - 1] + step(k) : first], []);

test('#1830 the samples expected: the examples\' counters around their triggers, no warnings', () => {
  const vga = expectedCapture(sourcesOf('vga-fpga'), 'vga', CAPTURES['vga-fpga']), [hc, hsync] = vga.probes;
  assert.deepEqual([vga.warnings, hc.path, hsync.path], [[], 'timing.hc', 'vga_hsync']);
  // (the sync falls at the trigger, the 5th sample; a pixel is two cycles of the clock)
  assert.deepEqual(hsync.samples, hex([1, 1, 1, 1, ...Array(12).fill(0)]));
  const h = hc.samples.map(Number);
  assert.ok(h.every((v, k) => k < 2 || v === h[k - 2] + 1), `a pixel every two cycles: ${h}`);
  assert.ok(h[4] >= 656 && h[4] <= 658, `640 pixels shown and 16 before the sync: ${h[4]}`);
  assert.deepEqual(expectedCapture(sourcesOf('stopwatch-fpga'), 'stopwatch', CAPTURES['stopwatch-fpga']), { probes: [{ path: 'display.count', samples: hex(from(16)) }], warnings: [] });
});

test('#1830 a capture that cannot be compared: refused', () => {
  const free = (body, value = 3) => () => expectedCapture([{ path: 'src/t.v', lang: 'verilog', text: `module t (input clk, output [7:0] q);\n  reg [7:0] c = 0, n = 0;\n  assign q = n;\n  always @(posedge clk) begin c <= c == 9 ? 0 : c + 1; ${body} end\nendmodule\n` }],
    't', { cycles: 200, settings: { probes: ['c', 'n'], clock: 'clk', depth: 16, pre: 4, trigger: { combine: 'and', conditions: [{ probe: 'c', op: '=', value }] } } });
  assert.equal(free('n <= c;')().probes.length, 2);
  assert.throws(free('n <= n + 1;'), { message: 'its samples around the trigger are not always the same: nothing to compare' });
  assert.throws(free('n[7] <= c == 3; n[6] <= 1\'bx;'), { message: 'its samples around the trigger are not all known in the simulation: nothing to compare' });
  assert.throws(free('n <= c;', 77), { message: 'its trigger came 0 time(s) in 200 cycles of its simulation: two at least, to know that it repeats' });
  assert.throws(() => expectedCapture(sourcesOf('vga-fpga'), 'vga', { cycles: 10, settings: { ...CAPTURES['vga-fpga'].settings, probes: ['nope'] } }),
    /^Error: its capture does not fit the design: The probe 'nope' is not a signal of the design/);
});

test('#1830 which example and board have a capture; the first sample that differs, said from the trigger', () => {
  assert.deepEqual(['basys2', 'nexys2', 'nexys3', 'pico', 'nope'].map((b) => !!captureOf('vga-fpga', b)), [true, true, false, false, false]);
  assert.equal(captureOf('gates-fpga', 'basys2'), null);
  const want = [{ path: 'a', samples: ['0x1', '0x2', '0x3'] }], got = (...samples) => captureDifference(want, [{ path: 'a', samples }], 1);
  assert.equal(got('0x1', '0x2', '0x3'), null);
  assert.equal(got('0x0', '0x2', '0x3'), 'a was 0x0 1 cycle(s) before the trigger, 0x1 in the simulation');
  assert.equal(got('0x1', '0x0', '0x3'), 'a was 0x0 at the trigger, 0x2 in the simulation');
  assert.equal(got('0x1', '0x2'), 'a was not read 1 cycle(s) after the trigger, 0x3 in the simulation');
  assert.equal(captureDifference(want, [], 1), 'a was not read 1 cycle(s) before the trigger, 0x1 in the simulation');
});

test('#1830 the cycle on simulated Basys2 boards: built with the logic analyzer, programmed, its samples the simulation\'s; read wrong; never triggered', { skip: POSIX_ONLY, timeout: 900000 }, async () => {
  const run = async (example, id) => {
    const lines = [], r = await runCase({ example, board: sim.rig.boards.find((b) => b.id === id) }, { log: (l) => lines.push(l), limits: { answer: 60000 } });
    return { r, lines };
  };
  const result = (example, board, o) => ({ example, board, status: 'pass', step: null, why: null, checked: ['built', 'programmed', 'logic analyzer'], notDriven: [], warnings: [], ...o });
  const bad = { status: 'fail', step: 'logic analyzer', checked: ['built', 'programmed'] };
  for (const [example, probes] of [['vga-fpga', 'timing.hc, vga_hsync'], ['stopwatch-fpga', 'display.count']]) {
    const { r, lines } = await run(example, 'right');
    assert.deepEqual(r, result(example, 'right'), lines.join('\n'));
    assert.equal(lines.at(-1), `  The board's samples are the simulation's: ${probes}.`);
    assert.equal(reportLines([r])[0], `PASS ${example} on right: built, programmed, logic analyzer`);
  }
  assert.deepEqual((await run('stopwatch-fpga', 'wrong')).r, result('stopwatch-fpga', 'wrong', { ...bad, why: 'display.count was 0x11 4 cycle(s) before the trigger, 0x10 in the simulation' }));
  // (the design built above, on the board whose trigger never comes: not built again)
  const { captureProject } = await import('../server/ila-board.js');
  const { listUsbDevices } = await import('../server/usb-devices.js');
  const at = path.join(tmp, 'sim', 'boards', 'silent.json');
  fs.writeFileSync(at, JSON.stringify({ ...JSON.parse(fs.readFileSync(at, 'utf8')), design: sim.read('right').design }));
  // (each board found by its serial number in the tools' own list, as the rig does, not by a place written here, #12036; the silent
  // one waited for three times as long as the one that triggers takes on this machine: slowness is not taken for silence)
  const capture = async (id, timeoutMs) => captureProject('rig-right-stopwatch-fpga', { device: deviceByKey(await listUsbDevices(), sim.read(id).serial).adept, timeoutMs });
  const t0 = performance.now(), triggered = await capture('right', 60000);
  assert.equal(triggered.capture.probes.length, 1);
  const s = Math.max(1, Math.ceil(3 * (performance.now() - t0) / 1000));
  await assert.rejects(capture('silent', s * 1000), { message: `The trigger has not come in ${s} s: the capture stays armed` });
  assert.equal(sim.read('other').files, undefined, 'another board of its kind: not written');
});
