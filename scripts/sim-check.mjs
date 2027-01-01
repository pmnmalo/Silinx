#!/usr/bin/env node
// Silinx's simulator against Icarus Verilog, Verilator and GHDL (#11114), weekly (.github/workflows/simulators.yml): every design of
// sim-check-corpus.mjs in Silinx's event-driven simulator and in those that read its language, and the driven ones in its compiled engine too.
// Compared: what each prints, the reports (GHDL), and the signals' values at the end of each instant (Icarus, GHDL); in Verilator and in
// the compiled engine, of two states, where the value is known. Verilator runs the driven designs, and the benches that Icarus refuses.
//
//   node scripts/sim-check.mjs [--part k/n] [--only text] [--tools icarus,ghdl] [--out results.json]   the comparison of a part
//   node scripts/sim-check.mjs --verdict results.json…   the parts' results against test/sim-check/known.json: 1 when a difference is not in
//                                                         the list, or one of the list's is no more (or its design is gone)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { against, compareLines, compareWaves, knownProblems, readVcd, vhdlLine } from './sim-check-compare.mjs';
import { cppMain, driveCompiled, plan, verilogBench, vhdlBench } from './sim-check-drive.mjs';
import { TOOLS } from './sim-check-tools.mjs';

const HERE = fileURLToPath(import.meta.url), KNOWN = path.join(path.dirname(HERE), '..', 'test', 'sim-check', 'known.json');
const LIMIT = 300_000;

/** The design of the sources s and its top, elaborated; an Error of its first error. */
async function front(s, top, generics) {
  await (await import('../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js')).loadInterfaces();
  const { compile, elaborate } = await import('../core/compile.js'), { primitiveSources } = await import('../core/unisim.js');
  const bad = l => l.find(e => e.severity === 'error'), lib = compile([...primitiveSources(s), ...s]), e1 = bad(lib.errors);
  if (e1) throw new Error(`${e1.file}:${e1.line} ${e1.message}`);
  const design = elaborate(lib, top, generics ? { generics } : undefined), e2 = bad(design.diags);
  if (e2 || !design.top) throw new Error(e2 ? `${e2.file}:${e2.line} ${e2.message}` : `no ${top}`);
  return design;
}
/** A value with its unknown bits at 0, an array's too. */
const zeroed = v => (Array.isArray(v) ? v.map(zeroed) : v?.x ? { ...v, v: v.v & ~v.x, x: 0n } : v);
/** One run in Silinx, in a process of its own: { text, reports, vcd, end } or { refused }. */
async function silinxRun(job) {
  try {
    const design = await front(job.sources, job.top, job.generics);
    if (job.plan) {
      const { compileDesign } = await import('../core/compiled-sim.js');
      const { yosysNode } = await import('../packages/silinx-fpga/src/synth-open-node.js');
      return { text: driveCompiled(await compileDesign(design, { run: yosysNode, clock: job.plan.clock ?? null }), job.plan, job.cycles) };
    }
    const { Simulator, toVCD } = await import('../core/simulator.js'), log = [];
    const sim = new Simulator(design, { files: new Map(job.sources.map(s => [s.path, s.text])) });
    sim.onLog = e => log.push(e);
    if (!job.vcd) for (const s of design.signals) s.wave = null;
    if (job.zeros) for (const s of design.signals) s.val = zeroed(s.val);
    sim.run(0);
    const st = sim.run(job.until ?? Infinity), end = log.at(-1)?.text.startsWith('simulation finished') ? log.at(-1).time : st.now;
    return { text: log.filter(e => e.kind === 'print').map(e => e.text), vcd: job.vcd ? toVCD(design, sim) : null, end: st.finished ? end : null, cut: !!sim.waveTruncated,
      reports: log.filter(e => e.kind !== 'print' && !/^simulation (finished|stopped)/.test(e.text)).map(e => `${e.time} ${e.kind} ${e.text}`) };
  } catch (e) { return { refused: e.message }; }
}
function silinx(dir, job) {
  const from = path.join(dir, 'silinx-job.json'), to = path.join(dir, 'silinx-out.json');
  fs.writeFileSync(from, JSON.stringify(job));
  const r = spawnSync(process.execPath, ['--max-old-space-size=6000', HERE, '--one', from, to], { encoding: 'utf8', timeout: LIMIT, killSignal: 'SIGKILL' });
  return fs.existsSync(to) ? JSON.parse(fs.readFileSync(to, 'utf8')) : { refused: r.error?.code === 'ETIMEDOUT' ? 'its time limit' : `it stopped: ${r.stderr.split('\n').find(l => /Error/.test(l)) ?? r.signal}` };
}

