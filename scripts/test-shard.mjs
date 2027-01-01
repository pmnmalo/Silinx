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
//     (--light: the unit tests but those CI runs on Linux only: the toolchain's heaviest, HEAVY, #3124, and other long ones, LONG, #11478)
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

/** Other long unit tests CI runs on Linux only (#11478): over a minute each, they compute (the synthesis, the placement, the
 *  simulation, the layout of a drawing) and say nothing of the system they run on; 40% of Windows's and macOS's unit tests'
 *  time, and none failed on one of those alone in the 22 failed runs of CI from 14 to 31 December 2026. Not here, however long:
 *  a test of how a project is kept on disk, of a server, processes, threads, memory, the system's compiler or its paths as they are written, and
 *  a quick build of each family (test/test-shard.test.js names it). A new long test that says something of the system stays out. */
export const LONG = [
  'test/c-agg-mem.test.js', 'test/c-chain.test.js', 'test/c-float-units.test.js', 'test/c-mul-blocks.test.js', 'test/c-ports.test.js',
  'test/circuit-ff-controls.test.js', 'test/circuit-model-decoders.test.js', 'test/circuit-model-mux.test.js', 'test/circuit-to-sch.test.js',
  'test/compiled-sim.test.js', 'test/compiled-words.test.js', 'test/concat-variable-part.test.js', 'test/constraint-paths.test.js',
  'test/constraints-said.test.js', 'test/designs-corpus-fixes.test.js', 'test/diagram-corpus-synth.test.js', 'test/diff-synth-resets.test.js',
  'test/ecp5-netlist-micro80.test.js', 'test/ecp5-netlist.test.js', 'test/ecp5-routed.test.js', 'test/emulate-boards.test.js',
  'test/examples-ecp5.test.js', 'test/examples-edge-spartan6.test.js', 'test/examples-gatemate.test.js', 'test/examples-gowin-1k.test.js',
  'test/examples-gowin-20k.test.js', 'test/examples-gowin-25k.test.js', 'test/examples-gowin.test.js', 'test/examples-machxo2.test.js',
  'test/examples-mimas-v2.test.js', 'test/examples-nexus.test.js', 'test/examples-pixel-clock.test.js', 'test/examples-s3e-kit.test.js',
  'test/examples-sv-2.test.js', 'test/examples-sv-cyclone5.test.js', 'test/examples-sv-gowin.test.js', 'test/examples-sv.test.js',
  'test/examples-tb-levels.test.js', 'test/examples-xc3s1600e.test.js', 'test/flow-ide.test.js', 'test/for-own-variable.test.js',
  'test/fpga-bit-starts.test.js', 'test/gatemate-netlist-micro80.test.js', 'test/gatemate-netlist.test.js', 'test/gowin-diff-io.test.js',
  'test/gowin-dsp-registers.test.js', 'test/gowin-mixed-widths.test.js', 'test/gowin-netlist-micro80.test.js', 'test/gowin-netlist.test.js',
  'test/gowin-routed.test.js', 'test/gowin-write-data.test.js', 'test/hdl-to-sch-micro80.test.js', 'test/hdl-to-sch.test.js',
  'test/hls-fft-float-hdl.test.js', 'test/hls-fft-hdl.test.js', 'test/hls-fir-hdl.test.js', 'test/hls-fir-structure.test.js',
  'test/ice40-netlist.test.js', 'test/ila-insert.test.js', 'test/ila.test.js', 'test/inout-read-lattice.test.js', 'test/inout-read-others.test.js',
  'test/inout-read-spartan.test.js', 'test/io-attributes.test.js', 'test/lang-vhdl-aggregate-slices.test.js', 'test/lang-vhdl-arith-integer.test.js',
  'test/lang-vhdl-arith-shift.test.js', 'test/lang-vhdl-open-elements.test.js', 'test/lang-vhdl-part-edge.test.js',
  'test/lang-vhdl-record-convert.test.js', 'test/lint-drivers-calls.test.js', 'test/lint-drivers-loops.test.js', 'test/long-if-synth.test.js',
  'test/loop-write-back-synth.test.js', 'test/memory-style.test.js', 'test/nexus-netlist-micro80.test.js', 'test/nexus-netlist.test.js',
  'test/nexus-ram-yosys.test.js', 'test/open-flow-arty-a7-server.test.js', 'test/open-flow-arty-z7-server.test.js',
  'test/open-flow-cmod-a7-server.test.js', 'test/open-flow-cora-z7-07s-server.test.js', 'test/open-flow-cora-z7-server.test.js',
  'test/open-flow-spartan7-server.test.js', 'test/open-flow-xc7-server.test.js', 'test/open-flow-zynq-server.test.js',
  'test/pad-readers-families.test.js', 'test/pad-readers.test.js', 'test/pad-settings.test.js', 'test/part-of-part-forms.test.js',
  'test/part-of-part-write.test.js', 'test/path-drawing.test.js', 'test/pin-standards.test.js', 'test/pll-cyclone5-bits.test.js',
  'test/pll-cyclone5.test.js', 'test/port-ranges-lattice.test.js', 'test/port-ranges-others.test.js', 'test/port-ranges-spartan.test.js',
  'test/primitives-flow.test.js', 'test/pull-cells.test.js', 'test/resource-check.test.js', 'test/rom-luts.test.js', 'test/s6-bram-defaults.test.js',
  'test/s6-carry-constant-flow.test.js', 'test/s6-dsp-netlist.test.js', 'test/s6-dsp-timing.test.js', 'test/s6-f7-loop.test.js',
  'test/s6-faster-pins.test.js', 'test/s6-inverted-clocks.test.js', 'test/s6-opposite-init.test.js', 'test/s6-pack.test.js',
  'test/s6-pad-drives.test.js', 'test/s6-srl-cascade.test.js', 'test/s6-tristate-flow.test.js', 'test/s6-xdl-mem.test.js', 'test/s6-xdl.test.js',
  'test/schbeautify-sheet-micro80-columns.test.js', 'test/schbeautify-sheet-micro80.test.js', 'test/schbeautify.test.js', 'test/schchannels.test.js',
  'test/schematic-corpus-synth.test.js', 'test/signal-parameter-bounds.test.js', 'test/sim-direct.test.js', 'test/sim-model-postsynth.test.js',
  'test/sim-model-synth-vga.test.js', 'test/sim-model-vga.test.js', 'test/sim-model.test.js', 'test/slice-estimate.test.js', 'test/sv-writer.test.js',
  'test/symlib-mux.test.js', 'test/symlib.test.js', 'test/synth-brams-s6.test.js', 'test/synth-carry-delay.test.js',
  'test/synth-case-complete.test.js', 'test/synth-case-constants.test.js', 'test/synth-case-expression.test.js', 'test/synth-cmp.test.js',
  'test/synth-constant-blocks.test.js', 'test/synth-dsp.test.js', 'test/synth-front.test.js', 'test/synth-full-case.test.js',
  'test/synth-idle-inouts.test.js', 'test/synth-inout-kept.test.js', 'test/synth-inout-part.test.js', 'test/synth-leave.test.js',
  'test/synth-loop-small-reg.test.js', 'test/synth-open-domains.test.js', 'test/synth-output-arguments.test.js',
  'test/synth-shared-loop-variable.test.js', 'test/synth-shifts.test.js', 'test/synth-signed-case.test.js', 'test/synth-tristate.test.js',
  'test/techview.test.js', 'test/timing-bounds-s6.test.js', 'test/timing-bounds.test.js', 'test/timing-inverted-clock.test.js',
  'test/timing-pads.test.js', 'test/timing-paths.test.js', 'test/timing-untimed.test.js', 'test/unisim-s6.test.js', 'test/verify.test.js',
  'test/xc7-netlist.test.js', 'test/xc7-routed-nexys-a7.test.js', 'test/xc7-routed.test.js', 'test/xc7-srl.test.js', 'test/zybo-z7-10-routed.test.js',
  'test/zynq-routed.test.js',
];

/** Whether CI runs a unit test file on Linux only (--light: the others). */
export const linuxOnly = f => HEAVY.includes(f) || LONG.includes(f);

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
  const files = usability ? testFiles(ROOT, 'test/usability') : ui ? testFiles(ROOT, 'test/ui') : unitFiles(ROOT).filter(f => !light || !linuxOnly(f));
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
