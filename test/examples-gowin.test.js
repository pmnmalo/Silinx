// The examples on the Gowin's boards (#2303): each example's CST made from the Tang Nano 9K's pins (every port on one: its
// LEDs, switches, buttons and display on its headers; vga on the tangnano9k-vga) and (#6642) the Tang Primer 20K's (on its
// Dock's Pmods; vga on the tangprimer20k-vga), built by the Silinx toolchain through nextpnr-himbaechel-gowin and gowin_pack
// (Silinx's port) to its .fs, the board's 27 MHz met; the .fs byte for byte Apicula 0.32's (test/fixtures/gowin-pack/
// apicula-0.32.json, the GW1N-9C's, and apicula-0.32-gw2a-18c.json: its SHA-256, and the routed design's it was made from). Their
// warnings: on the Tang Nano 9K, nextpnr's nets routed through the general routing where its dedicated routing did not reach,
// as many as listed here; on the Tang Primer 20K none; nothing else.
// (#11463: stopwatch's two-port block RAM has two more bits, as Apicula 2b32dffb sets them; checked, then its .fs is 0.32's without them: asBefore; #11835: the inputs' PCI clamp is on, off in 0.32: withoutClamp)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, GOWIN_TARGETS, exampleBoard, targetName, exampleProject, exampleUcf, silinxFlow } from './examples-lib.mjs';
import { routedSha } from './gowin-routed-sha.mjs';
import { asBefore, withoutClamp } from './gowin-fs-lib.mjs';
import crypto from 'node:crypto';

const ref = f => JSON.parse(fs.readFileSync(new URL(`./fixtures/gowin-pack/${f}`, import.meta.url), 'utf8')).examples;
// each board's references and the device its flow names
const BOARDS = {
  tangnano9k: { ref: ref('apicula-0.32.json'), device: 'gw1nr-9c-6qn88' },
  tangprimer20k: { ref: ref('apicula-0.32-gw2a-18c.json'), device: 'gw2a-18c-8pg256' },
};
// (vga's pixels at the board's own 27 MHz here, the design the references were made from; with the PLL's clock, as New Project makes it: examples-pixel-clock.test.js, #11068)
const built = (name, t) => (name === 'vga-fpga' ? { ...t, ownClock: true } : t);
const base = board => board.replace(/-vga$/, '');
// the Tang Nano 9K and the Tang Primer 20K (the Tang Nano 20K's examples: examples-gowin-20k.test.js)
const TARGETS = GOWIN_TARGETS.filter(t => t.board in BOARDS);
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-gowin-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// nextpnr's warnings of each example (seed 1): "Failed to route net … using dedicated routing."
const DEDICATED_9K = { 'gates-fpga': 1, 'traffic-fpga': 1, 'blinky-fpga': 8, 'pong-fpga': 17, 'stopwatch-fpga': 0, 'clock-fpga': 4, 'vga-fpga': 0, 'isqrt-fpga': 1, 'uart-fpga': 0, 'micro80-fpga': 1, 'lock-fpga': 1, 'selftest-fpga': 1 };
const FALLBACK = /^WARNING:Place - Failed to route net '[^']+' from \S+ to \S+ using dedicated routing\.$/;

test('the examples\' ports on the Tang Nano 9K and the Tang Primer 20K: every one with a pin', () => {
  assert.deepEqual(TARGETS.map(t => t.board), ['tangnano9k', 'tangprimer20k']);
  for (const t of TARGETS) for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, exampleBoard(name, t)).unmatched, [], `${name} ${t.board}`);
  assert.deepEqual(exampleBoard('vga-fpga', TARGETS[0]), { board: 'tangnano9k-vga' });
  assert.deepEqual(exampleBoard('vga-fpga', TARGETS[1]), { board: 'tangprimer20k-vga' });
});

// (#10933: the examples with the display on the + VGA board, whose build stopped at its ports with no pin before; no reference of Apicula's)
for (const name of ['isqrt-fpga', 'selftest-fpga']) test(`#10933 example ${name} on the Tang Nano 9K + VGA: every port with a pin, its .fs built, nextpnr's warnings of general routing alone`, { timeout: 600000 }, async () => {
  const t = { board: 'tangnano9k-vga' };
  assert.deepEqual(exampleUcf(name, t).unmatched, []);
  const { dir, project } = exampleProject(name, t, tmp), job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']), log = job.lines.join('\n');
  assert.equal(job.status, 'ok', log.slice(-3000));
  assert.ok(job.lines.includes('Device: gw1nr-9c-6qn88: nextpnr-himbaechel-gowin and gowin_pack.'), log.slice(0, 2000));
  assert.match(log, /Clock clk: [\d.]+ MHz \(met, 27 MHz asked\)/);
  assert.ok(fs.existsSync(path.join(dir, 'build', `${project.top}.fs`)));
  const warnings = job.lines.filter(l => /warning/i.test(l));
  assert.deepEqual(warnings.filter(l => !FALLBACK.test(l)), []);
  assert.equal(warnings.length, DEDICATED_9K[name], warnings.join('\n'));
});

describe('the examples on the Gowin\'s boards', { concurrency: 2 }, () => {
  for (const name of EXAMPLES) {
    for (const t of TARGETS.map(t => exampleBoard(name, t))) {
      test(`example ${name} on the ${targetName(t)}: a CST from the board, the Silinx toolchain builds its .fs, Apicula\'s byte for byte`, { timeout: 600000 }, async () => {
        const { dir, project } = exampleProject(name, built(name, t), tmp);
        assert.match(project.constraints, /\.cst$/);
        const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
        const { ref: REF, device } = BOARDS[base(t.board)];
        const log = job.lines.join('\n');
        assert.equal(job.status, 'ok', log.slice(-3000));
        assert.ok(job.lines.includes(`Device: ${device}: nextpnr-himbaechel-gowin and gowin_pack.`), log.slice(0, 2000));
        assert.match(log, /Placed and routed by nextpnr-himbaechel-gowin in /);
        assert.ok(fs.existsSync(path.join(dir, 'build', 'open', 'routed.json')));
        // (the routed design Apicula's .fs was made from: when nextpnr or Yosys changes it, the reference is to be made again)
        assert.equal(routedSha(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'))), REF[name].routed, `${name}: the routed design is not the reference's`);
        assert.equal(sha(await asBefore(`${base(t.board)} ${name}`, await withoutClamp(fs.readFileSync(path.join(dir, 'build', `${project.top}.fs`)), fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'), 'utf8'), base(t.board) === 'tangnano9k' ? 'GW1N-9C' : 'GW2A-18C'))), REF[name].fs, `${name}: the .fs is not Apicula's`);
        assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.fs \\(${REF[name].fsBytes} bytes, gowin_pack in `));
        const clocked = /create_clock -name clk -period 37\.037 \[get_ports \{clk\}\]/.test(fs.readFileSync(path.join(dir, project.constraints), 'utf8'));
        assert.equal(clocked, name !== 'gates-fpga');
        if (clocked) assert.match(log, /Clock clk: [\d.]+ MHz \(met, 27 MHz asked\)/);
        const warnings = job.lines.filter(l => /warning/i.test(l));
        assert.deepEqual(warnings.filter(l => !FALLBACK.test(l)), []);
        assert.equal(warnings.length, base(t.board) === 'tangnano9k' ? DEDICATED_9K[name] : 0, warnings.join('\n'));
      });
    }
  }
});
