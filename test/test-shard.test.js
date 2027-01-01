// The unit tests in parts of about the same time (#573), and the UI tests (#912): scripts/test-shard.mjs, the
// reporter of each file's time (scripts/test-times-reporter.mjs) and the timings refreshed from CI
// (scripts/update-test-timings.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { testFiles, unitFiles, UNIT_DIRS, UNIT_TESTS, HEAVY, LONG, linuxOnly, weights, balance, parseShard, readTimings, unitMatrix, UNIT_PARTS, TIMINGS } from '../scripts/test-shard.mjs';
import { merge, readParts, sameSpeed } from '../scripts/update-test-timings.mjs';
import { addFileTime } from '../scripts/test-times-reporter.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-test-shard-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('test shard: i/n parsed, out of range refused', () => {
  assert.deepEqual(parseShard('1/4'), { i: 1, n: 4 });
  assert.deepEqual(parseShard('4/4'), { i: 4, n: 4 });
  for (const bad of ['0/4', '5/4', '1/0', '1', '', undefined, 'a/b', '1/4/2'])
    assert.throws(() => parseShard(bad), /^Error: the part as i\/n, 1 ≤ i ≤ n: /, String(bad));
});

test('test shard: a file not measured weighs the median of the measured ones; none measured: 1 each', () => {
  assert.deepEqual(weights(['a', 'b', 'c', 'd'], { a: 10, b: 2, c: 4, x: 99 }), { a: 10, b: 2, c: 4, d: 4 });
  assert.deepEqual(weights(['a', 'b'], { a: 3, b: 5 }), { a: 3, b: 5 });
  assert.deepEqual(weights(['a', 'b', 'c'], { a: 3, b: 5, c: 'x' }), { a: 3, b: 5, c: 3 }, 'a value that is not a time: the median');
  assert.deepEqual(weights(['a', 'b'], {}), { a: 1, b: 1 });
});

test('test shard: the heaviest first into the lightest part; every file in one part only; deterministic', () => {
  const w = { a: 16, b: 10, c: 9, d: 7, e: 6, f: 5, g: 3, h: 1 };
  const parts = balance(Object.keys(w).reverse(), w, 3);
  // a 16; b 10; c 9; d into c's (16); e into b's (16); f, g, h each into the first of the lightest
  assert.deepEqual(parts.map(p => p.files), [['a', 'f'], ['b', 'e', 'g'], ['c', 'd', 'h']]);
  assert.deepEqual(parts.map(p => p.time), [21, 19, 17]);
  assert.deepEqual(balance(Object.keys(w), w, 3), parts, 'the order given does not matter');
  // as many parts as files, more parts than files, one part
  assert.deepEqual(balance(['x', 'y'], { x: 1, y: 1 }, 2).map(p => p.files), [['x'], ['y']]);
  assert.deepEqual(balance(['x'], { x: 1 }, 3).map(p => p.files), [['x'], [], []]);
  assert.deepEqual(balance(['y', 'x'], { x: 1, y: 2 }, 1).map(p => p.files), [['x', 'y']]);
  for (const n of [0, 1.5, -1]) assert.throws(() => balance(['x'], { x: 1 }, n), /the number of parts must be a whole number from 1/);
});

