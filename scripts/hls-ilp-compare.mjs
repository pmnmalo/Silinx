#!/usr/bin/env node
// Silinx HLS (#6625): the HLS's schedules measured against the exact ones (core/c-ilp-chain.js, core/c-ilp-modulo.js,
// solved by HiGHS): each state of a machine, its latency, registers' bits and multiplications a cycle; each pipeline, its
// II and depth. On the classic kernels (test/hls-ilp/*.c), the examples' and test designs' C, and the HLS corpus (AMD's
// Vitis HLS examples, fetched once into the main checkout's .cache, scripts/fetch-design-corpus.mjs), at each clock and
// limit of multiplier blocks asked. Writes the results' JSON and a Markdown summary.
//
//   node scripts/hls-ilp-compare.mjs [--clock 10,5] [--mults none,1,2] [--only kernels|designs|corpus] [--filter text]
//     [--time 30] [--solver highs|bb] [--out .cache/hls-ilp]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cToHdl } from '../core/c-hdl.js';
import { chainInstance, chainCost, chainCheck, exactChain } from '../core/c-ilp-chain.js';
import { moduloInstance, exactModulo } from '../core/c-ilp-modulo.js';
import { highsSolver } from '../core/c-ilp-lp.js';
import { bbSolver } from '../core/c-ilp-bb.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The schedules of a source's machines as cToHdl makes them: [{ kind: 'chain' | 'modulo', instance, held }] of the
 *  last machine made of each top (core/c-hdl.js may make one again), and the result's errors. */
export function observed(source, opts) {
  // (each record made into its problem when told: the graph changes after)
  const machines = [];
  const r = cToHdl(source, { lang: 'vhdl', ...opts, observe: (x) => {
    if (x.kind === 'machine') { machines.push({ top: x.top, out: [], held: new Map() }); return; }
    const m = machines.at(-1);
    if (x.kind === 'chain') m.out.push({ kind: 'chain', top: m.top, state: x.state, held: false, instance: chainInstance(x) });
    if (x.kind === 'modulo') m.out.push({ kind: 'modulo', top: m.top, instance: moduloInstance(x) });
    // (the multiplications' operands held, #2273: those states' plans that schedule's, on the same operations)
    if (x.kind === 'held') {
      for (const s of m.out) {
        const p = s.kind === 'chain' && x.plans.get(s.state);
        if (p) Object.assign(s, { held: true, instance: { ...s.instance, held: true, stage: new Map(s.instance.nodes.map((n) => [n.id, p.stage.get(n.id) ?? 0])) } });
      }
    }
  } });
  const last = new Map();
  for (const m of machines) last.set(m.top, m);
  const schedules = [...last.values()].flatMap((m) => m.out);
  return { schedules, errors: r.diagnostics.filter((d) => d.severity === 'error').length };
}

/** Each schedule against its optimum: a state of one cycle is optimal as it is (nothing to gain), not solved. */
export async function measure(schedules, solver) {
  const rows = [];
  for (const s of schedules) {
    if (s.kind === 'chain') {
      const heur = chainCost(s.instance, s.instance.stage), why = chainCheck(s.instance, s.instance.stage);
      const ops = s.instance.nodes.filter((n) => n.args.length).length;
      const opt = heur.latency === 1 && !why ? { ...heur, status: 'optimal', trivial: true } : await exactChain(s.instance, solver);
      rows.push({ kind: 'chain', top: s.top, state: s.state, ops, held: s.held, heur, opt, why });
    } else {
      const h = s.instance.heuristic;
      const opt = await exactModulo(s.instance, solver);
      rows.push({ kind: 'modulo', top: s.top, ops: s.instance.nodes.filter((n) => n.kind === 'op').length, accesses: s.instance.accesses.length, heur: { ii: h.ii, depth: h.depth }, minII: s.instance.minII, opt });
    }
  }
  return rows;
}

// (the sources: the kernels, the examples' and test designs' C, the corpus's designs)
export function kernels() {
  const dir = path.join(ROOT, 'test', 'hls-ilp');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.c')).sort().map((f) => ({ name: `kernel:${f.replace(/\.c$/, '')}`, source: fs.readFileSync(path.join(dir, f), 'utf8'), opts: { file: f, top: f.replace(/\.c$/, '') } }));
}
export function designs() {
  const out = [];
  for (const base of ['examples', 'test-designs']) {
    for (const d of fs.readdirSync(path.join(ROOT, base)).sort()) {
      const src = path.join(ROOT, base, d, 'src');
      if (!fs.existsSync(src)) continue;
      for (const f of fs.readdirSync(src).filter((x) => /\.(c|cpp)$/.test(x)).sort()) {
        out.push({ name: `${base}:${d}/${f}`, source: fs.readFileSync(path.join(src, f), 'utf8'), opts: { file: f, headers: null } });
      }
    }
  }
  return out;
}
export async function corpus() {
  const { optionsOf } = await import('../test/hls-corpus/lib.mjs');
  const { sourceDir } = await import('./fetch-design-corpus.mjs');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'hls-corpus', 'manifest.json'), 'utf8'));
  const out = [];
  for (const d of manifest.designs) {
    const dir = sourceDir(manifest.sources[d.source]);
    const files = [...d.files, ...d.tb, ...d.headers, ...(d.blackbox ? [...d.blackbox.descriptions, ...d.blackbox.files] : [])];
    if (!files.every((f) => fs.existsSync(path.join(dir, f)))) continue;
    const texts = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
    const { unit, opts } = optionsOf(d, texts);
    out.push({ name: `corpus:${d.name}`, source: unit, opts });
  }
  return out;
}

