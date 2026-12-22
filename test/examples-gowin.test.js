// The examples on the Gowin's boards (#2303): each example's CST made from the Tang Nano 9K's pins (every port on one: its
// LEDs, switches, buttons and display on its headers; vga on the tangnano9k-vga) and (#6642) the Tang Primer 20K's (on its
// Dock's Pmods; vga on the tangprimer20k-vga), built by the Silinx toolchain through nextpnr-himbaechel-gowin and gowin_pack
// (Silinx's port) to its .fs, the board's 27 MHz met; the .fs byte for byte Apicula 0.32's (test/fixtures/gowin-pack/
// apicula-0.32.json, the GW1N-9C's, and apicula-0.32-gw2a-18c.json: its SHA-256, and the routed design's it was made from). Their
// warnings: micro80 on the Tang Primer 20K the hold checks of its block ROM's port B, nextpnr's issue #1803 (#9541); on the Tang
// Nano 9K, nextpnr's nets routed through the general routing where its dedicated routing did not reach,
// as many as listed here; on the Tang Primer 20K no other; nothing else.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, GOWIN_TARGETS, exampleBoard, targetName, exampleProject, exampleUcf, silinxFlow } from './examples-lib.mjs';
import crypto from 'node:crypto';

const ref = f => JSON.parse(fs.readFileSync(new URL(`./fixtures/gowin-pack/${f}`, import.meta.url), 'utf8')).examples;
// each board's references and the device its flow names
const BOARDS = {
  tangnano9k: { ref: ref('apicula-0.32.json'), device: 'gw1nr-9c-6qn88' },
  tangprimer20k: { ref: ref('apicula-0.32-gw2a-18c.json'), device: 'gw2a-18c-8pg256' },
};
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
const PORT_B = /^WARNING:Place - 4 hold check\(s\) of nextpnr not met, on port B's address of the block RAM cpu\.rom\.0\.0 \(ADB5\): a copy of its port A, whose own checks on the same nets are met; .*nextpnr's issue #1803.*: routed regardless$/;

test('the examples\' ports on the Tang Nano 9K and the Tang Primer 20K: every one with a pin', () => {
  assert.deepEqual(TARGETS.map(t => t.board), ['tangnano9k', 'tangprimer20k']);
  for (const t of TARGETS) for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, exampleBoard(name, t)).unmatched, [], `${name} ${t.board}`);
  assert.deepEqual(exampleBoard('vga-fpga', TARGETS[0]), { board: 'tangnano9k-vga' });
  assert.deepEqual(exampleBoard('vga-fpga', TARGETS[1]), { board: 'tangprimer20k-vga' });
});

describe('the examples on the Gowin\'s boards', { concurrency: 2 }, () => {
  for (const name of EXAMPLES) {
    for (const t of TARGETS.map(t => exampleBoard(name, t))) {
      test(`example ${name} on the ${targetName(t)}: a CST from the board, the Silinx toolchain builds its .fs, Apicula\'s byte for byte`, { timeout: 600000 }, async () => {
        const { dir, project } = exampleProject(name, t, tmp);
        assert.match(project.constraints, /\.cst$/);
        const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
        const { ref: REF, device } = BOARDS[base(t.board)];
        const log = job.lines.join('\n');
        assert.equal(job.status, 'ok', log.slice(-3000));
        assert.ok(job.lines.includes(`Device: ${device}: nextpnr-himbaechel-gowin and gowin_pack.`), log.slice(0, 2000));
        assert.match(log, /Placed and routed by nextpnr-himbaechel-gowin in /);
        assert.ok(fs.existsSync(path.join(dir, 'build', 'open', 'routed.json')));
        // (the routed design Apicula's .fs was made from: when nextpnr or Yosys changes it, the reference is to be made again)
        assert.equal(sha(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'))), REF[name].routed, `${name}: the routed design is not the reference's`);
        assert.equal(sha(fs.readFileSync(path.join(dir, 'build', `${project.top}.fs`))), REF[name].fs, `${name}: the .fs is not Apicula's`);
        assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.fs \\(${REF[name].fsBytes} bytes, gowin_pack in `));
        const clocked = /create_clock -name clk -period 37\.037 \[get_ports \{clk\}\]/.test(fs.readFileSync(path.join(dir, project.constraints), 'utf8'));
        assert.equal(clocked, name !== 'gates-fpga');
        if (clocked) assert.match(log, /Clock clk: [\d.]+ MHz \(met, 27 MHz asked\)/);
        const warnings = job.lines.filter(l => /warning/i.test(l));
        const held = warnings.filter(l => PORT_B.test(l));
        assert.equal(held.length, base(t.board) === 'tangprimer20k' && name === 'micro80-fpga' ? 1 : 0, held.join('\n'));
        assert.deepEqual(warnings.filter(l => !FALLBACK.test(l) && !PORT_B.test(l)), []);
        assert.equal(warnings.length - held.length, base(t.board) === 'tangnano9k' ? DEDICATED_9K[name] : 0, warnings.join('\n'));
      });
    }
  }
});