// #3124: the toolchain's heaviest unit tests, on Linux only in CI (macOS and Windows: --light): test files that exist, sorted;
// about half the unit tests' time, none of the open flow's smoke test (blinky to a bitstream) nor a file over a part's time
test('test shard: the heaviest unit tests (HEAVY): existing files, about half the time, the smoke test left in', () => {
  const files = unitFiles(), t = readTimings();
  assert.deepEqual(HEAVY, [...new Set(HEAVY)].sort(), 'sorted, each once');
  for (const f of HEAVY) assert.ok(files.includes(f), `${f}: not a unit test file`);
  for (const f of ['test/open-flow.test.js', 'test/s6-devices.test.js', 'test/ice40.test.js', 'test/mcp-link.test.js']) assert.ok(!HEAVY.includes(f), f);
  const w = weights(files, t), sum = l => l.reduce((s, f) => s + w[f], 0);
  const share = sum(HEAVY) / sum(files);
  // (the least was 40%: they are 38% by the times refreshed in #11452, the others having grown and the Spartan-6's builds, most of
  // them here, taking less since #11467; to move more files here would take their tests off macOS and Windows)
  // (35% by the times of 2026-12-31, #12061: the same, the others grown again)
  assert.ok(share > 0.3 && share < 0.7, `${Math.round(share * 100)}% of the time`);
  // every file within a fifteen minutes' budget (#566, scripts/test-file-times.mjs; every one since #6991)
  assert.deepEqual(files.filter(f => w[f] >= 15 * 60).map(f => `${f}: ${w[f]} s, split it (#3124, #6991)`), []);
});

// #11478: the other long ones, on Linux only too: they exist, none of them twice; what says something of the system is in
// neither list, and each family of the toolchain keeps a quick build on the three systems
const QUICK = {
  'Spartan-3E': 'open-flow-parts', 'Spartan-6': 's6-nextpnr-pack', iCE40: 'open-flow-ice40-server', ECP5: 'open-flow-ecp5-server', Gowin: 'open-flow-gowin-server',
  GateMate: 'gatemate', 'MachXO2, MachXO3': 'machxo2', '7-series': 'open-flow-xc7-seeds-server', 'Cyclone V': 'mistral', Nexus: 'nexus',
};
const OF_THE_SYSTEM = ['boards-cora-z7-07s', 'c-mem', 'c-processes', 'circuit-xst', 'grade-bench', 'grade-zynq-fn', 'hls-blackbox-flow', 'nextpnr-xc7-memory', 'open-flow',
  'power', 'related-tests', 's6-devices', 's6-research', 'synthesis-log-warnings', 'system-example', 'yosys-workers'];
test('#11478 test shard: the other long unit tests on Linux only (LONG): existing files, a quick build of each family and the tests of the system left in', () => {
  const files = unitFiles(), t = readTimings();
  assert.deepEqual(LONG, [...new Set(LONG)].sort(), 'sorted, each once');
  for (const f of LONG) assert.ok(files.includes(f), `${f}: not a unit test file`);
  assert.deepEqual(LONG.filter(f => HEAVY.includes(f)), [], 'in one list only');
  for (const [family, n] of Object.entries(QUICK)) {
    const f = `test/${n}.test.js`;
    assert.ok(files.includes(f) && !linuxOnly(f), `${family}: ${f}`);
    assert.ok(t[f] < 120, `${family}: ${f} takes ${t[f]} s`);
  }
  for (const n of OF_THE_SYSTEM) assert.ok(files.includes(`test/${n}.test.js`) && !linuxOnly(`test/${n}.test.js`), n);
  // (what it expects written with the system's own separator or line end, as power.test.js's paths)
  for (const f of LONG) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /\bpath\.sep\b|\bos\.EOL\b|\bprocess\.platform\b/, f);
  assert.deepEqual(files.filter(linuxOnly), [...HEAVY, ...LONG].sort());
});

// the parts of the repository's files by its timings: within a fifth of each other, or the longest file's time
function assertBalanced(files, t, n) {
  const w = weights(files, t);
  const parts = balance(files, w, n);
  assert.deepEqual(parts.flatMap(p => p.files).sort(), files, 'every file once');
  const longest = Math.max(...Object.values(w));
  const [lo, hi] = [Math.min(...parts.map(p => p.time)), Math.max(...parts.map(p => p.time))];
  assert.ok(hi <= Math.max(lo * 1.2, longest + lo * 0.2), `parts ${parts.map(p => Math.round(p.time)).join(' / ')} s`);
}