/** The first difference between Silinx's run a and the tool's b of a bench, or null. */
function difference(a, b, { states = 4, top = '', lang = 'verilog', until = Infinity } = {}) {
  const known = states === 2;
  // (Silinx's own: a file's text shown in the console, its advice on a weak value, the limit of its waves)
  if (lang === 'vhdl') [a, b] = [a, b].map(x => ({ ...x, text: x.text.filter(l => !/^\[[\w./-]+\] /.test(l)).map(vhdlLine), reports: x.reports?.filter(l => !/^\d+ warning (the weak value|waveform recording limit)/.test(l)).map(vhdlLine) }));
  return compareLines('text', a.text, b.text, { known }) ?? (b.reports && compareLines('reports', a.reports, b.reports))
    // (the instant of $finish left out: what still runs in it is the tool's)
    ?? (a.vcd && b.vcd && !a.cut ? compareWaves(readVcd(a.vcd), readVcd(b.vcd), { stripA: lang === 'verilog' ? `${top}.` : '', stripB: b.strip, until: Math.min(until, a.end ?? Infinity), known }).first : null);
}

/** The design d in Silinx and in each of the tools, a folder for each run: its rows. */
export async function checkDesign(d, tools) {
  const rows = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-check-')), folder = n => { const f = path.join(dir, n); fs.mkdirSync(f); return f; };
  const row = (tool, a, b, o) => {
    if (b.refused) return rows.push({ id: d.id, tool, status: 'refused', why: b.refused });
    if (a.refused) return rows.push({ id: d.id, tool, status: 'silinx', why: a.refused });
    let first = difference(a, b, o);
    // (a register with no start is unknown in Silinx and 0 in a simulator of two states, and an unknown condition takes its else: the same
    // once all start at 0)
    if (first && p && o.states === 2) { zeros ??= silinx(folder('zeros'), { ...job, zeros: true }); first = zeros.refused ? first : difference(zeros, b, o); }
    return rows.push({ id: d.id, tool, status: first ? 'different' : 'same', ...(first && { first }), ...(b.stopped && { stopped: b.stopped.slice(0, 200) }) });
  };
  let p = null, job = null, zeros = null;
  try {
    const mine = tools.filter(t => TOOLS[t]?.lang === d.lang), cycles = d.cycles ?? 500;
    job = { sources: d.sources, std: d.std, ...d.bench, vcd: true };
    if (d.drive) {
      try { p = plan((await front(d.sources, d.drive.top, d.drive.generics)).top.ports.map(x => ({ name: x.name, dir: x.dir, ...x.sig.t })), d.drive); } catch (e) { return [{ id: d.id, tool: 'silinx', status: 'silinx', why: e.message }]; }
      const bench = d.lang === 'vhdl' ? { path: 'drive_tb.vhd', lang: 'vhdl', text: vhdlBench(p, cycles) } : { path: 'drive_tb.v', lang: 'verilog', text: verilogBench(p, cycles) };
      job = { sources: [...d.sources, bench], std: d.std, top: 'drive_tb', vcd: false };
    }
    const event = silinx(folder('silinx'), job), o = { top: job.top, lang: d.lang, until: job.until };
    let first = null;
    for (const t of mine.filter(t => t !== 'verilator')) { const r = TOOLS[t].run(folder(t), job); row(t, event, r, o); first ??= r; }
    if (p) {
      if (tools.includes('compiled')) row('compiled', event, silinx(folder('compiled'), { sources: d.sources, top: d.drive.top, generics: d.drive.generics, plan: p, cycles }), { states: 2 });
      if (mine.includes('verilator')) row('verilator', event, TOOLS.verilator.run(folder('verilator'), { sources: d.sources, top: d.drive.top, generics: d.drive.generics, main: cppMain(p, cycles) }), { states: 2 });
    } else if (mine.includes('verilator') && (!first || first.refused)) row('verilator', event, TOOLS.verilator.run(folder('verilator'), { ...job, vcd: false }), { states: 2, ...o });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return rows;
}

const count = rows => Object.entries(rows.reduce((c, r) => { const k = `${r.tool}: ${r.status}`; c[k] = (c[k] ?? 0) + 1; return c; }, {})).sort().map(([k, n]) => `${k} ${n}`).join(', ');
/** The verdict of the results on the list of known differences: { ok, lines }. */
export function verdict(results, known) {
  const problems = knownProblems(known), { fresh, outdated, missing } = against(results, known), L = [count(results)];
  for (const p of problems) L.push(`The list: ${p}`);
  for (const r of fresh) L.push(r.first ? `NEW DIFFERENCE ${r.id} ${r.tool}, ${r.first.what} at ${r.first.at}: Silinx ${JSON.stringify(r.first.silinx.slice(0, 160))}, ${r.tool} ${JSON.stringify(r.first.other.slice(0, 160))}` : `REFUSED BY SILINX ALONE ${r.id} (${r.tool}): ${r.why}`);
  for (const x of outdated) L.push(`NO LONGER DIFFERENT ${x.design}: take it out of ${x.entry} in test/sim-check/known.json`);
  for (const x of missing) L.push(`NOT RUN ${x.design} (${x.entry}): its design is no more, or has changed`);
  return { ok: L.length === 1, lines: L };
}

async function main(args) {
  const value = n => { const k = args.indexOf(n); return k < 0 ? null : args[k + 1]; };
  if (args[0] === '--one') return fs.writeFileSync(args[2], JSON.stringify(await silinxRun(JSON.parse(fs.readFileSync(args[1], 'utf8')))));
  if (args[0] === '--verdict') {
    const v = verdict(args.slice(1).flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8'))), JSON.parse(fs.readFileSync(KNOWN, 'utf8')));
    console.log(v.lines.join('\n'));
    process.exitCode = v.ok ? 0 : 1;
    return undefined;
  }
  const { corpusDesigns, exampleDesigns, testDesigns, testFiles } = await import('./sim-check-corpus.mjs');
  const [k, n] = (value('--part') ?? '1/1').split('/').map(Number), mine = l => l.filter((_, i) => i % n === k - 1), only = value('--only');
  const tools = (value('--tools') ?? 'icarus,verilator,ghdl,compiled').split(','), results = [], out = value('--out');
  for (const t of tools) if (TOOLS[t]) console.log(TOOLS[t].version());
  const files = mine(testFiles()).filter(f => !only || !only.startsWith('lang:') || f.includes(only.slice(5).split('#')[0]));
  const designs = [...mine([...exampleDesigns(), ...corpusDesigns()]), ...(only && !only.startsWith('lang:') ? [] : testDesigns(files))].filter(d => !only || d.id.includes(only));
  for (const d of designs) {
    if (d.lang === 'mixed') results.push({ id: d.id, tool: 'none', status: 'left out', why: 'of both languages' });
    else results.push(...await checkDesign(d, tools));
    if (out) fs.writeFileSync(out, JSON.stringify(results));
  }
  console.log(`${designs.length} designs. ${count(results)}`);
  for (const r of results) if (!out && r.first) console.log(`${r.id} ${r.tool} ${r.first.what} at ${r.first.at}\n  silinx ${r.first.silinx.slice(0, 200)}\n  ${r.tool} ${r.first.other.slice(0, 200)}`); else if (!out && r.why) console.log(`${r.id} ${r.tool} ${r.status}: ${r.why.slice(0, 200)}`);
  return undefined;
}
if (process.argv[1] === HERE) await main(process.argv.slice(2));
