#!/usr/bin/env node
// Silinx HLS of two checkouts compared, result by result (#1862): the proof that a change meant to change nothing (the
// HLS's modules moved into a package) changes nothing. The HLS corpus's expectations (test/hls-corpus/expected.json) keep
// each design's stages and latency, not its HDL: a move could change the HDL or a warning and still pass there. Here each
// checkout's own HLS, through its core/ paths, runs the same C and C++ sources, this checkout's, and every result is
// compared: the VHDL and the Verilog byte for byte, the ports, the errors and warnings with their lines, the C
// simulation's output and exit code, the co-simulation, the latency, the report's text. The names each old path
// (core/c-*.js, core/cpp-*.js, core/hls-*.js) exports are compared too: none may be lost.
//
//   node scripts/hls-compare.mjs <base> [<checkout>] [--corpus] [--filter text] [--jobs n] [--limit s] [--keep folder] [--continue]
//     base, checkout: two folders of the repository (git worktrees); checkout is this one when left out
//     (without --corpus: the kernels of test/hls-ilp, the examples' and the test designs' C, seconds)
//     --corpus: AMD's examples of test/hls-corpus too, fetched before by npm run test:hls (one missing is an error)
//     --jobs: the sources compared at once (1), each in one process at a time
//     --limit: the seconds a source may take in each checkout (600); one that takes longer is not compared
//     --continue: goes on from the results an earlier run kept
//     --keep: the folder of the kept results (.cache/hls-compare of this checkout); what it holds of an earlier run goes
//   Each source is run in both checkouts, compared, and its line printed as it ends. Its results are kept as soon as they
//   are made, for --continue: only of the same two commits, the same sources and
//   the same --corpus and --filter, so of checkouts with nothing uncommitted. A stopped run (Ctrl+C, SIGTERM) says what it
//   did not compare.
//   Exit code: 0 every source compared, no difference; 1 a difference; 3 no difference, but a source not compared; 2 a
//   wrong use.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, fork } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { kernels, designs, corpus } from './hls-ilp-compare.mjs';
import { STEPS } from '../test/hls-corpus/lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.join(path.dirname(SELF), '..');
const HLS = /^(?:c|cpp|hls)-[\w-]+\.js$/;
const CLOCK = 5;   // (ns: a second clock, a design's states and pipelines chained and split otherwise than at the default)

/** The sources: [{ name, source, opts }], those whose name has `filter`; all: the corpus's too. */
export async function sources({ all = false, filter = '' } = {}) {
  const list = [...kernels(), ...designs()];
  if (all) {
    const { designs: wanted } = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'hls-corpus', 'manifest.json'), 'utf8'));
    const found = await corpus();
    if (found.length !== wanted.length) throw new Error(`${wanted.length - found.length} of the corpus's ${wanted.length} designs are not fetched: run npm run test:hls once`);
    list.push(...found.map((d) => ({ ...d, opts: { ...d.opts, files: d.opts.headers, ...(STEPS[d.name.slice('corpus:'.length)] ? { maxSteps: STEPS[d.name.slice('corpus:'.length)] } : {}) } })));
  }
  return list.filter((d) => d.name.includes(filter));
}

/** The HLS of the checkout at `root`, by its core/ paths. */
export async function hlsOf(root) {
  const load = (f) => import(pathToFileURL(path.join(root, 'core', f)).href);
  const [{ cToHdl }, { simulateC }, { cosimulate }, { cReportLines }] = await Promise.all(['c-hdl.js', 'c-interp.js', 'c-cosim.js', 'c-report.js'].map(load));
  return { cToHdl, simulateC, cosimulate, cReportLines };
}

// a value as JSON keeps it: a BigInt as text, a Map or a Set as its entries
const plain = (v) => JSON.parse(JSON.stringify(v ?? null, (k, x) => (typeof x === 'bigint' ? `${x}n` : x instanceof Map || x instanceof Set ? [...x] : x)));
// (an exception is a result as another: both checkouts throw it, or it is a difference)
const attempt = (f) => { try { return plain(f()); } catch (e) { return { exception: e.message }; } };