test('test shard: the repository\'s timings — measured files that exist, in seconds; the unit tests\' parts (UNIT_PARTS on each system, #11452) and each interface\'s three UI parts within a fifth of each other or one file long', () => {
  // the unit tests: the IDE's and the toolchain package's (#1680)
  const files = unitFiles(), uiFiles = testFiles(ROOT, 'test/ui');
  assert.deepEqual(UNIT_DIRS, ['test', 'packages/silinx-fpga/test']);
  assert.ok(files.length > 100 && files.every(f => UNIT_TESTS.test(f)), String(files.length));
  assert.deepEqual(files, [...testFiles(), ...testFiles(ROOT, 'packages/silinx-fpga/test')].sort());
  assert.ok(files.includes('packages/silinx-fpga/test/fpga-hard.test.js') && files.includes('test/flow-ide.test.js'));
  assert.ok(!files.includes('packages/silinx-fpga/test/fpga-sim.js'), 'test files only');
  assert.ok(uiFiles.length > 50 && uiFiles.every(f => /^test\/ui\/[\w.-]+\.test\.js$/.test(f)), String(uiFiles.length));
  assert.ok(!uiFiles.includes('test/ui/harness.js'), 'test files only');
  for (const l of [files, uiFiles]) assert.deepEqual(l, [...l].sort());
  const t = readTimings();
  const keys = Object.keys(t);
  for (const [l, what] of [[files, 'unit'], [uiFiles, 'UI']]) {
    const n = l.filter(f => f in t).length;
    assert.ok(n >= l.length * 0.8, `${n} of ${l.length} ${what} files measured (node scripts/update-test-timings.mjs <run id>)`);
  }
  const usFiles = testFiles(ROOT, 'test/usability');
  for (const f of keys) {
    assert.ok(files.includes(f) || uiFiles.includes(f) || usFiles.includes(f), `${TIMINGS}: ${f} is not a test file any more`);
    assert.ok(typeof t[f] === 'number' && t[f] >= 0, `${f}: ${t[f]}`);
  }
  assert.deepEqual(keys, [...keys].sort(), 'sorted (a refresh changes only the times)');
  const light = files.filter(f => !linuxOnly(f));
  for (const [os, n] of Object.entries(UNIT_PARTS)) assertBalanced(os === 'ubuntu-latest' ? files : light, t, n);
  assertBalanced(light, t, 3);
  assertBalanced(uiFiles, t, 10);   // (CI's ten parts per interface, #11243; eight since #9511, seven since #8470)
  // (a part well under its step's 40 minutes: the slowest runner seen took 1.18 of the parts' average, #11243; at least 1.12, #9511)
  const wUi = weights(uiFiles, t), longest = Math.max(...balance(uiFiles, wUi, 10).map(p => p.time)) / 60;
  assert.ok(longest * 1.2 < 40, `a UI part of ${longest.toFixed(1)} min: one more part in ci.yml`);
  // a UI file not measured weighs the UI files' median, not the unit files'
  const w = weights([...uiFiles, 'test/ui/new.test.js'], t);
  const ui = uiFiles.map(f => t[f]).filter(v => v != null).sort((a, b) => a - b);
  assert.equal(w['test/ui/new.test.js'], ui[Math.floor((ui.length - 1) / 2)]);
});

// #11452: a part's minutes on the slowest runner seen: its files' recorded minutes, three files at a time (2.8 on average), by how
// much slower than the recorded times that runner is (Linux 1.38, Windows 1.95, macOS 1.72 with two at a time: CI's four runs of
// 2026-12-28); well under the job's 90, so that the timings refreshed, or a test's time grown, say it here and not at a release
const SLOWEST = { 'ubuntu-latest': 1.38 / 2.82, 'windows-latest': 1.95 / 2.82, 'macos-latest': 0.612 };
test('test shard: a unit part well under its job\'s 90 minutes on the slowest runner seen (#11452)', () => {
  const files = unitFiles(), t = readTimings();
  assert.deepEqual(Object.keys(SLOWEST).sort(), Object.keys(UNIT_PARTS).sort());
  const longest = (os, n, runs = f => !linuxOnly(f)) => { const l = os === 'ubuntu-latest' ? files : files.filter(runs); return Math.max(...balance(l, weights(l, t), n).map(p => p.time)) / 60 * SLOWEST[os]; };
  for (const [os, n] of Object.entries(UNIT_PARTS)) assert.ok(longest(os, n) < 75, `${os}: a part of ${longest(os, n).toFixed(0)} min on a slow runner: one more in UNIT_PARTS`);
  // the parts of before, nine and eight (Windows's with LONG's files too, #11478): what was cancelled at 90 minutes is told
  for (const [os, n] of [['ubuntu-latest', 9], ['windows-latest', 8]]) assert.ok(longest(os, n, f => !HEAVY.includes(f)) > 75, `${os}, ${n} parts: ${longest(os, n).toFixed(0)} min`);
});

