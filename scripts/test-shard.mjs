#!/usr/bin/env node
// The unit tests in parts of about the same time (#573), for CI's unit jobs run at once. node --test's own
// --test-shard splits the files by their order, so one part took twice the others (24 min against 12 and 10).
// Here each file weighs its time measured in CI (test/timings.json, seconds; a file not in it, a new one,
// weighs the median), and the files go, the longest first, each into the part with the least time so far.
//
//   node scripts/test-shard.mjs <i>/<n> [--ui] [node --test options …]
//   → runs node --test with those options on the files of part i of n (the unit tests, UNIT_DIRS; with --ui the UI
//     tests, test/ui/*.test.js, #912; with --usability the usability tests, test/usability/*.test.js, #5148); --dry-run
//     prints the parts and their estimated times instead (--list: each part's files too, #5295)
//     (--light: the unit tests but the toolchain's heaviest, HEAVY, which CI runs on Linux only, #3124)
//   node scripts/test-shard.mjs --matrix
//   → prints CI's unit jobs' matrix, by UNIT_PARTS, as a job's outputs (#11452): parts, shards and exclude, JSON
//
// The options go before the files: after them node --test takes no option (CI's UI tests were given
// --test-concurrency=1 after their files, and ran three files at a time, #912). The UI tests' timings are in
// the same file, under test/ui/ (and the usability tests' under test/usability/, #5295); a UI file not measured weighs
// the median of the UI files.
// The timings are refreshed from a run of CI (its unit jobs on Linux and its UI jobs upload their
// measurements, scripts/test-times-reporter.mjs): node scripts/update-test-timings.mjs <run id> (the usability
// tests' from a run of the Usability workflow, its usability-times artifacts).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TIMINGS = 'test/timings.json';

/** The unit tests' folders: the IDE's and the toolchain package's (#1680). */
export const UNIT_DIRS = ['test', 'packages/silinx-fpga/test'];
/** A unit test file's path. */
export const UNIT_TESTS = /^(?:test|packages\/silinx-fpga\/test)\/[^/]+\.test\.js$/;

/** The parts of CI's unit tests on each system: the one place that says how many (#11452; ci.yml's `parts` job makes the unit
 *  jobs' matrix of it). For a part of about 60 minutes at most on the slowest runners seen, of its job's 90: measured on
 *  2026-12-28, a Linux runner takes up to 1.38 times the recorded times and a Windows one up to 2, three files at a time.
 *  (macOS: its machines are few, so its parts are longer; one of eight was cancelled at the 90 minutes on 2026-12-31, #12061.) */
export const UNIT_PARTS = { 'ubuntu-latest': 14, 'macos-latest': 9, 'windows-latest': 12 };

/** The matrix of CI's unit jobs, whose systems ci.yml names itself (its runners, #482): each system's `parts`, the `shards`
 *  from 1 to the most of them, and the ones a system does not have (`exclude`: [{ os, shard }]). */
export function unitMatrix(parts = UNIT_PARTS) {
  const shards = Array.from({ length: Math.max(...Object.values(parts)) }, (_, k) => k + 1);
  return { parts, shards, exclude: Object.entries(parts).flatMap(([os, n]) => shards.filter(s => s > n).map(shard => ({ os, shard }))) };
}

/** The toolchain's heaviest unit tests (#3124): the whole open flow on every feature, device and example, the
 *  post-place & route and the Spartan-6 models of the examples, the synthesis compared on the corpus, nextpnr's engine,
 *  micro80 routed by router 1 on the Basys 3 (up to 15 minutes on a slow Windows runner, #4429).
 *  About half the unit tests' time; CI runs them on Linux only, macOS and Windows the others (--light), with
 *  test/open-flow.test.js (blinky to a bitstream, the shipped devices) and the small tests of each step as their smoke test. */
