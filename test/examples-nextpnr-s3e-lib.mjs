// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The examples on the Spartan-3E's devices by the nextpnr engine, every seed routed with no warning, as
// test/examples-nextpnr-s3e.test.js says (#2811); its tests in three files (#7158, #10022).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, S3E_TARGETS, targetName, exampleProject } from './examples-lib.mjs';
import { createJob } from '../server/jobs.js';
import { runOpenImplementation } from '../server/open-flow.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-nextpnr-s3e-'));
// the shipped device descriptions, never ones built in the user's ~/.silinx/devices
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const SEEDS = [1, 2, 3, 4];

// the flow on a seed (the synthesis once, at the first): the job's status and lines
async function placeRoute(dir, project, seed) {
  const first = seed === SEEDS[0];
  const job = createJob('example', j => runOpenImplementation(j, {
    project, projectDir: dir, seed, steps: first ? ['synth', 'translate', 'map', 'par'] : ['par'], synthUpToDate: !first,
  }));
  while (job.status === 'running') await new Promise(r => setTimeout(r, 100));
  return { status: job.status, lines: job.lines.map(l => (typeof l === 'string' ? l : l.text)) };
}

/** The examples from `from` to `to` (EXAMPLES' indices), each on its device in turn (test/examples-nextpnr-s3e.test.js's
 *  and its -2's and -3's, #7158, #10022: each file within a test file's 15 minutes). */
export function nextpnrS3eTests(from, to) {
  for (const [i, example] of EXAMPLES.entries()) {
    if (i < from || i >= to) continue;
    const t = S3E_TARGETS[i % S3E_TARGETS.length];
    test(`#2811 example ${example} on ${targetName(t)} by nextpnr: every seed routes, no warning`, { timeout: 600000 }, async () => {
      const { dir, project } = exampleProject(example, t, tmp);
      try {
        for (const seed of SEEDS) {
          const { status, lines } = await placeRoute(dir, project, seed);
          assert.equal(status, 'ok', `seed ${seed}: ${lines.filter(l => /ERROR/.test(l)).join('\n')}`);
          assert.deepEqual(lines.filter(l => /WARNING/.test(l)), [], `seed ${seed}`);
          assert.ok(lines.some(l => /^Placed and routed by nextpnr in /.test(l)), `seed ${seed}`);
          assert.ok(lines.includes('All signals are completely routed.'), `seed ${seed}`);
        }
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  }
}
