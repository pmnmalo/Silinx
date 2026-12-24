// Examples on the Spartan-6's boards by the nextpnr engine: routed on every seed, their PERIOD met, with no warning. Its
// tests in two files, uart to clock in test/examples-nextpnr-s6.test.js, stopwatch and micro80 in its -2
// (#10022: each file within a test file's 15 minutes).
// - uart (#2791): its tx and rx share the Atlys's I/O tile, and tx leaves through the OLOGIC route-through to its pad: a
//   switch of the path that #2539 measured, which a chip database built from an older bit database leaves out
//   (nextpnr-spartan's spartan6-v0.1.1: no seed routed, "Failed to route arc 0.0 of net … to X83Y0/TIOB_O2_PINW").
// - blinky and clock (#2800): a net from an input pad whose box fits in one of nextpnr's router partitions but whose
//   route leaves it. The single-threaded router (the WebAssembly build) gave it up as unroutable (spartan6-v0.1.2:
//   blinky on the Nexys3, seed 1, "Failed to route arc 0.0 of net 'u_knight.mode', from X27Y72/BIOB_IBUF0_PINW …";
//   clock on the Atlys, seeds 2 and 3, the net db2.btn).
// - stopwatch and micro80 (#3137): their block RAMs and DSP48A1s placed by nextpnr (spartan6-v0.2.0). Before, nextpnr's
//   placer left them columns from their logic: the stopwatch on the Atlys missed its PERIOD of 10 ns on every seed
//   (10.552 ns at best), and micro80 on the Atlys never finished placing (a SLICEM cell legalised onto a SLICEL).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { S6_TARGETS, expectedWarnings, targetName, exampleProject, silinxFlow } from './examples-lib.mjs';

/** The examples named, each on every Spartan-6 board. */
export function nextpnrS6Tests(examples) {
  for (const example of examples) {
    for (const t of S6_TARGETS) {
      test(`example ${example} on ${targetName(t)} by nextpnr: every seed routes, its board's warnings alone`, { timeout: 600000 }, async () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `silinx-${example}-nextpnr-`));
        try {
          const { dir, project } = exampleProject(example, t, tmp);
          project.impl = { ...project.impl, engine: 'nextpnr' };
          const job = await silinxFlow(dir, project, ['synth', 'translate', 'map', 'par', 'trce']);
          const lines = job.lines.map(l => (typeof l === 'string' ? l : l.text));
          assert.equal(job.status, 'ok', lines.filter(l => /ERROR|nextpnr, seed/.test(l)).join('\n'));
          assert.deepEqual(lines.filter(l => /^nextpnr, seed/.test(l)).map(l => l.replace(/ [\d.]+ ns/, ' … ns')),
            ['nextpnr, seed 1: minimum period … ns.', 'nextpnr, seed 2: minimum period … ns.', 'nextpnr, seed 3: minimum period … ns.']);
          assert.deepEqual(lines.filter(l => /WARNING/.test(l)), expectedWarnings(example, t.board, lines));   // (the Mimas V2's pins, #7337; a clock not met, #9940)
          assert.ok(lines.includes('All signals are completely routed.'));
          // (its critical connections routed again on faster LUT pins, #10332: a shorter period, the one the timing report gives)
          const [, was, now] = /^Critical connections routed again on faster LUT pins: .*; minimum period ([\d.]+) -> ([\d.]+) ns/.exec(lines.find(l => /^Critical connections/.test(l)) ?? '') ?? [];
          assert.ok(+now < +was, `${was} -> ${now} ns`);
          assert.match(fs.readFileSync(path.join(dir, 'build/open/timing.txt'), 'utf8'), new RegExp(`\\b${now.replace('.', '\\.')} ns`));
        } finally {
          fs.rmSync(tmp, { recursive: true, force: true });
        }
      });
    }
  }
}