/** Every result of a source: { vhdl, verilog, 'verilog at 5 ns', 'C simulation', 'co-simulation' }. */
export function resultsOf(hls, { source, opts }) {
  const { files, maxSteps, ...synth } = opts;
  const made = (lang, clock) => attempt(() => {
    const g = hls.cToHdl(source, { ...synth, lang, ...(clock ? { clock } : {}) });
    const report = g.ok ? hls.cReportLines(g, { path: opts.file, lang, clock: clock ?? 20, clockFrom: 'the default' }) : null;
    return { ok: g.ok, top: g.top, hdl: g.hdl, ports: g.ports, diagnostics: g.diagnostics, latency: g.report?.latency, report };
  });
  const run = { ...synth, ...(files ? { files } : {}), ...(maxSteps ? { maxSteps } : {}) };
  return {
    vhdl: made('vhdl'), verilog: made('verilog'), [`verilog at ${CLOCK} ns`]: made('verilog', CLOCK),
    'C simulation': attempt(() => hls.simulateC(source, run)),
    'co-simulation': attempt(() => {
      const { ok, pass, calls, mismatches, latency, output, errors } = hls.cosimulate(source, { ...run, lang: 'vhdl', maxCycles: 100000 });
      return { ok, pass, calls, mismatches, latency, output, errors };
    }),
  };
}

/** The names each HLS path of core/ exports: { 'c-hdl.js': ['bin', …] }. */
export async function exportsOf(root) {
  const out = {};
  for (const f of fs.readdirSync(path.join(root, 'core')).filter((x) => HLS.test(x)).sort()) out[f] = Object.keys(await import(pathToFileURL(path.join(root, 'core', f)).href)).sort();
  return out;
}

/** Where two results first differ: { at, base, now } (at: the property's path, a text's line), or null when they are equal. */
export function firstDifference(base, now, at = '') {
  if (Object.is(base, now)) return null;
  if (typeof base === 'string' && typeof now === 'string') {
    const [a, b] = [base.split('\n'), now.split('\n')];
    const k = a.findIndex((l, i) => l !== b[i]);
    const i = k < 0 ? a.length : k;
    return a.length === 1 && b.length === 1 ? { at, base, now } : { at: `${at} line ${i + 1}`.trim(), base: a[i], now: b[i] };
  }
  if (!base || !now || typeof base !== 'object' || typeof now !== 'object' || Array.isArray(base) !== Array.isArray(now)) return { at, base, now };
  for (const k of new Set([...Object.keys(base), ...Object.keys(now)])) {
    const d = firstDifference(base[k], now[k], at ? `${at}.${k}` : k);
    if (d) return d;
  }
  return null;
}

/** The differences between two checkouts' records ({ exports, results }): [{ name, what, at, base, now }]. */
export function compareRecords(base, now) {
  const out = [];
  for (const group of ['exports', 'results']) {
    for (const name of new Set([...Object.keys(base[group]), ...Object.keys(now[group])])) {
      const [a, b] = [base[group][name], now[group][name]];
      // (a path or a name now is not in the base: a module split, nothing lost)
      if (group === 'exports' && !a) continue;
      if (!a || !b) { out.push({ name, what: group, at: '', base: a ? 'there' : 'missing', now: b ? 'there' : 'missing' }); continue; }
      if (group === 'exports') {
        const gone = a.filter((x) => !b.includes(x));
        if (gone.length) out.push({ name, what: 'exports', at: '', base: gone.join(', '), now: 'missing' });
        continue;
      }
      for (const what of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const d = firstDifference(a[what], b[what]);
        if (d) out.push({ name, what, ...d });
      }
    }
  }
  return out;
}

/** The commit of the checkout at `root`, or null: not a checkout of its own, or with something uncommitted. */
export function commitOf(root) {
  const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  // (its place in its checkout, none at the top: the paths themselves may be written two ways, a short name on Windows)
  try { return !git('rev-parse', '--show-prefix') && !git('status', '--porcelain') ? git('rev-parse', 'HEAD') : null; } catch { return null; }
}

/** The process that runs a checkout's HLS, one request at a time: ask(what, file, limit) -> null, its answer then in the
 *  file, or why there is none. One that is over the limit is ended; the next request starts another. */