const sumOf = (rows, f) => rows.reduce((a, r) => a + (f(r) ?? 0), 0);
/** The Markdown summary of the results: per configuration, the states and pipelines measured and their gaps. */
export function summary(results) {
  const lines = ['| clock | mults | states (non-trivial) | latency heur / opt | bits heur / opt | mults heur / opt | pipelines | II heur / opt | depth heur / opt (same II) | not optimal | model mismatches |', '|---|---|---|---|---|---|---|---|---|---|---|'];
  const gaps = [];
  for (const c of results) {
    const rows = c.designs.flatMap((d) => d.rows.map((r) => ({ ...r, design: d.name })));
    const ch = rows.filter((r) => r.kind === 'chain' && !r.opt.trivial && r.opt.status === 'optimal');
    const mo = rows.filter((r) => r.kind === 'modulo' && r.opt.status === 'optimal');
    const sameII = mo.filter((r) => r.opt.ii === r.heur.ii);
    const bad = rows.filter((r) => r.opt.status !== 'optimal' && r.opt.status !== 'mismatch').length;
    const mism = rows.filter((r) => r.opt.status === 'mismatch' || r.why || (r.kind === 'modulo' && r.opt.fits === false)).length;
    lines.push(`| ${c.clock} ns | ${c.mults ?? 'none'} | ${rows.filter((r) => r.kind === 'chain').length} (${ch.length}) | ${sumOf(ch, (r) => r.heur.latency)} / ${sumOf(ch, (r) => r.opt.latency)} | ${sumOf(ch, (r) => r.heur.bits)} / ${sumOf(ch, (r) => r.opt.bits)} | ${sumOf(ch, (r) => r.heur.mults)} / ${sumOf(ch, (r) => r.opt.mults)} | ${mo.length} | ${sumOf(mo, (r) => r.heur.ii)} / ${sumOf(mo, (r) => r.opt.ii)} | ${sumOf(sameII, (r) => r.heur.depth)} / ${sumOf(sameII, (r) => r.opt.depth)} | ${bad} | ${mism} |`);
    for (const r of ch) if (r.heur.latency > r.opt.latency || r.heur.bits > r.opt.bits || r.heur.mults > r.opt.mults) gaps.push(`- ${c.clock} ns, mults ${c.mults ?? 'none'}: ${r.design} (${r.top}, state ${r.state}, ${r.ops} operations${r.held ? ', operands held' : ''}): latency ${r.heur.latency} / ${r.opt.latency}, bits ${r.heur.bits} / ${r.opt.bits}, mults ${r.heur.mults} / ${r.opt.mults}`);
    for (const r of mo) if (r.heur.ii > r.opt.ii || (r.heur.ii === r.opt.ii && r.heur.depth > r.opt.depth)) gaps.push(`- ${c.clock} ns, mults ${c.mults ?? 'none'}: ${r.design} (${r.top}, pipeline, ${r.ops} operations, ${r.accesses} accesses): II ${r.heur.ii} / ${r.opt.ii}, depth ${r.heur.depth} / ${r.opt.depth}`);
  }
  return [...lines, '', 'Gaps (heuristic / optimum):', '', ...(gaps.length ? gaps : ['- none'])].join('\n') + '\n';
}

async function main() {
  const a = process.argv.slice(2), arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  const clocks = arg('--clock', '10,5').split(',').map(Number);
  const multsList = arg('--mults', 'none,1,2').split(',').map((x) => (x === 'none' ? null : Number(x)));
  const only = arg('--only', ''), filter = arg('--filter', ''), out = path.resolve(arg('--out', path.join(ROOT, '.cache', 'hls-ilp')));
  // (HiGHS when it is installed, else ours, core/c-ilp-bb.js: slower, its limit then reported)
  const which = arg('--solver', await import('highs').then(() => 'highs', () => 'bb'));
  const solver = which === 'highs' ? await highsSolver({ timeLimit: Number(arg('--time', '30')) }) : bbSolver({ maxNodes: Number(arg('--nodes', '2000000')) });
  process.stdout.write(`solver: ${which}\n`);
  const sources = [...(!only || only === 'kernels' ? kernels() : []), ...(!only || only === 'designs' ? designs() : []), ...(!only || only === 'corpus' ? await corpus() : [])]
    .filter((s) => !filter || s.name.includes(filter));
  const results = [];
  for (const clock of clocks) for (const mults of multsList) {
    const conf = { clock, mults, designs: [] };
    for (const s of sources) {
      let o;
      try { o = observed(s.source, { ...s.opts, clock, ...(mults != null ? { mults } : {}) }); } catch (e) { conf.designs.push({ name: s.name, error: e.message, rows: [] }); continue; }
      if (!o.schedules.length) continue;
      try { conf.designs.push({ name: s.name, errors: o.errors, rows: await measure(o.schedules, solver) }); } catch (e) { conf.designs.push({ name: s.name, error: e.message, rows: [] }); }
    }
    results.push(conf);
    process.stdout.write(`${clock} ns, mults ${mults ?? 'none'}: ${conf.designs.length} designs scheduled\n`);
  }
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 1));
  fs.writeFileSync(path.join(out, 'summary.md'), summary(results));
  process.stdout.write(`${path.relative(ROOT, out)}/summary.md\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