export const HEAVY = [
  // (the Cyclone V's, the SystemVerilog examples' on the 7-series, Spartan-3E and Spartan-6, the Mimas V2's packed examples:
  // 1000 to 1300 s each in 16.0.3's CI run, the heavy share back above 40% when the timings were refreshed, #9257; each
  // file past 15 minutes in two, #9257; the EDGE Spartan 6's packed examples and the Lattice's in SystemVerilog, over 600 s each,
  // their sisters here too, the share below 40% again when the timings were refreshed, #10331)
  'packages/silinx-fpga/test/nextpnr-engine.test.js', 'packages/silinx-fpga/test/nextpnr-hard.test.js',
  // (the Arty Z7's and the iCE40's routed examples, about 1400 s each in CI's run of 2026-12-02: the heavy share back
  // above 40% when the timings were refreshed, #6975; a file a part, vga's apart, #6991)
  'test/arty-z7-10-routed-vga.test.js', 'test/arty-z7-10-routed.test.js', 'test/arty-z7-routed-2.test.js', 'test/arty-z7-routed.test.js', 'test/blockram-flow.test.js',
  'test/carry-chain.test.js', 'test/carry-select.test.js', 'test/clocking-flow.test.js', 'test/cora-z7-routed-vga.test.js', 'test/cora-z7-routed.test.js', 'test/examples-atlys.test.js',
  'test/examples-cyclone5-2.test.js', 'test/examples-cyclone5.test.js', 'test/examples-nextpnr-s3e-2.test.js', 'test/examples-nextpnr-s3e-3.test.js', 'test/examples-nextpnr-s3e.test.js', 'test/examples-nextpnr-s6-2.test.js', 'test/examples-nextpnr-s6-pack-2.test.js', 'test/examples-nextpnr-s6-pack-atlys-2.test.js', 'test/examples-nextpnr-s6-pack-atlys-clock.test.js',
  'test/examples-nextpnr-s6-pack-atlys.test.js', 'test/examples-nextpnr-s6-pack-edge-spartan6.test.js', 'test/examples-nextpnr-s6-pack-mimas-v2-2.test.js', 'test/examples-nextpnr-s6-pack-mimas-v2.test.js', 'test/examples-nextpnr-s6-pack.test.js',
  'test/examples-nextpnr-s6.test.js', 'test/examples-nexys2-1200.test.js', 'test/examples-nexys2.test.js', 'test/examples-nexys3.test.js',
  // (every example implemented, then its routed design simulated against its netlist: 4 to 6 minutes a board, #7583)
  'test/examples-s6-sim-2.test.js', 'test/examples-s6-sim-atlys-2.test.js', 'test/examples-s6-sim-atlys.test.js',
  'test/examples-s6-sim-edge-spartan6-2.test.js', 'test/examples-s6-sim-edge-spartan6.test.js', 'test/examples-s6-sim.test.js',
  'test/examples-sv-lattice.test.js', 'test/examples-sv-s3e-s6-2.test.js', 'test/examples-sv-s3e-s6.test.js', 'test/examples-sv-xc7-2.test.js', 'test/examples-sv-xc7.test.js', 'test/examples.test.js', 'test/ice40-routed-vga.test.js', 'test/ice40-routed.test.js', 'test/lut-resynth.test.js',
  'test/nextpnr-size.test.js', 'test/nextpnr-xc7-cyinit.test.js', 'test/nextpnr-xc7-micro80.test.js',
  'test/open-flow-clocks-dcm.test.js', 'test/open-flow-clocks.test.js', 'test/open-flow-core.test.js', 'test/open-flow-features.test.js',
  'test/open-flow-io-clocks.test.js', 'test/open-flow-io.test.js',
  // (nextpnr on the XC6SLX45, three seeds a language: past its tests' 600 s on a Windows runner, #5140; a file a part, #5813)
  'test/s6-pad-paths-atlys.test.js', 'test/s6-pad-paths.test.js', 'test/s6-place.test.js',
  'test/sim-model-examples-isqrt.test.js', 'test/sim-model-examples-micro80.test.js',
  'test/sim-model-examples-stopwatch.test.js', 'test/sim-model-examples.test.js', 'test/sim-model-impl.test.js',
  'test/sim-model-par-examples-isqrt.test.js', 'test/sim-model-par-examples-stopwatch.test.js', 'test/sim-model-par-examples.test.js',
  'test/sim-model-par-micro80.test.js', 'test/sim-model-par-vga-verilog.test.js', 'test/sim-model-par-vga.test.js',
  'test/sim-model-par.test.js', 'test/sim-model-s6-micro80.test.js', 'test/sim-model-s6-vga-verilog.test.js',
  'test/sim-model-s6-vga.test.js', 'test/sim-model-s6.test.js',
  'test/synth-diff-fixtures.test.js', 'test/synth-diff.test.js', 'test/synth-fsm.test.js', 'test/synth-goal.test.js',
  'test/synth-open-2.test.js', 'test/synth-open-memories.test.js', 'test/synth-open.test.js', 'test/synth-quality.test.js',
  // (Verify's ABC on stopwatch and micro80: 30 s and 20 s here, past its 120 s check limit on a slow Windows runner, #4548)
  'test/verify-abc.test.js',
];

