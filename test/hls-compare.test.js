// Silinx HLS of two checkouts compared (#1862, scripts/hls-compare.mjs): this checkout against itself, no difference and
// every result a real one; against a checkout whose HLS differs in one thing, each kind of result in turn, that thing
// found. The other checkout is a folder whose core/ paths re-export this one's, as they will the package's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import './git-env.js';   // (git's own variables taken out, #10549)
import { sources, hlsOf, resultsOf, exportsOf, firstDifference, compareRecords, compareCheckouts, commitOf } from '../scripts/hls-compare.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'hls-compare.mjs');
const PATHS = fs.readdirSync(path.join(ROOT, 'core')).filter((f) => /^(c|cpp|hls)-.*\.js$/.test(f));

/** A checkout whose HLS paths re-export this one's; changed: { path: its text instead, null for no such path }. */
function checkout(t, changed = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-hls-other-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'core'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "type": "module" }\n');
  for (const f of PATHS) if (changed[f] !== null) fs.writeFileSync(path.join(dir, 'core', f), changed[f] ?? `export * from '${real(f)}';\n`);
  return dir;
}
const real = (f) => pathToFileURL(path.join(ROOT, 'core', f)).href;
/** An empty folder for the results a run keeps. */
function keep(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-hls-keep-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
/** The checkout committed: a git repository of its own. */
function commit(dir) {
  const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { stdio: 'ignore' });
  git('init'); git('add', '-A'); git('commit', '-m', 'x');
  return dir;
}
/** c-hdl.js with js run first when the top is `top`. */
const when = (top, js) => `import { cToHdl as made } from '${real('c-hdl.js')}';\nexport * from '${real('c-hdl.js')}';\nexport const cToHdl = (...a) => { if (/\\b${top}\\s*\\(/.test(a[0])) { ${js} } return made(...a); };\n`;
/** The path's module with one function's result changed: js, an expression of the result r and its arguments a. */
const altered = (f, name, js) => `import { ${name} as made } from '${real(f)}';\nexport * from '${real(f)}';\nexport const ${name} = (...a) => { const r = made(...a); return ${js}; };\n`;

test('#1862 the sources: the kernels, the examples\' and test designs\' C; a filter', async () => {
  const names = (await sources()).map((d) => d.name);
  for (const n of ['kernel:fir8', 'examples:isqrt-fpga/isqrt.c', 'examples:lock-fpga/typed.cpp', 'test-designs:gcd/gcd.c']) assert.ok(names.includes(n), n);
  assert.deepEqual((await sources({ filter: 'gcd' })).map((d) => d.name), ['test-designs:gcd/gcd.c']);
});

test('#1862 a source\'s results are all there, none an exception', async () => {
  const hls = await hlsOf(ROOT);
  const [gcd] = await sources({ filter: 'gcd' });
  const r = resultsOf(hls, gcd);
  assert.deepEqual(Object.keys(r), ['vhdl', 'verilog', 'verilog at 5 ns', 'C simulation', 'co-simulation']);
  assert.match(r.vhdl.hdl, /\bentity gcd is\b/i);
  for (const k of ['verilog', 'verilog at 5 ns']) assert.match(r[k].hdl, /\bmodule gcd\b/);
  for (const k of ['vhdl', 'verilog', 'verilog at 5 ns']) {
    assert.equal(r[k].ok, true, k);
    assert.deepEqual(r[k].diagnostics, [], `${k}: no warnings`);
    assert.match(r[k].report.lines[0], /^C Synthesis Report of 'gcd'/);
  }
  assert.equal(r['C simulation'].exitCode, 0);
  assert.equal(r['co-simulation'].pass, true);
  assert.ok(r['co-simulation'].latency.max > 0);
  // (every other source too: a comparison of two exceptions would say nothing)
  for (const d of await sources()) for (const [k, x] of Object.entries(resultsOf(hls, d))) assert.equal(x.exception, undefined, `${d.name}, ${k}`);
});

test('#1862 where two results first differ', () => {
  assert.equal(firstDifference({ a: [1, { b: 'x' }] }, { a: [1, { b: 'x' }] }), null);
  assert.deepEqual(firstDifference({ hdl: 'a\nb\nc' }, { hdl: 'a\nB\nc' }), { at: 'hdl line 2', base: 'b', now: 'B' });
  assert.deepEqual(firstDifference('a\n', 'a\nb\n'), { at: 'line 2', base: '', now: 'b' });
  assert.deepEqual(firstDifference({ diagnostics: [] }, { diagnostics: [{ line: 3 }] }), { at: 'diagnostics.0', base: undefined, now: { line: 3 } });
  assert.deepEqual(firstDifference({ ok: true }, { ok: false }), { at: 'ok', base: true, now: false });
  assert.deepEqual(firstDifference(null, { a: 1 }), { at: '', base: null, now: { a: 1 } });
});

