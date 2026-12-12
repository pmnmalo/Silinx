// Research (#8027, #6580's phase 8): the HLS's designs' size and speed predicted before synthesis, with calibrated
// uncertainty, and measured against what the open flow makes of them. Each design's HDL (the HLS's, at a clock) is
// labelled by Yosys (synth_ecp5) and nextpnr-ecp5 on an ECP5-85F: its LUTs, its flip-flops, its multiplier blocks and its
// frequency (its ports behind a serial wrapper, a shift register whose flip-flops are taken out of the count; each design in a
// process of its own, stopped after --timeout seconds),
// deterministic and reproducible. Its features are what the HLS knows before synthesis: its operations by kind, weighted
// by their width (a multiplication by its operands' product), its registers' bits, its states, its latency. A ridge
// regression of each label's logarithm on the features' (log1p) is fitted and checked design by design, leaving each
// design's every clock out (no design both trained on and predicted); the residuals of the others give a split-conformal
// interval (Vovk et al.; the CV+ form of Barber et al. 2021) of nominal coverage 1 - alpha, whose coverage is then
// counted. Reported per label: the median and mean absolute percentage errors, Kendall's tau of the predicted order,
// the intervals' coverage and median width, and a baseline's (the label's median for every design). Only to measure.
//
//   node scripts/qor-predict.mjs [--clock 10,5] [--only kernels|designs|corpus] [--alpha 0.1] [--labels file] [--timeout 900]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cToHdl } from '../core/c-hdl.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEVICE = ['--85k', '--package', 'CABGA756', '--speed', '6', '--lpf-allow-unconstrained'];
const quiet = { stdout: null, stderr: null, fetchProgress: () => {} };
const text = (b) => (typeof b === 'string' ? b : new TextDecoder().decode(b));

// (an assignment's operation: its expression's first operator, in the order that tells them apart)
const KINDS = [['mul', /\*/], ['shift', /<<|>>/], ['cmp', /==|!=|<=|>=|<|>/], ['add', /\+|-/], ['mux', /\?/], ['logic', /&|\||\^|~/], ['bits', /\{|\[/]];
export const FEATURES = ['mul', 'shift', 'cmp', 'add', 'mux', 'logic', 'bits', 'regBits', 'states', 'latency', 'blocks'];

/** The features of an HLS module (its Verilog and report): each operation kind's width-weighted count, its registers. */
export function features(hdl, report) {
  const width = new Map();
  for (const m of hdl.matchAll(/^\s*(?:wire|reg)\s+(?:signed\s+)?(?:\[(\d+):0\]\s+)?(\w+)/gm)) width.set(m[2], m[1] ? +m[1] + 1 : 1);
  const f = Object.fromEntries(FEATURES.map((k) => [k, 0]));
  for (const m of hdl.matchAll(/^\s*assign (\w+) = (.*);$/gm)) {
    const k = KINDS.find(([, re]) => re.test(m[2]))?.[0];
    if (!k) continue;
    const w = width.get(m[1]) ?? 1;
    // (a product's width the operands' together: its cost their product, a quarter of its width squared)
    f[k] += k === 'mul' ? (w * w) / 4 : w;
  }
  f.regBits = report?.registerBits ?? 0;
  f.states = report?.states ?? 0;
  f.latency = report?.latency?.max ?? 0;
  f.blocks = report?.blocks ?? 0;
  return f;
}

/** A serial wrapper of the module (its ports as Verilog's: { name, dir, w }): the inputs shifted in from one pin, the
 *  outputs xor-reduced to another, so that no design needs more pins than three; its flip-flops (those synthesis keeps:
 *  its file's, by their source) are left out of the labels. */
export function wrapper(top, ports) {
  const ins = ports.filter((p) => p.dir === 'in' && p.name !== 'ap_clk'), outs = ports.filter((p) => p.dir === 'out');
  const n = Math.max(1, ins.reduce((a, p) => a + p.w, 0));
  let at = 0;
  const conn = [...(ports.some((p) => p.name === 'ap_clk') ? ['.ap_clk(clk)'] : []),
    ...ins.map((p) => { const s = `.${p.name}(sr[${at + p.w - 1}:${at}])`; at += p.w; return s; }),
    ...outs.map((p) => `.${p.name}(o_${p.name})`)];
  return { bits: n + 1, text: `module qor_wrap (input clk, input sin, output reg sout);
  reg [${n - 1}:0] sr;
${outs.map((p) => `  wire [${p.w - 1}:0] o_${p.name};`).join('\n')}
  always @(posedge clk) begin sr <= {sr, sin}; sout <= ^{${outs.map((p) => `o_${p.name}`).join(', ') || "1'b0"}}; end
  ${top} dut (${conn.join(', ')});
endmodule
` };
}

/** The open flow's labels of an HLS module: { luts, ffs, dsps, mhz (null when no clocked path) } or { why }. */
export async function label(verilog, top, ports) {
  const { runYosys } = await import('@yowasp/yosys');
  const { runNextpnrEcp5 } = await import('@yowasp/nextpnr-ecp5');
  const w = wrapper(top, ports);
  let y, f;
  try { y = await runYosys(['-q', '-p', 'read_verilog -sv d.v w.v; synth_ecp5 -top qor_wrap -json n.json'], { 'd.v': verilog, 'w.v': w.text }, quiet); }
  catch (e) { return { why: `Yosys: ${String(e.message).split('\n')[0]}` }; }
  const cells = Object.values(JSON.parse(text(y['n.json'])).modules.qor_wrap.cells);
  const count = (re) => cells.filter((c) => re.test(c.type)).length;
  try { f = await runNextpnrEcp5([...DEVICE, '--json', 'n.json', '--report', 'rep.json'], { 'n.json': y['n.json'] }, quiet); }
  catch (e) { return { why: `nextpnr: ${String(e.message).split('\n')[0]}` }; }
  const rep = JSON.parse(text(f['rep.json']));
  const mhz = Object.values(rep.fmax || {}).map((c) => c.achieved);
  return { luts: count(/^LUT4$/) + 2 * count(/^CCU2C$/), ffs: count(/^TRELLIS_FF$/) - cells.filter((c) => c.type === 'TRELLIS_FF' && /^w\.v:/.test(c.attributes?.src ?? '')).length, dsps: count(/^MULT18X18D$/), mhz: mhz.length ? Math.min(...mhz) : null };
}

// ---- the model: ridge regression on logarithms, solved by Gaussian elimination
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c || !M[c][c]) continue;
      const k = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((r, i) => (r[i] ? r[n] / r[i] : 0));
}