/** The test files of a folder (dir 'test', the UI tests' 'test/ui'), relative to the root with '/', sorted. */
export function testFiles(root = ROOT, dir = 'test') {
  return fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith('.test.js')).sort().map(f => `${dir}/${f}`);
}

/** The unit test files of all their folders (UNIT_DIRS, those there are), sorted. */
export function unitFiles(root = ROOT) {
  return UNIT_DIRS.filter(d => fs.existsSync(path.join(root, d))).flatMap(d => testFiles(root, d)).sort();
}

/** The weight of each file: its time, or the median of the known ones (1 when none is known). */
export function weights(files, timings = {}) {
  const known = files.map(f => timings[f]).filter(t => typeof t === 'number' && t >= 0).sort((a, b) => a - b);
  const median = known.length ? known[Math.floor((known.length - 1) / 2)] : 1;
  return Object.fromEntries(files.map(f => [f, typeof timings[f] === 'number' && timings[f] >= 0 ? timings[f] : median]));
}

/** n parts of about the same weight: the heaviest file first, into the lightest part (the first on a tie). */
export function balance(files, weight, n) {
  if (!Number.isInteger(n) || n < 1) throw new Error(`the number of parts must be a whole number from 1: ${n}`);
  const parts = Array.from({ length: n }, () => ({ files: [], time: 0 }));
  const order = [...files].sort((a, b) => weight[b] - weight[a] || (a < b ? -1 : a > b ? 1 : 0));
  for (const f of order) {
    let best = parts[0];
    for (const p of parts) if (p.time < best.time) best = p;
    best.files.push(f);
    best.time += weight[f];
  }
  for (const p of parts) p.files.sort();
  return parts;
}

/** { i, n } from 'i/n' (1 ≤ i ≤ n), or an error. */
export function parseShard(arg) {
  const m = /^(\d+)\/(\d+)$/.exec(arg ?? '');
  const i = m && Number(m[1]), n = m && Number(m[2]);
  if (!m || n < 1 || i < 1 || i > n) throw new Error(`the part as i/n, 1 ≤ i ≤ n: ${arg ?? '(none)'}`);
  return { i, n };
}

export function readTimings(root = ROOT) {
  try { return JSON.parse(fs.readFileSync(path.join(root, TIMINGS), 'utf8')); } catch { return {}; }
}

function main() {
  const [arg, ...args] = process.argv.slice(2);
  if (arg === '--matrix') { for (const [k, v] of Object.entries(unitMatrix())) console.log(`${k}=${JSON.stringify(v)}`); return; }
  let shard;
  try { shard = parseShard(arg); } catch (e) { console.error(e.message); process.exit(2); }
  const ui = args.includes('--ui'), light = args.includes('--light'), usability = args.includes('--usability');
  const rest = args.filter(a => a !== '--ui' && a !== '--light' && a !== '--usability');
  const dry = rest.includes('--dry-run'), list = rest.includes('--list');
  const files = usability ? testFiles(ROOT, 'test/usability') : ui ? testFiles(ROOT, 'test/ui') : unitFiles(ROOT).filter(f => !light || !HEAVY.includes(f));
  const w = weights(files, readTimings());
  const parts = balance(files, w, shard.n);
  if (dry) {
    parts.forEach((p, k) => {
      console.log(`${k + 1}/${shard.n}: ${p.files.length} files, ~${Math.round(p.time / 60)} min`);
      if (list) for (const f of p.files) console.log(`  ${f} ${w[f]} s`);
    });
    return;
  }
  const part = parts[shard.i - 1];
  console.log(`${usability ? 'usability' : ui ? 'UI' : 'unit'} tests, part ${shard.i}/${shard.n}: ${part.files.length} of ${files.length} files, ~${Math.round(part.time / 60)} min measured`);
  if (!part.files.length) return;
  const r = spawnSync(process.execPath, ['--test', ...rest, ...part.files], { cwd: ROOT, stdio: 'inherit' });
  process.exit(r.status ?? 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