test('#1862 a lost path, a lost name and a source of one checkout only are differences; a new path or name is not', () => {
  const rec = (exports, results = {}) => ({ exports, results });
  assert.deepEqual(compareRecords(rec({ 'c-a.js': ['f', 'g'] }), rec({ 'c-a.js': ['f', 'g', 'h'], 'c-b.js': ['k'] })), []);
  assert.deepEqual(compareRecords(rec({ 'c-a.js': ['f', 'g'], 'c-b.js': ['k'] }), rec({ 'c-a.js': ['f'] })), [
    { name: 'c-a.js', what: 'exports', at: '', base: 'g', now: 'missing' }, { name: 'c-b.js', what: 'exports', at: '', base: 'there', now: 'missing' }]);
  assert.deepEqual(compareRecords(rec({}, { x: {} }), rec({}, {})), [{ name: 'x', what: 'results', at: '', base: 'there', now: 'missing' }]);
});

test('#1862 two checkouts with the same HLS: no difference, every path of core/ read', async (t) => {
  const r = await compareCheckouts(ROOT, checkout(t), { filter: 'gcd', dir: keep(t) });
  assert.deepEqual({ ...r, times: r.times.map((x) => [x.name, x.base > 0, x.now > 0]) }, { designs: 1, paths: PATHS.length, differences: [], times: [['test-designs:gcd/gcd.c', true, true]], notCompared: [], kept: 0 });
});

test('#1862 one thing changed in the other checkout\'s HLS is found, whatever it is', async (t) => {
  const [gcd] = await sources({ filter: 'gcd' });
  const base = { exports: {}, results: { gcd: resultsOf(await hlsOf(ROOT), gcd) } };
  const found = async (changed) => {
    const dir = checkout(t, changed);
    return compareRecords(base, { exports: {}, results: { gcd: resultsOf(await hlsOf(dir), gcd) } }).map((d) => `${d.what}: ${d.at}`);
  };
  const warning = "{ severity: 'warning', line: 1, message: 'planted' }";
  assert.deepEqual(await found({ 'c-hdl.js': altered('c-hdl.js', 'cToHdl', "a[1].lang === 'vhdl' ? { ...r, hdl: r.hdl.replace('\\n', ' \\n') } : r") }), ['vhdl: hdl line 1']);
  assert.deepEqual(await found({ 'c-hdl.js': altered('c-hdl.js', 'cToHdl', `a[1].clock ? { ...r, diagnostics: [${warning}] } : r`) }), ['verilog at 5 ns: diagnostics.0']);
  assert.deepEqual(await found({ 'c-interp.js': altered('c-interp.js', 'simulateC', "({ ...r, output: r.output + 'x' })") }), ['C simulation: output' + (base.results.gcd['C simulation'].output.includes('\n') ? ` line ${base.results.gcd['C simulation'].output.split('\n').length}` : '')]);
  assert.deepEqual(await found({ 'c-cosim.js': altered('c-cosim.js', 'cosimulate', '({ ...r, latency: { ...r.latency, max: r.latency.max + 1 } })') }), ['co-simulation: latency.max']);
  assert.deepEqual(await found({ 'c-report.js': altered('c-report.js', 'cReportLines', "({ ...r, lines: [...r.lines, 'planted'] })") }), ['vhdl', 'verilog', 'verilog at 5 ns'].map((k) => `${k}: report.lines.${base.results.gcd[k].report.lines.length}`));
  assert.deepEqual(await found({ 'c-hdl.js': altered('c-hdl.js', 'cToHdl', "(() => { throw new Error('planted'); })()") }).then((x) => x.length), 3);
});

test('#1862 the exports of a checkout\'s paths: a path left out, a name no longer exported', async (t) => {
  const base = await exportsOf(ROOT);
  assert.deepEqual(Object.keys(base), [...PATHS].sort());
  assert.ok(base['c-hdl.js'].includes('cToHdl'));
  const dir = checkout(t, { 'c-lex.js': null, 'c-parse.js': `export { parse } from '${real('c-parse.js')}';\n` });
  assert.deepEqual(compareRecords({ exports: base, results: {} }, { exports: await exportsOf(dir), results: {} }).map((d) => [d.name, d.base]), [['c-lex.js', 'there'], ['c-parse.js', base['c-parse.js'].filter((n) => n !== 'parse').join(', ')]]);
});

test('#1862 a source over the limit, or whose process ends, is not compared, never equal; the others are', async (t) => {
  for (const [js, why] of [['for (;;);', /^over the limit of 4 s, in /], ['process.exit(7);', /^its process ended \(exit code 7\), in /]]) {
    const other = checkout(t, { 'c-hdl.js': when('gcd', js) }), lines = [];
    const r = await compareCheckouts(ROOT, other, { filter: 'test-designs:', limit: 4, dir: keep(t), said: (x) => lines.push(x) });
    assert.deepEqual(r.notCompared.map((x) => x.name), ['test-designs:gcd/gcd.c']);
    assert.match(r.notCompared[0].why, why);
    assert.ok(r.notCompared[0].why.endsWith(other));
    assert.equal(r.designs, (await sources({ filter: 'test-designs:' })).length - 1, 'the sources after it too');
    assert.deepEqual(r.differences, []);
    assert.deepEqual(lines.filter((x) => x.name === 'test-designs:gcd/gcd.c').map((x) => Object.keys(x)), [['name', 'why']]);
  }
});