/** A ridge regression fitted on rows of x (standardised, an intercept added) and y: predict(x) -> y. */
export function ridge(X, y, lambda = 1) {
  const d = X[0].length, mu = Array(d).fill(0), sd = Array(d).fill(0);
  X.forEach((r) => r.forEach((v, j) => { mu[j] += v / X.length; }));
  X.forEach((r) => r.forEach((v, j) => { sd[j] += (v - mu[j]) ** 2 / X.length; }));
  const z = (r) => [1, ...r.map((v, j) => (sd[j] > 0 ? (v - mu[j]) / Math.sqrt(sd[j]) : 0))];
  const Z = X.map(z), A = Array.from({ length: d + 1 }, (_, i) => Array.from({ length: d + 1 }, (_, j) => Z.reduce((s, r) => s + r[i] * r[j], 0) + (i === j && i > 0 ? lambda : 0)));
  const w = solve(A, Array.from({ length: d + 1 }, (_, i) => Z.reduce((s, r, k) => s + r[i] * y[k], 0)));
  return (r) => z(r).reduce((s, v, j) => s + v * w[j], 0);
}

/** Kendall's tau-b of two lists. */
export function kendall(a, b) {
  let c = 0, d = 0, ta = 0, tb = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const x = Math.sign(a[i] - a[j]), y = Math.sign(b[i] - b[j]);
    if (x && y) (x === y ? c++ : d++); else if (x) ta++; else if (y) tb++;
  }
  return (c - d) / Math.sqrt((c + d + ta) * (c + d + tb)) || 0;
}

const quantile = (v, q) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(q * (s.length + 1)) - 1)] ?? Infinity; };
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN; };

