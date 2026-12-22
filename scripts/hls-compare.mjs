#!/usr/bin/env node
// Silinx HLS of two checkouts compared, result by result (#1862): the proof that a change meant to change nothing (the
// HLS's modules moved into a package) changes nothing. The HLS corpus's expectations (test/hls-corpus/expected.json) keep
// each design's stages and latency, not its HDL: a move could change the HDL or a warning and still pass there. Here each
// checkout's own HLS, through its core/ paths, runs the same C and C++ sources, this checkout's, and every result is
// compared: the VHDL and the Verilog byte for byte, the ports, the errors and warnings with their lines, the C
// simulation's output and exit code, the co-simulation, the latency, the report's text. The names each old path
// (core/c-*.js, core/cpp-*.js, core/hls-*.js) exports are compared too: none may be lost. It reads and writes nothing in either checkout.
//
//   node scripts/hls-compare.mjs <base> [<checkout>] [--corpus] [--filter text] [--jobs n]
//     base, checkout: two folders of the repository (git worktrees); checkout is this one when left out
//     (without --corpus: the kernels of test/hls-ilp, the examples' and the test designs' C, seconds)
//     --corpus: AMD's examples of test/hls-corpus too, fetched before by npm run test:hls (one missing is an error)
//     --jobs: the processes at once, for each checkout in turn (2)
//   It exits with 1 on a difference, each one printed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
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

/** A checkout's record, its sources shared by `jobs` processes, each one's part in a file of the folder tmp. */
async function record(root, { all, filter, jobs, tmp }) {
  const parts = await Promise.all(Array.from({ length: jobs }, (_, i) => new Promise((resolve, reject) => {
    const file = path.join(tmp, `${i}.json`);
    const p = spawn(process.execPath, [SELF, '--record', root, '--part', `${i + 1}/${jobs}`, '--out', file, '--filter', filter, ...(all ? ['--corpus'] : [])], { stdio: ['ignore', 'inherit', 'inherit'] });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(JSON.parse(fs.readFileSync(file, 'utf8'))) : reject(new Error(`the HLS of ${root} did not run (exit code ${code})`))));
  })));
  return { exports: parts[0].exports, results: Object.assign({}, ...parts.map((p) => p.results)) };
}

/** The two checkouts compared: { designs, paths, differences }. */
export async function compareCheckouts(base, now, { all = false, filter = '', jobs = 2 } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-hls-compare-'));
  try {
    const a = await record(base, { all, filter, jobs, tmp }), b = await record(now, { all, filter, jobs, tmp });
    return { designs: Object.keys(b.results).length, paths: Object.keys(a.exports).length, differences: compareRecords(a, b) };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

async function main(args) {
  const value = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  const all = args.includes('--corpus'), filter = value('--filter', '');
  if (args.includes('--record')) {
    const root = value('--record'), [i, n] = value('--part', '1/1').split('/').map(Number);
    const hls = await hlsOf(root);
    const mine = (await sources({ all, filter })).filter((_, k) => k % n === i - 1);
    const results = Object.fromEntries(mine.map((d) => [d.name, resultsOf(hls, d)]));
    fs.writeFileSync(value('--out'), JSON.stringify({ exports: i === 1 ? await exportsOf(root) : null, results }));
    return 0;
  }
  const named = args.filter((x, k) => !x.startsWith('--') && !['--filter', '--jobs'].includes(args[k - 1]));
  if (!named.length || named.length > 2) { console.error('node scripts/hls-compare.mjs <base> [<checkout>] [--corpus] [--filter text] [--jobs n]'); return 2; }
  const [base, now = ROOT] = named.map((d) => path.resolve(d));
  const r = await compareCheckouts(base, now, { all, filter, jobs: Math.max(1, Number(value('--jobs', 2)) || 1) });
  if (!r.designs) { console.error(`no source has '${filter}' in its name`); return 2; }
  const short = (x) => { const t = typeof x === 'string' ? x : JSON.stringify(x) ?? 'nothing'; return t.length > 200 ? `${t.slice(0, 200)}…` : t; };
  for (const d of r.differences) console.log(`DIFFERENT: ${d.name}, ${d.what}${d.at ? `, ${d.at}` : ''}\n  base: ${short(d.base)}\n  now:  ${short(d.now)}`);
  console.log(`${r.designs} sources and ${r.paths} paths of core/ compared: ${r.differences.length ? `${r.differences.length} differences` : 'no difference'}`);
  return r.differences.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) process.exitCode = await main(process.argv.slice(2));