test('#1862 a checkout\'s commit: its path written another way too; none for a folder of it, or with something uncommitted', (t) => {
  const dir = commit(checkout(t)), head = commitOf(dir);
  assert.match(head, /^[0-9a-f]{40}$/);
  // (where the file system takes a name in any case, as Windows takes its short names: the path git gives is not this one)
  const other = path.join(path.dirname(dir), path.basename(dir).toUpperCase());
  if (fs.existsSync(other)) assert.equal(commitOf(other), head);
  assert.equal(commitOf(path.join(dir, 'core')), null);
  assert.equal(commitOf(path.join(dir, '.git')), null);
  fs.writeFileSync(path.join(dir, 'new.txt'), 'x');
  assert.equal(commitOf(dir), null);
});

test('#1862 a stopped run goes on from its kept results: of the same commits, sources and options only', async (t) => {
  const [a, b] = [commit(checkout(t)), commit(checkout(t))], dir = keep(t), stop = new AbortController();
  assert.match(commitOf(a), /^[0-9a-f]{40}$/);
  const all = (await sources({ filter: 'test-designs:' })).map((d) => d.name);
  const first = await compareCheckouts(a, b, { filter: 'test-designs:', dir, signal: stop.signal, said: () => stop.abort() });
  assert.deepEqual([first.designs, first.notCompared], [1, all.slice(1).map((name) => ({ name, why: 'the run was stopped' }))]);
  // (its exports' two results and its first source's two)
  const r = await compareCheckouts(a, b, { filter: 'test-designs:', dir, go: true });
  assert.deepEqual([r.designs, r.kept, r.notCompared, r.differences, r.times.map((x) => x.name)], [all.length, 4, [], [], all]);
  const refused = (x, y, o, why) => assert.rejects(compareCheckouts(x, y, { filter: 'test-designs:', dir, go: true, ...o }), why);
  await refused(a, b, { filter: 'gcd' }, /not of these commits, sources and options/);
  await refused(a, b, { dir: keep(t) }, /not of these commits, sources and options/);
  fs.appendFileSync(path.join(b, 'core', 'c-hdl.js'), '// changed\n');
  assert.equal(commitOf(b), null, 'something uncommitted');
  await refused(a, b, {}, /nothing uncommitted/);
  commit(b);
  await refused(a, b, {}, /not of these commits, sources and options/);
  assert.equal(commitOf(checkout(t)), null, 'no repository of its own');
  // (a folder of something else is left as it is)
  await assert.rejects(compareCheckouts(a, b, { filter: 'gcd', dir: a }), /is not empty, and not a folder of kept results/);
  assert.ok(fs.existsSync(path.join(a, 'core', 'c-hdl.js')));
});

test('#1862 the command: 0 and "no difference", 1 and each difference, 3 and what is not compared, 2 on a wrong use', async (t) => {
  const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args, '--keep', keep(t)], { encoding: 'utf8' });
  const same = run(ROOT, '--filter', 'gcd');
  assert.deepEqual([same.status, same.stderr], [0, '']);
  assert.match(same.stdout, /^equal: test-designs:gcd\/gcd\.c \(\d+\.\d s, \d+\.\d s\)$/m);
  assert.ok(same.stdout.endsWith(`\n1 sources and ${PATHS.length} paths of core/ compared: no difference\n`));
  const other = run(ROOT, checkout(t, { 'c-hdl.js': altered('c-hdl.js', 'cToHdl', "({ ...r, top: 'planted' })") }), '--filter', 'gcd');
  assert.equal(other.status, 1);
  assert.match(other.stdout, /^DIFFERENT: test-designs:gcd\/gcd\.c, vhdl, top\n {2}base: gcd\n {2}now: {2}planted$/m);
  assert.match(other.stdout, /: 3 differences\n$/);
  // (stopped while a source runs: the one compared before it, those not)
  const hangs = checkout(t, { 'c-hdl.js': when('gcd', 'for (;;);') });
  const p = spawn(process.execPath, [SCRIPT, hangs, hangs, '--filter', 'test-designs:', '--keep', keep(t)], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '', sent = false;
  // (one signal: another, while the process closes, would end it by the signal, its handlers gone)
  p.stdout.on('data', (d) => { out += d; if (!sent && /^equal: test-designs:fir/m.test(out)) sent = p.kill('SIGTERM'); });
  assert.equal(await new Promise((resolve) => p.on('close', resolve)), process.platform === 'win32' ? null : 3);
  if (process.platform !== 'win32') assert.match(out, /^\d sources NOT compared, the run was stopped: test-designs:gcd\/gcd\.c, .*\n1 sources and \d+ paths of core\/ compared: no difference\n$/m);
  assert.equal(run().status, 2);
  assert.equal(run(ROOT, '--limit', '0').status, 2);
  assert.equal(run(ROOT, '--no-such').status, 2);
  const none = run(ROOT, '--filter', 'no such source');
  assert.deepEqual([none.status, none.stderr], [2, "no source has 'no such source' in its name\n"]);
});