/** Leave-one-design-out predictions of a label, with CV+ intervals: [{ design, y, pred, lo, hi }] (in the label's units). */
export function crossValidate(rows, key, { alpha = 0.1, lambda = 1 } = {}) {
  const use = rows.filter((r) => r[key] > 0);
  const designs = [...new Set(use.map((r) => r.design))];
  const x = (r) => FEATURES.map((k) => Math.log1p(r.f[k]));
  // (each design's model, fitted without it; the residuals of the others under their own left-out models)
  const fit = new Map(designs.map((d) => { const tr = use.filter((r) => r.design !== d); return [d, ridge(tr.map(x), tr.map((r) => Math.log(r[key])), lambda)]; }));
  const resid = use.map((r) => Math.abs(Math.log(r[key]) - fit.get(r.design)(x(r))));
  return use.map((r, i) => {
    const p = fit.get(r.design)(x(r));
    const q = quantile(resid.filter((_, k) => use[k].design !== r.design), 1 - alpha);
    return { design: r.design, clock: r.clock, y: r[key], pred: Math.exp(p), lo: Math.exp(p - q), hi: Math.exp(p + q) };
  });
}

/** The summary of a label's predictions: errors, order, coverage, and the median baseline's error. */
export function score(preds) {
  const ape = preds.map((p) => Math.abs(p.pred - p.y) / p.y);
  const base = median(preds.map((p) => p.y)), bape = preds.map((p) => Math.abs(base - p.y) / p.y);
  return {
    n: preds.length, mdape: median(ape), mape: ape.reduce((a, b) => a + b, 0) / ape.length, baseline: median(bape),
    tau: kendall(preds.map((p) => p.pred), preds.map((p) => p.y)),
    coverage: preds.filter((p) => p.lo <= p.y && p.y <= p.hi).length / preds.length, width: median(preds.map((p) => p.hi / p.lo)),
  };
}

async function main(argv) {
  const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
  const clocks = arg('--clock', '10,5').split(',').map(Number), only = arg('--only', ''), alpha = +arg('--alpha', 0.1);
  const file = arg('--labels', path.join(ROOT, '.cache', 'qor', 'labels.json'));
  let rows = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  const done = new Set(rows.map((r) => `${r.design}@${r.clock}`));
  const { kernels, designs, corpus } = await import('./hls-ilp-compare.mjs');
  const all = [];
  for (const [k, f] of Object.entries({ kernels, designs, corpus })) if (!only || only === k) all.push(...await f());
  if (argv.includes('--one')) {
    const d = all.find((x) => x.name === arg('--one')), gen = cToHdl(d.source, { ...d.opts, lang: 'verilog', clock: clocks[0] });
    const r = gen.ok ? { ...await label(gen.hdl, gen.top, gen.ports), f: features(gen.hdl, gen.report) } : { why: 'the HLS failed' };
    console.log(JSON.stringify(r));
    return;
  }
  for (const clock of clocks) for (const d of all) {
    if (done.has(`${d.name}@${clock}`)) continue;
    // (each design labelled in a process of its own, stopped after --timeout seconds: nextpnr can hang on one)
    const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--one', d.name, '--clock', String(clock)],
      { encoding: 'utf8', timeout: 1000 * +arg('--timeout', 900), maxBuffer: 1 << 26 });
    const last = run.stdout?.trim().split('\n').pop();
    const r = run.error ? { why: `stopped after ${arg('--timeout', 900)} s` } : last?.startsWith('{') ? JSON.parse(last) : { why: 'the labelling failed' };
    rows.push({ design: d.name, clock, ...r });
    console.log(`${clock} ns ${d.name}: ${r.why ?? `${r.luts} LUTs, ${r.ffs} FFs, ${r.dsps} DSPs, ${r.mhz?.toFixed(1) ?? '–'} MHz`}`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(rows, null, 1) + '\n');
  }
  rows = rows.filter((r) => !r.why);
  for (const key of ['luts', 'ffs', 'mhz']) {
    const s = score(crossValidate(rows, key, { alpha }));
    console.log(`${key}: n ${s.n}, median APE ${(100 * s.mdape).toFixed(1)} % (baseline ${(100 * s.baseline).toFixed(1)} %), MAPE ${(100 * s.mape).toFixed(1)} %, Kendall τ ${s.tau.toFixed(2)}, ${100 * (1 - alpha)} % interval: coverage ${(100 * s.coverage).toFixed(1)} %, median width ×${s.width.toFixed(2)}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
