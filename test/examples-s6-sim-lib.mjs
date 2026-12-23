// Every example implemented by the Silinx toolchain on a Spartan-6 board, its routed design simulated against its netlist
// (#7512, packages/silinx-fpga/test/fpga-sim-s6.js): every flip-flop and output alike on random inputs, from the
// configuration's state and from random states: their slices (the SLICEM's RAMs and shift registers too), block RAMs and
// DSP48A1s; a setting that reads a site pin no net drives is a difference of its own (#7515's, fixed). A test file a
// board (#7577): the Nexys3's, the Atlys's, the EDGE Spartan 6's, each within a test file's 15 minutes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { S6_EXAMPLES, exampleProject, silinxFlow } from './examples-lib.mjs';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { compareS6 } from '../packages/silinx-fpga/test/fpga-sim-s6.js';

/** The examples on a board (a target of S6_TARGETS), each a test: implemented, then simulated against its netlist; or
 *  those named (#9257, #10022: each board's in two files). */
export function simTests(target, boardName, examples = S6_EXAMPLES) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `silinx-s6-sim-${target.board}-`));
  process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
  test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  for (const name of examples) {
    test(`${name} on the ${boardName}: its routed design simulated as its netlist (every flip-flop and output)`, { timeout: 300000 }, async () => {
      const { dir, project } = exampleProject(name, target, tmp);
      const job = await silinxFlow(dir, project, ['synth', 'translate', 'map', 'par']);
      assert.equal(job.status, 'ok', job.error);
      const nl = readYosysJson(fs.readFileSync(path.join(dir, 'build', 'open', `${project.top}.json`), 'utf8'), { top: project.top });
      const design = parseXdl(fs.readFileSync(path.join(dir, 'build', 'open', 'routed.xdl'), 'utf8'));
      const r = compareS6(nl, design, { cycles: 100, starts: 10 });
      assert.equal(r && `${r.what} at cycle ${r.cycle} of start ${r.start}`, null);
      fs.rmSync(dir, { recursive: true, force: true });
    });
  }
}
