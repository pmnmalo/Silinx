// The 12 examples built by the Silinx toolchain on the XC3S1600E (#10099), the Pano Logic G1's chip, whose board lacks the examples'
// switches and display (test/boards-panologic.test.js): on the chip in its FG320 package with the pins of the Nexys2-1200, whose
// XC3S1200E has the same, as they were checked against ISE. No board: a project of the device alone.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, exampleProject, expectedWarnings, silinxFlow } from './examples-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-xc3s1600e-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');   // (the shipped device descriptions, never the user's own)
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

for (const name of EXAMPLES) {
  test(`#10099 example ${name} on the XC3S1600E: the Silinx toolchain builds the bitstream, its warnings the Nexys2-1200's`, { timeout: 600000 }, async () => {
    const { dir, project } = exampleProject(name, { board: 'nexys2', variant: '1200' }, tmp);
    Object.assign(project, { device: { family: 'spartan3e', part: 'xc3s1600e', package: 'fg320', speed: '-4' }, board: null });
    delete project.boardVariant;
    fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify(project));
    const job = await silinxFlow(dir, project), log = job.lines.join('\n');
    assert.equal(job.status, 'ok', log.slice(-3000));
    assert.match(log, /Device: xc3s1600efg320-4: device description \(shipped with Silinx\) and bit database\./);
    assert.match(log, /All signals are completely routed\./);
    assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.bit \\(\\d+ bytes, every feature in the bit database\\)`));
    assert.match(log, name === 'gates-fpga' ? /No timing constraints \(PERIOD\) in the UCF\./ : /All constraints were met\./);
    assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), expectedWarnings(name, 'nexys2', job.lines));
  });
}
