// The examples on the Tang Nano 1K (#6984, its GW1NZ-1): each example's CST made from the board's pins (its first LEDs its RGB
// LED, #9792, the others and its switches on P5; its display on P4, its anodes AN0..AN2 on P5; BTN2 and BTN3 on P4, BTN0 and BTN1 its keys; vga on the
// tangnano1k-vga, on P4), built by the Silinx toolchain through nextpnr-himbaechel-gowin (its BANDGAP) and gowin_pack (Silinx's
// port, its READY and DONE pins as GPIO) to its .fs, the board's 27 MHz met; the .fs byte for byte Apicula 0.32's
// (test/fixtures/gowin-pack/apicula-0.32-gw1nz-1.json: its SHA-256, and the routed design's it was made from). No warnings. Not
// isqrt nor micro80 (8 switches: the board's headers have room for 4), nor uart
// (no UART on the board).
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
import { findPart } from '../core/devices.js';
import { resourcesOf, runFlow, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { escRegExp } from '../core/escape.js';

const REF = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-0.32-gw1nz-1.json', import.meta.url), 'utf8')).examples;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const T1K = GOWIN_TARGETS.find(t => t.board === 'tangnano1k');
const BUILT = EXAMPLES.filter(n => targetsFor(n, GOWIN_TARGETS).includes(T1K));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-gowin-1k-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('the examples on the Tang Nano 1K: all but isqrt, uart, micro80 and selftest, every port with a pin; a reference for each', () => {
  assert.deepEqual(BUILT, EXAMPLES.filter(n => !['isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'selftest-fpga'].includes(n)));
  assert.deepEqual(Object.keys(REF), BUILT);
  for (const name of BUILT) assert.deepEqual(exampleUcf(name, exampleBoard(name, T1K)).unmatched, [], name);
  // (of the ones left out, selftest's and micro80's switches 4..7 have no pin; isqrt's and uart's have, built below, #10932)
  assert.deepEqual(['isqrt-fpga', 'uart-fpga', 'micro80-fpga'].map(n => exampleUcf(n, T1K).unmatched), [[], [], ['sw[4..]']]);
  assert.deepEqual(exampleUcf('selftest-fpga', T1K).unmatched, ['sw[4..]']);
  assert.equal(exampleBoard('vga-fpga', T1K).board, 'tangnano1k-vga');
});

describe('the examples on the Tang Nano 1K', { concurrency: 2 }, () => {
  for (const name of BUILT) {
    test(`example ${name} on the Tang Nano 1K: a CST from the board, the Silinx toolchain builds its .fs, Apicula's byte for byte`, { timeout: 600000 }, async () => {
      // (vga's pixels at the board's own 27 MHz, the reference's design; with the PLL's clock: examples-pixel-clock.test.js, #11068)
      const t = { ...exampleBoard(name, T1K), ownClock: name === 'vga-fpga' };
      const { dir, project } = exampleProject(name, t, tmp);
      assert.match(project.constraints, /\.cst$/);
      const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
      const log = job.lines.join('\n');
      assert.equal(job.status, 'ok', log.slice(-3000));
      assert.ok(job.lines.includes('Device: gw1nz-1-6qn48: nextpnr-himbaechel-gowin and gowin_pack.'), log.slice(0, 2000));
      // (the routed design Apicula's .fs was made from: when nextpnr or Yosys changes it, the reference is to be made again)
      assert.equal(routedSha(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'))), REF[name].routed, `${name}: the routed design is not the reference's`);
      assert.equal(sha(await asBefore(`tangnano1k ${name}`, await withoutClamp(fs.readFileSync(path.join(dir, 'build', `${project.top}.fs`)), fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'), 'utf8'), 'GW1NZ-1'))), REF[name].fs, `${name}: the .fs is not Apicula's`);
      assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.fs \\(${REF[name].fsBytes} bytes, gowin_pack in `));
      const cst = fs.readFileSync(path.join(dir, project.constraints), 'utf8');
      const clocked = /create_clock -name clk -period 37\.037 \[get_ports \{clk\}\]/.test(cst);
      assert.equal(clocked, name !== 'gates-fpga');
      if (clocked) assert.match(log, /Clock clk: [\d.]+ MHz \(met, 27 MHz asked\)/);
      // (every pin at 3.3 V; the keys and BTN2, BTN3 pulled up; READY and DONE, 45 and 46, the display's DP and BTN3)
      assert.deepEqual([...cst.matchAll(/IO_TYPE=(\w+)/g)].filter(m => m[1] !== 'LVCMOS33'), []);
      for (const pin of ['13', '44', '28', '46']) {
        const net = new RegExp(`IO_LOC "([^"]+)" ${pin};`).exec(cst)?.[1];
        if (net && /btn/.test(net)) assert.match(cst, new RegExp(`IO_PORT "${escRegExp(net)}" IO_TYPE=LVCMOS33 PULL_MODE=UP`), `${name}: pin ${pin}`);
      }
      assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
    });
  }
});

// (#10932: the examples whose switches 4 to 7 or serial port are on pins the design leaves free, core/spare-parts.js: built, with no reference
// of Apicula's yet)
for (const name of ['isqrt-fpga', 'uart-fpga']) test(`#10932 example ${name} on the Tang Nano 1K: every port with a pin, its .fs built, no warning`, { timeout: 600000 }, async () => {
  const { dir, project } = exampleProject(name, T1K, tmp), job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']), log = job.lines.join('\n');
  assert.equal(job.status, 'ok', log.slice(-3000));
  assert.ok(job.lines.includes('Device: gw1nz-1-6qn48: nextpnr-himbaechel-gowin and gowin_pack.'), log.slice(0, 2000));
  assert.match(log, /Clock clk: [\d.]+ MHz \(met, 27 MHz asked\)/);
  assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
});

test('a design too big for the GW1NZ-1 refused at its synthesis, its LUTs said', { timeout: 600000 }, async () => {
  // (500 flip-flops, within its 864, and four layers of 500 functions of four bits)
  const layer = (o, i, a, b, c) => `wire [499:0] ${o} = (${i} & {${i}[${a}:0], ${i}[499:${a + 1}]}) ^ ({${i}[${b}:0], ${i}[499:${b + 1}]} | {${i}[${c}:0], ${i}[499:${c + 1}]});`;
  const text = `module big(input clk, input d, output reg q); reg [499:0] s; ${layer('a', 's', 3, 91, 200)} ${layer('b', 'a', 17, 53, 301)} ${layer('c', 'b', 29, 111, 407)} ${layer('e', 'c', 7, 71, 263)} always @(posedge clk) begin s <= {s[498:0], d}; q <= ^e; end endmodule\n`;
  const log = [], files = {};
  const r = await runFlow({ top: 'big', family: 'gowin', device: 'gw1nz-1', pkg: 'qn48', speed: '-6', steps: ['synth'], resources: resourcesOf(findPart('gw1nz-1'), 'qn48') },
    { log: l => log.push(l), sources: () => [{ path: 'big.v', lang: 'verilog', text }], yosys: yosysNode, write: (n, x) => { files[n] = x; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} });
  assert.equal(r.ok, false);
  const said = log.filter(l => /^ERROR|warning/i.test(l));
  assert.equal(said.length, 1, said.join('\n'));
  assert.match(said[0], /^ERROR:Silinx - (\d+) LUTs needed, the GW1NZ-1 has 1152$/);
  assert.ok(+said[0].match(/(\d+) LUTs/)[1] > 1152);
});