test('test shard: the matrix of CI\'s unit jobs (#11452): each system\'s parts once, the ones past its number excluded', () => {
  assert.deepEqual(unitMatrix({ a: 3, b: 1 }), { parts: { a: 3, b: 1 }, shards: [1, 2, 3], exclude: [{ os: 'b', shard: 2 }, { os: 'b', shard: 3 }] });
  assert.deepEqual(unitMatrix({ a: 2, b: 2 }).exclude, []);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/test-shard.mjs'), '--matrix'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '', 'no warnings');
  // (a job's outputs, a line each)
  const out = Object.fromEntries(r.stdout.trimEnd().split('\n').map(l => [l.slice(0, l.indexOf('=')), JSON.parse(l.slice(l.indexOf('=') + 1))]));
  assert.deepEqual(out, unitMatrix());
  // GitHub's product of the systems and the shards, less the excluded: as many jobs as parts
  const jobs = Object.keys(out.parts).flatMap(os => out.shards.map(shard => ({ os, shard }))).filter(j => !out.exclude.some(e => e.os === j.os && e.shard === j.shard));
  for (const [os, n] of Object.entries(UNIT_PARTS)) assert.deepEqual(jobs.filter(j => j.os === os).map(j => j.shard), Array.from({ length: n }, (_, k) => k + 1), os);
});

