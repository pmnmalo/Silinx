// vga-fpga with its pixels' clock made by the PLL (#11068) on the Tang boards of a 27 MHz clock (the Tang Nano 9K, 20K and 1K + VGA, the
// Tang Primer 20K + VGA): built by the Silinx toolchain to its .fs, the rPLL in it, the made 25.2 MHz met, no warning. Its clock on the
// simulators: example-clock.test.js; the OrangeCrab + VGA's build: examples-ecp5.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exampleProject, silinxFlow } from './examples-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-pixel-clock-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

for (const [board, device, bytes] of [['tangnano9k-vga', 'gw1nr-9c-6qn88', 2069320], ['tangnano20k-vga', 'gw2ar-18c-8qn88', 4618782], ['tangprimer20k-vga', 'gw2a-18c-8pg256', 4618782], ['tangnano1k-vga', 'gw1nz-1-6qn48', 351954]])
  test(`#11068 vga-fpga on the ${board}: its pixels' 25.2 MHz by the rPLL, its .fs, no warning`, { timeout: 600000 }, async () => {
    const { dir, project } = exampleProject('vga-fpga', { board }, tmp);
    assert.ok(project.files.some((f) => f.path === 'src/vga_clock.vhd'));
    const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']), log = job.lines.join('\n');
    assert.equal(job.status, 'ok', log.slice(-3000));
    assert.ok(job.lines.includes(`Device: ${device}: nextpnr-himbaechel-gowin and gowin_pack.`), log.slice(0, 2000));
    assert.match(log, /Clock pclk: [\d.]+ MHz \(met, 25\.2 MHz asked\)/);
    assert.ok(log.includes(`Bitstream: build/vga.fs (${bytes} bytes, gowin_pack in `), /Bitstream: build.*/.exec(log)?.[0]);
    const { modules } = JSON.parse(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.json'), 'utf8'));
    assert.equal(Object.values(modules).flatMap((m) => Object.values(m.cells)).filter((c) => c.type === 'rPLL').length, 1);
    assert.deepEqual(job.lines.filter((l) => /warning/i.test(l)), []);
  });
