// Every example implemented by the Silinx toolchain on a Spartan-6 board (the Nexys3), its routed design simulated against
// its netlist (#7512, packages/silinx-fpga/test/fpga-sim-s6.js): every flip-flop and output alike on random inputs, from
// the configuration's state and from random states. What it does not model yet is named (the block RAMs: micro80; the
// DSP48A1s: stopwatch); a setting that reads a site pin no net drives is a difference of its own (#7515's, fixed).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, exampleProject, silinxFlow } from './examples-lib.mjs';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { compareS6 } from '../packages/silinx-fpga/test/fpga-sim-s6.js';

const TARGET = { board: 'nexys3' };
// the examples whose routed design is not simulated, and why: the sites not modelled yet (its distributed RAMs and shift
// registers are, #7512)
const KNOWN = {
  'micro80-fpga': { refused: /^the RAMB16BWER cpu\.rom\.0\.0$/ },
  'stopwatch-fpga': { refused: /^the DSP48A1 / },
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-s6-sim-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

for (const name of EXAMPLES) {
  test(`${name} on the Nexys3: its routed design simulated as its netlist (every flip-flop and output)`, { timeout: 300000 }, async () => {
    const { dir, project } = exampleProject(name, TARGET, tmp);
    const job = await silinxFlow(dir, project, ['synth', 'translate', 'map', 'par']);
    assert.equal(job.status, 'ok', job.error);
    const nl = readYosysJson(fs.readFileSync(path.join(dir, 'build', 'open', `${project.top}.json`), 'utf8'), { top: project.top });
    const design = parseXdl(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.xdl'), 'utf8'));
    const known = KNOWN[name];
    if (known?.refused) { assert.throws(() => compareS6(nl, design, { cycles: 1, starts: 0 }), { message: known.refused }); return; }
    const r = compareS6(nl, design, { cycles: 100, starts: 10 });
    assert.equal(r && `${r.what} at cycle ${r.cycle} of start ${r.start}`, null);
    fs.rmSync(dir, { recursive: true, force: true });
  });
}