test('test shard: the command line — the dry run lists the parts, a part runs its files with node --test, a bad part refused', (t) => {
  const run = (...a) => spawnSync(process.execPath, [path.join(ROOT, 'scripts/test-shard.mjs'), ...a], { cwd: ROOT, encoding: 'utf8' });
  const dry = run('1/4', '--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(dry.stderr, '', 'no warnings');
  const lines = dry.stdout.trim().split('\n');
  assert.equal(lines.length, 4);
  lines.forEach((l, k) => assert.match(l, new RegExp(`^${k + 1}/4: \\d+ files, ~\\d+ min$`)));
  assert.equal(lines.reduce((s, l) => s + Number(/: (\d+) files/.exec(l)[1]), 0), unitFiles().length);
  // --light (#3124): the parts of the unit tests but HEAVY and LONG (#11478)
  const light = run('1/3', '--light', '--dry-run');
  assert.equal(light.status, 0, light.stderr);
  assert.equal(light.stderr, '', 'no warnings');
  const lightLines = light.stdout.trim().split('\n');
  assert.equal(lightLines.length, 3);
  assert.equal(lightLines.reduce((s, l) => s + Number(/: (\d+) files/.exec(l)[1]), 0), unitFiles().filter(f => !linuxOnly(f)).length);
  // the UI tests' parts (#912): every UI file in one of them
  const uiDry = run('2/4', '--ui', '--dry-run');
  assert.equal(uiDry.status, 0, uiDry.stderr);
  assert.equal(uiDry.stderr, '', 'no warnings');
  const uiLines = uiDry.stdout.trim().split('\n');
  assert.equal(uiLines.length, 4);
  uiLines.forEach((l, k) => assert.match(l, new RegExp(`^${k + 1}/4: \\d+ files, ~\\d+ min$`)));
  assert.equal(uiLines.reduce((s, l) => s + Number(/: (\d+) files/.exec(l)[1]), 0), testFiles(ROOT, 'test/ui').length);
  const bad = run('5/4');
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout, '');
  assert.equal(bad.stderr, 'the part as i/n, 1 ≤ i ≤ n: 5/4\n');
  // a part's run: in a copy with three test files, one of which fails; its status is node --test's
  const dir = tmp(t);
  fs.mkdirSync(path.join(dir, 'scripts')); fs.mkdirSync(path.join(dir, 'test'));
  for (const f of ['test-shard.mjs', 'test-times-reporter.mjs']) fs.copyFileSync(path.join(ROOT, 'scripts', f), path.join(dir, 'scripts', f));
  fs.writeFileSync(path.join(dir, 'test', 'a.test.js'), "import { test } from 'node:test'; test('a', () => {});\n");
  fs.writeFileSync(path.join(dir, 'test', 'b.test.js'), "import { test } from 'node:test'; test('b', () => { throw new Error('b fails'); });\n");
  fs.writeFileSync(path.join(dir, 'test', 'c.test.js'), "import { test } from 'node:test'; test('c1', () => {}); test('c2', () => {});\n");
  fs.writeFileSync(path.join(dir, 'test', 'timings.json'), JSON.stringify({ 'test/a.test.js': 1, 'test/b.test.js': 5, 'test/c.test.js': 3 }));
  // (without NODE_TEST_CONTEXT, which this test's own runner sets: with it a node --test reports to its
  // parent runner and ends 0)
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const part = (i) => spawnSync(process.execPath, ['scripts/test-shard.mjs', `${i}/2`, '--test-reporter=tap', '--test-reporter-destination=stdout',
    '--test-reporter=./scripts/test-times-reporter.mjs', `--test-reporter-destination=times-${i}.json`], { cwd: dir, encoding: 'utf8', env });
  const p1 = part(1), p2 = part(2);
  assert.match(p1.stdout, /^unit tests, part 1\/2: 1 of 3 files, ~0 min measured\n/);
  assert.equal(p1.status, 1, 'b fails');
  assert.match(p1.stdout, /^not ok 1 - b$/m);
  assert.match(p2.stdout, /^unit tests, part 2\/2: 2 of 3 files, ~0 min measured\n/);
  assert.equal(p2.status, 0, p2.stdout);
  assert.match(p2.stdout, /^ok 1 - a$/m);
  assert.match(p2.stdout, /^ok \d - c2$/m);
  // each file's time, as the reporter writes it
  const times = [1, 2].map(i => JSON.parse(fs.readFileSync(path.join(dir, `times-${i}.json`), 'utf8')));
  assert.deepEqual(Object.keys(times[0]), ['test/b.test.js']);
  assert.deepEqual(Object.keys(times[1]), ['test/a.test.js', 'test/c.test.js']);
  for (const v of [...Object.values(times[0]), ...Object.values(times[1])]) assert.ok(typeof v === 'number' && v >= 0 && v < 30, String(v));
  // a UI part (#912): test/ui's files, the options before them (--test-concurrency=1: one file after the
  // other), each file's time though its tests are declared by a helper (as the UI tests' uiTest())
  fs.mkdirSync(path.join(dir, 'test', 'ui'));
  fs.writeFileSync(path.join(dir, 'test', 'ui', 'helper.js'), "import { test } from 'node:test';\nimport fs from 'node:fs';\n" +
    "export const slow = (name) => test(name, async () => { fs.appendFileSync('order.log', `start ${name}\\n`); await new Promise(r => setTimeout(r, 300)); fs.appendFileSync('order.log', `end ${name}\\n`); });\n");
  for (const n of ['x', 'y', 'z']) fs.writeFileSync(path.join(dir, 'test', 'ui', `${n}.test.js`), `import { slow } from './helper.js'; slow('${n}');\n`);
  const ui = spawnSync(process.execPath, ['scripts/test-shard.mjs', '1/1', '--ui', '--test-concurrency=1', '--test-reporter=tap', '--test-reporter-destination=stdout',
    '--test-reporter=./scripts/test-times-reporter.mjs', '--test-reporter-destination=times-ui.json'], { cwd: dir, encoding: 'utf8', env });
  assert.equal(ui.status, 0, ui.stdout + ui.stderr);
  assert.match(ui.stdout, /^UI tests, part 1\/1: 3 of 3 files, ~0 min measured\n/);
  assert.equal(fs.readFileSync(path.join(dir, 'order.log'), 'utf8'), 'start x\nend x\nstart y\nend y\nstart z\nend z\n', 'one file at a time');
  const uiTimes = JSON.parse(fs.readFileSync(path.join(dir, 'times-ui.json'), 'utf8'));
  assert.deepEqual(Object.keys(uiTimes), ['test/ui/x.test.js', 'test/ui/y.test.js', 'test/ui/z.test.js'], 'the test files, not the helper');
  for (const v of Object.values(uiTimes)) assert.ok(v >= 0.3 && v < 30, String(v));
  // a usability part (#5148): test/usability's files only (not its lib/ nor test/ui's), one at a time
  fs.mkdirSync(path.join(dir, 'test', 'usability', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'test', 'usability', 'lib', 'helper.js'), "export * from '../../ui/helper.js';\n");
  for (const n of ['u', 'v']) fs.writeFileSync(path.join(dir, 'test', 'usability', `${n}.test.js`), `import { slow } from './lib/helper.js'; slow('${n}');\n`);
  fs.rmSync(path.join(dir, 'order.log'));
  const us = spawnSync(process.execPath, ['scripts/test-shard.mjs', '1/1', '--usability', '--test-concurrency=1', '--test-reporter=tap', '--test-reporter-destination=stdout'],
    { cwd: dir, encoding: 'utf8', env });
  assert.equal(us.status, 0, us.stdout + us.stderr);
  assert.match(us.stdout, /^usability tests, part 1\/1: 2 of 2 files, ~0 min measured\n/);
  assert.equal(fs.readFileSync(path.join(dir, 'order.log'), 'utf8'), 'start u\nend u\nstart v\nend v\n', 'one file at a time');
  // the repository's: every file of test/usability in one of the parts
  const usDry = run('1/2', '--usability', '--dry-run');
  assert.equal(usDry.status, 0, usDry.stderr);
  assert.equal(usDry.stdout.trim().split('\n').reduce((x, l) => x + Number(/: (\d+) files/.exec(l)[1]), 0), testFiles(ROOT, 'test/usability').length);
});