class Runner {
  constructor(root, { all, filter }) { this.args = ['--serve', root, '--filter', filter, ...(all ? ['--corpus'] : [])]; }
  ask(what, file, limit) {
    this.child ??= fork(SELF, this.args, { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    const child = this.child;
    return new Promise((resolve) => {
      const done = (why, end) => { clearTimeout(timer); child.removeAllListeners(); if (end) this.end(); resolve(why); };
      const timer = setTimeout(() => done(`over the limit of ${limit} s`, true), limit * 1000);
      child.on('message', (m) => done(m.error ?? null));
      child.on('error', (e) => done(e.message, true));
      child.on('exit', (code, signal) => done(`its process ended (${signal ?? `exit code ${code}`})`, true));
      child.send({ what, file });
    });
  }
  // (SIGKILL: a source's run never returns to the event loop, which another signal's handler would wait for)
  end() { this.child?.on('error', () => {}); this.child?.kill('SIGKILL'); this.child = null; }
}

/** Runner's process: the exports or a source's results, with the seconds they took, written whole or not at all. */
async function serve(root, options) {
  const list = new Map((await sources(options)).map((d) => [d.name, d]));
  let hls;
  process.on('disconnect', () => process.exit());
  process.on('message', async ({ what, file }) => {
    try {
      const t0 = performance.now();
      const value = what === null ? await exportsOf(root) : resultsOf(hls ??= await hlsOf(root), list.get(what));
      fs.writeFileSync(`${file}.part`, JSON.stringify({ seconds: (performance.now() - t0) / 1000, value }));
      fs.renameSync(`${file}.part`, file);
      process.send({});
    } catch (e) { process.send({ error: e.message }); }
  });
}

/**
 * The two checkouts compared, source by source: { designs, paths, differences, times: [{ name, base, now }] (seconds, of
 * those compared), notCompared: [{ name, why }], kept (the results of an earlier run used) }. dir: where the results are
 * kept; go: from those there already; said(line's object): told each source as it ends; signal: an AbortSignal that stops it.
 */
export async function compareCheckouts(base, now, { all = false, filter = '', jobs = 1, limit = 600, dir = path.join(ROOT, '.cache', 'hls-compare'), go = false, said = () => {}, signal = null } = {}) {
  const list = await sources({ all, filter });
  const commits = [commitOf(base), commitOf(now)];
  // (what the results depend on: the commits, the sources and how this script runs them)
  const key = JSON.stringify({ commits, all, filter, node: process.version, sources: createHash('sha256').update(JSON.stringify(list)).update(fs.readFileSync(SELF)).digest('hex') });
  const keyFile = path.join(dir, 'key.json');
  if (go) {
    if (commits.includes(null)) throw new Error('--continue needs two checkouts with nothing uncommitted');
    if (!fs.existsSync(keyFile) || fs.readFileSync(keyFile, 'utf8') !== key) throw new Error('--continue: the results kept are not of these commits, sources and options');
  } else {
    // (a folder of something else is not emptied)
    if (fs.existsSync(dir) && fs.readdirSync(dir).length && !fs.existsSync(keyFile)) throw new Error(`${dir} is not empty, and not a folder of kept results`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(keyFile, key);
  }
  const r = { designs: 0, paths: 0, differences: [], times: [], notCompared: [], kept: 0 };
  const runners = [];
  const roots = { base, now };
  const slot = () => { const s = { base: new Runner(base, { all, filter }), now: new Runner(now, { all, filter }) }; runners.push(s.base, s.now); return s; };
  const stop = () => { for (const x of runners) x.end(); };
  signal?.addEventListener('abort', stop);
  // (a request's answer: the one kept, else the checkout's)
  const answer = async (s, side, what, n) => {
    const file = path.join(dir, `${n}.${side}.json`);
    const kept = fs.existsSync(file);
    const why = kept ? null : signal?.aborted ? 'stopped' : await s[side].ask(what, file, limit);
    if (why) return { why: signal?.aborted ? 'the run was stopped' : `${why}, in ${roots[side]}` };
    if (kept) r.kept++;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  };
  try {
    const first = slot();
    const [a, b] = [await answer(first, 'base', null, 'exports'), await answer(first, 'now', null, 'exports')];
    if (a.why || b.why) {
      if (!signal?.aborted) throw new Error(`the HLS did not load: ${a.why ?? b.why}`);
    } else {
      r.paths = Object.keys(a.value).length;
      r.differences.push(...compareRecords({ exports: a.value, results: {} }, { exports: b.value, results: {} }));
      for (const d of r.differences) said({ name: d.name, differences: [d] });
    }
    let next = 0;
    await Promise.all(Array.from({ length: jobs }, async (_, j) => {
      const s = j ? slot() : first;
      while (next < list.length) {
        const n = next++, { name } = list[n];
        const x = await answer(s, 'base', name, n), y = x.why ? x : await answer(s, 'now', name, n);
        if (y.why) { r.notCompared.push({ name, why: y.why }); if (!signal?.aborted) said({ name, why: y.why }); continue; }
        const differences = compareRecords({ exports: {}, results: { [name]: x.value } }, { exports: {}, results: { [name]: y.value } });
        r.designs++;
        r.differences.push(...differences);
        r.times.push({ name, base: x.seconds, now: y.seconds });
        said({ name, seconds: [x.seconds, y.seconds], differences });
      }
    }));
  } finally { signal?.removeEventListener('abort', stop); stop(); }
  return r;
}

const OPTIONS = { '--corpus': false, '--continue': false, '--filter': true, '--jobs': true, '--limit': true, '--keep': true };   // (true: with a value)

async function main(args) {
  const value = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  const all = args.includes('--corpus'), filter = value('--filter', '');
  if (args[0] === '--serve') return serve(args[1], { all, filter });
  const named = args.filter((x, k) => !x.startsWith('--') && !OPTIONS[args[k - 1]]);
  const [jobs, limit] = [Number(value('--jobs', 1)), Number(value('--limit', 600))];
  if (!named.length || named.length > 2 || args.some((x) => x.startsWith('--') && !(x in OPTIONS)) || !(Number.isInteger(jobs) && jobs > 0) || !(limit > 0 && limit <= 86400)) {
    console.error('node scripts/hls-compare.mjs <base> [<checkout>] [--corpus] [--filter text] [--jobs n] [--limit s] [--keep folder] [--continue]');
    return 2;
  }
  const [base, now = ROOT] = named.map((d) => path.resolve(d));
  if (!(await sources({ all, filter })).length) { console.error(`no source has '${filter}' in its name`); return 2; }
  const short = (x) => { const t = typeof x === 'string' ? x : JSON.stringify(x) ?? 'nothing'; return t.length > 200 ? `${t.slice(0, 200)}…` : t; };
  const s1 = (x) => `${x.toFixed(1)} s`;
  const said = ({ name, seconds, differences = [], why }) => {
    if (why) console.log(`NOT COMPARED: ${name}: ${why}`);
    for (const d of differences) console.log(`DIFFERENT: ${name}, ${d.what}${d.at ? `, ${d.at}` : ''}\n  base: ${short(d.base)}\n  now:  ${short(d.now)}`);
    if (seconds) console.log(`${differences.length ? 'different' : 'equal'}: ${name} (${seconds.map(s1).join(', ')})`);
  };
  const stopped = new AbortController();
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => stopped.abort());   // (on, not once: a second signal would end it with nothing said)
  console.log(`base ${base} at ${commitOf(base) ?? 'no commit of its own'}\nnow  ${now} at ${commitOf(now) ?? 'no commit of its own'}`);
  let r;
  try { r = await compareCheckouts(base, now, { all, filter, jobs, limit, ...(args.includes('--keep') ? { dir: path.resolve(value('--keep')) } : {}), go: args.includes('--continue'), said, signal: stopped.signal }); } catch (e) { console.error(e.message); return 2; }
  const slowest = r.times.sort((a, b) => b.base + b.now - a.base - a.now).slice(0, 5);
  if (slowest.length) console.log(`the slowest: ${slowest.map((x) => `${x.name} (${s1(x.base)}, ${s1(x.now)})`).join('; ')}`);
  if (r.kept) console.log(`${r.kept} results of an earlier run used`);
  if (r.notCompared.length) console.log(`${r.notCompared.length} sources NOT compared${stopped.signal.aborted ? ', the run was stopped' : ''}: ${r.notCompared.map((x) => x.name).join(', ')}`);
  console.log(`${r.designs} sources and ${r.paths} paths of core/ compared: ${r.differences.length ? `${r.differences.length} differences` : 'no difference'}`);
  return r.differences.length ? 1 : r.notCompared.length || stopped.signal.aborted ? 3 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) { const code = await main(process.argv.slice(2)); if (code !== undefined) process.exitCode = code; }