// #5295: the weekly usability job's four parts a configuration (usability.yml; three until #9253's last sessions): every file
// once, each part about the same time and well under the step's 15 minutes (a fifth part when they are not)
test('test shard: the usability tests\' four parts — every file once, measured or estimated, each part well under 15 minutes', () => {
  const files = testFiles(ROOT, 'test/usability'), t = readTimings();
  assert.ok(files.length >= 20 && files.every(f => /^test\/usability\/[\w.-]+\.test\.js$/.test(f)), String(files.length));
  const unmeasured = files.filter(f => !(f in t));
  assert.ok(unmeasured.length <= 3, `not in ${TIMINGS}: ${unmeasured.join(', ')} (node scripts/update-test-timings.mjs <a Usability run's id>)`);
  assertBalanced(files, t, 4);
  const parts = balance(files, weights(files, t), 4);
  for (const p of parts) assert.ok(p.time < 10 * 60, `a part of ${Math.round(p.time)} s: five parts in usability.yml`);
  // the workflow's parts are these: 4 a configuration, the files asked for by hand in one
  const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/usability.yml'), 'utf8');
  assert.match(yml, /^ {10}n=4; \[ \$\{#files\[@\]\} -gt 0 \] && n=1$/m);
  assert.match(yml, /scripts\/test-shard\.mjs "\$PART\/\$PARTS" --usability/);
  assert.match(yml, /name: usability-times-\$\{\{ matrix\.interface \}\}-\$\{\{ matrix\.lang \}\}-\$\{\{ matrix\.part \}\}$/m);
  // --dry-run --list: each part's files, every file once
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/test-shard.mjs'), '1/4', '--usability', '--dry-run', '--list'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.deepEqual(lines.filter(l => !l.startsWith('  ')), parts.map((p, k) => `${k + 1}/4: ${p.files.length} files, ~${Math.round(p.time / 60)} min`));
  assert.deepEqual(lines.filter(l => l.startsWith('  ')).map(l => l.trim().split(' ')[0]).sort(), files);
});

test('test times reporter: each file\'s own summary (#912), the run\'s and the tests\' events ignored', () => {
  const times = {};
  const sum = (file, ms) => ({ type: 'test:summary', data: { file, duration_ms: ms, success: true, counts: {} } });
  for (const e of [sum(path.resolve('test/ui/a.test.js'), 1500), sum(path.resolve('test/b.test.js'), 200), sum(undefined, 9999),
    { type: 'test:pass', data: { file: path.resolve('test/ui/harness.js'), nesting: 0, details: { duration_ms: 9999 } } },
    { type: 'test:summary', data: { file: path.resolve('test/c.test.js') } }])
    addFileTime(times, e);
  assert.deepEqual(times, { 'test/ui/a.test.js': 1.5, 'test/b.test.js': 0.2 });
});

test('test timings: merged from the parts, the files that no longer exist left out; read from the downloaded artifacts', (t) => {
  assert.deepEqual(merge([{ 'test/b.test.js': 2 }, { 'test/a.test.js': 1.5, 'test/gone.test.js': 9, 'test/c.test.js': 'x' }], ['test/a.test.js', 'test/b.test.js', 'test/c.test.js']),
    { 'test/a.test.js': 1.5, 'test/b.test.js': 2 });
  // a UI file measured in each interface (#912): the longer time
  assert.deepEqual(merge([{ 'test/ui/u.test.js': 4 }, { 'test/ui/u.test.js': 6 }, { 'test/ui/u.test.js': 5 }], ['test/ui/u.test.js']), { 'test/ui/u.test.js': 6 });
  // the usability files are measured by a workflow of their own (#5295): a CI run keeps their times, a Usability
  // run the others'; a file measured replaces its time, one not measured keeps it (a part cut off, #5836), one that no
  // longer exists is left out
  const all = ['test/a.test.js', 'test/b.test.js', 'test/ui/u.test.js', 'test/usability/p.test.js', 'test/usability/q.test.js'];
  const before = { 'test/a.test.js': 1, 'test/b.test.js': 2, 'test/ui/u.test.js': 3, 'test/usability/p.test.js': 40, 'test/usability/q.test.js': 50, 'test/usability/gone.test.js': 9 };
  assert.deepEqual(merge([{ 'test/a.test.js': 1.5 }, { 'test/ui/u.test.js': 4 }], all, before),
    { 'test/a.test.js': 1.5, 'test/b.test.js': 2, 'test/ui/u.test.js': 4, 'test/usability/p.test.js': 40, 'test/usability/q.test.js': 50 });
  assert.deepEqual(merge([{ 'test/usability/p.test.js': 42 }, { 'test/usability/p.test.js': 45 }], all, before),
    { 'test/a.test.js': 1, 'test/b.test.js': 2, 'test/ui/u.test.js': 3, 'test/usability/p.test.js': 45, 'test/usability/q.test.js': 50 });
  const dir = tmp(t);
  for (const [k, v] of [['unit-times-1', { 'test/a.test.js': 1 }], ['ui-times-silinx-2', { 'test/b.test.js': 2 }]]) {
    fs.mkdirSync(path.join(dir, k));
    fs.writeFileSync(path.join(dir, k, 'test-times.json'), JSON.stringify(v));
  }
  fs.writeFileSync(path.join(dir, 'other.json'), '{}');
  // (#5836: a part cut off by its step's 40 minutes, its file empty or cut short: left out, said)
  for (const [k, v] of [['ui-times-ise-4', ''], ['ui-times-silinx-3', '{"test/ui/x.test.js": 1']]) {
    fs.mkdirSync(path.join(dir, k));
    fs.writeFileSync(path.join(dir, k, 'test-times.json'), v);
  }
  const skipped = [];
  assert.deepEqual(readParts(dir, skipped).sort((a, b) => Object.keys(a)[0].localeCompare(Object.keys(b)[0])), [{ 'test/a.test.js': 1 }, { 'test/b.test.js': 2 }]);
  assert.deepEqual(skipped.sort(), [path.join('ui-times-ise-4', 'test-times.json'), path.join('ui-times-silinx-3', 'test-times.json')]);
  // the command line without a run: its usage
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/update-test-timings.mjs')], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.equal(r.stderr, 'usage: node scripts/update-test-timings.mjs <run id> | --from <folder>\n');
});

// (#9513: a runner's speed was taken for its files' weight)
test('test timings: a part\'s times corrected for its runner\'s speed; a run slower as a whole, or one file slower, still shows', () => {
  const names = (dir, k) => Array.from({ length: 12 }, (_, i) => `${dir}/p${k}-${i}.test.js`);
  const ui = [0, 1, 2].map(k => names('test/ui', k)), unit = [0, 1].map(k => names('test', k));
  const before = Object.fromEntries([...ui, ...unit].flat().map((f, i) => [f, 10 + i]));
  const part = (files, factor, more = {}) => ({ ...Object.fromEntries(files.map(f => [f, before[f] * factor])), ...more });
  const near = (parts, want) => parts.forEach((p, i) => { for (const [f, t] of Object.entries(p)) assert.ok(Math.abs(t - want[i][f]) <= 0.051, `${f}: ${t}, not ${want[i][f]}`); });
  // three runners (0.8, 1 and 1.5 times): every file at its time of before; the raw times weighed the runners
  const a = sameSpeed([part(ui[0], 0.8), part(ui[1], 1), part(ui[2], 1.5)], before);
  near(a.parts, ui.map(l => part(l, 1)));
  assert.deepEqual(a.speeds.map(s => [s.kind, Number(s.factor.toFixed(3)), Number(s.run.toFixed(3))]), [['ui', 0.8, 1], ['ui', 1, 1], ['ui', 1.5, 1]]);
  // every UI file twice as long, on the same runners: twice in the totals; the unit tests' parts by their own run's factor
  const b = sameSpeed([part(ui[0], 1.6), part(ui[1], 2), part(ui[2], 3), part(unit[0], 0.9), part(unit[1], 1.1)], before);
  near(b.parts, [...ui.map(l => part(l, 2)), ...unit.map(l => part(l, 1))]);
  // one file three times as long, on a runner of 0.8: its new time; a new file and a short one corrected as the others
  const [slow] = ui[0], c = sameSpeed([part(ui[0], 0.8, { [slow]: before[slow] * 2.4, 'test/ui/new.test.js': 8, 'test/ui/short.test.js': 4 }), part(ui[1], 1), part(ui[2], 1)], { ...before, 'test/ui/short.test.js': 0.1 });
  near(c.parts, [part(ui[0], 1, { [slow]: before[slow] * 3, 'test/ui/new.test.js': 10, 'test/ui/short.test.js': 5 }), part(ui[1], 1), part(ui[2], 1)]);
  // nothing to compare with (few files, new ones, an empty part): as measured, and out of the run's factor
  const few = { 'test/ui/x.test.js': 30, [ui[0][0]]: 99, 'test/ui/y.test.js': 'x' };
  const d = sameSpeed([few, {}, part(ui[1], 0.5), part(ui[2], 0.5)], before);
  assert.deepEqual([d.parts[0], d.parts[1], d.speeds[0].factor, d.speeds[2].run], [few, {}, null, 0.5]);
  assert.deepEqual(sameSpeed([few]).parts, [few]);
});
