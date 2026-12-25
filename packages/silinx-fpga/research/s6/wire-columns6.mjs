// The Spartan-6's wire model corrected on designs made for it (#10540): a term for each block RAM, DSP48A1 and clock
// column a connection passes over, by the class of the wire that does (fpga/s6/wire-columns.js), and the wire types' delays with it, those fitted before
// (fit-model6.mjs) having shared the columns' delay among them. Fitted on reportgen's delay of every connection.
//   node research/s6/wire-columns6.mjs <dir> …          (each with routed.xdl and routed.dly: the figures)
//   node research/s6/wire-columns6.mjs --write <dir> …  (and the wires of timing-model.js and timing-model-2.js)
//   node research/s6/wire-columns6.mjs --write-2 <dir> …  (the wires of timing-model-2.js alone, corrected as they are on designs
//                                                       at -2, the connections to and from the pads left out: #10782)
// The fit is a correction to the model as it is (least squares, drawn to it; no wire type nor term below 0), so what
// the designs have few of stays as it was. The -2 grade's wires are the -3's by one factor (least squares on its
// connections but those to a DSP48A1, whose inputs scale otherwise), corrected on its own designs the same way: by the
// factor alone its connections were 0.04 ns under ISE's. fit-model6.mjs run again makes the wires without the columns:
// run this after it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXdl } from '../../src/xdl.js';
import { s6Device } from '../../../../test/s6-lib.mjs';
import { wireDelay } from '../../src/fpga/s6/timing.js';
import { S6_SPEED_3 } from '../../src/fpga/s6/timing-model.js';
import { S6_SPEED_2 } from '../../src/fpga/s6/timing-model-2.js';
import { dlySamples } from './timing-fit6.mjs';
import { scaledWires } from './fit-model6.mjs';

export const COLUMNS = ['ram', 'dsp', 'clk'], WIRES = ['single', 'double', 'quad', 'other'];
const TERMS = COLUMNS.flatMap(k => WIRES.map(w => `${k} ${w}`));
const r4 = v => Math.round(v * 1e4) / 1e4;
const rounded = o => (typeof o === 'number' ? r4(o) : Object.fromEntries(Object.entries(o).map(([n, v]) => [n, rounded(v)])));

/** x that makes |A x - y|² + Σ ridge x² least, each x at or above its low: coordinate descent on the normal equations. */
export function boundedLeastSquares(rows, y, low, ridge, { turns = 5000, eps = 1e-7 } = {}) {
  const n = low.length, G = Array.from({ length: n }, (_, j) => { const g = new Float64Array(n); g[j] = ridge[j]; return g; }), b = new Float64Array(n), x = new Float64Array(n);
  // (a row: its entries that are not 0, [[column, value], …])
  rows.forEach((row, i) => { for (const [j, v] of row) { b[j] += v * y[i]; for (const [k, u] of row) G[j][k] += v * u; } });
  for (let t = 0; t < turns; t++) {
    let most = 0;
    for (let j = 0; j < n; j++) {
      let s = b[j] + G[j][j] * x[j];
      for (let k = 0; k < n; k++) s -= G[j][k] * x[k];
      const v = G[j][j] > 0 ? Math.max(low[j], s / G[j][j]) : 0;
      most = Math.max(most, Math.abs(v - x[j])); x[j] = v;
    }
    if (most < eps) break;
  }
  return x;
}

/** A wire model corrected on connections (dlySamples's): its types seen min times or more, and the columns' terms passed over minColumn times or more. */
export function correctedWires(wires, conns, { min = 20, minColumn = 100, ridge = 5 } = {}) {
  const seen = new Map();
  for (const c of conns) for (const t of new Set(c.wires)) seen.set(t, (seen.get(t) || 0) + 1);
  const over = new Map();
  for (const c of conns) for (const k of new Set(c.columns.map(o => o.join(' ')))) over.set(k, (over.get(k) || 0) + 1);
  const terms = TERMS.filter(k => over.get(k) >= minColumn);
  const types = [...seen].filter(([, n]) => n >= min).map(([t]) => t).sort(), at = new Map([...types, ...terms].map((k, i) => [k, i]));
  const rows = conns.map(c => {
    const row = new Map(), add = (k, v) => { if (v && at.has(k)) row.set(at.get(k), (row.get(at.get(k)) || 0) + v); };
    for (const t of c.wires) add(t, 1);
    for (const k of c.columns) add(k.join(' '), 1);
    return [...row];
  });
  const old = t => wires.types[t] ?? wires.other, col = k => { const [c, w] = k.split(' '); return wires.columns?.[c]?.[w] ?? 0; };
  const x = boundedLeastSquares(rows, conns.map(c => c.delay - wireDelay(wires, c)), [...types.map(t => -old(t)), ...terms.map(k => -col(k))], new Array(at.size).fill(ridge));
  const all = { ...wires.types, ...Object.fromEntries(types.map((t, i) => [t, r4(old(t) + x[i])])) };
  return { ...wires, types: Object.fromEntries(Object.keys(all).sort().map(t => [t, all[t]])), 
    columns: Object.fromEntries(COLUMNS.map(k => [k, Object.fromEntries(WIRES.map(w => [w, r4(col(`${k} ${w}`) + (x[at.get(`${k} ${w}`)] ?? 0))]))])) };
}

/** The factor of a model's wires to connections' delays (least squares through 0). */
export function gradeFactor(wires, conns) {
  let a = 0, b = 0;
  for (const c of conns) { const m = wireDelay(wires, c); a += m * c.delay; b += m * m; }
  return a / b;
}

/** Whether a connection comes from a pad or goes to one, its registers' too. */
export const toPad = c => c.wires.some(t => /IBUF|OBUF|ILOGIC|OLOGIC|IODELAY|IOB|^IOI|_IOI_|PINW/.test(t));
/** Whether a connection ends at a DSP48A1. */
export const toDsp = c => c.wires.some(t => /_DSP#A#_SITE$/.test(t));

/** Another grade's wires: the -3's by one factor, then corrected on the grade's own connections; { wires, k }. */
export function gradeWires(wires, conns) {
  const k = gradeFactor(wires, conns.filter(c => !toDsp(c)));
  return { k, wires: correctedWires(rounded(scaledWires(wires, k)), conns) };
}

/** A model's errors (model - ISE) on connections: { n, mean, rms, under (the share more than 0.1 ns below ISE), columns: { kind: [n, mean] } }. */
export function wireErrors(wires, conns) {
  const e = conns.map(c => wireDelay(wires, c) - c.delay), mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  const over = f => { const a = e.filter((_, i) => f(conns[i])); return [a.length, mean(a)]; };
  return { n: e.length, mean: mean(e), rms: Math.sqrt(mean(e.map(v => v * v))), under: mean(e.map(v => +(v < -0.1))),
    columns: { none: over(c => !c.columns.length), ...Object.fromEntries(COLUMNS.map(k => [k, over(c => c.columns.length && c.columns.every(o => o[0] === k))])) } };
}

/** Designs' connections: [{ name, part, grade, conns }]. */
export function loadConnections(dirs) {
  const devices = {};
  return dirs.map(d => {
    const xdl = parseXdl(fs.readFileSync(path.join(d, 'routed.xdl'), 'utf8')), part = xdl.part.replace(/^(xc6slx\d+)-?([a-z]+\d+)(-\d)?$/, '$1$2-3');
    const device = (devices[part] ??= s6Device(part).device);
    return { name: path.basename(d), part: xdl.part, grade: +(/-(\d)$/.exec(xdl.part)?.[1] ?? 3), conns: dlySamples(xdl, fs.readFileSync(path.join(d, 'routed.dly'), 'utf8'), device) };
  });
}

/** A model file's text with its wires replaced, the rest as it is. */
export function withWires(text, wires) {
  const at = text.indexOf('  "wires": {'), end = text.indexOf('\n  },', at) + '\n  }'.length;
  return `${text.slice(0, at)}  "wires": ${JSON.stringify(wires, null, 2).replace(/\n/g, '\n  ')}${text.slice(end)}`;
}

const show = r => `${r.n} connections, mean ${r.mean.toFixed(3)}, rms ${r.rms.toFixed(3)} ns, ${(100 * r.under).toFixed(1)}% more than 0.1 ns under; `
  + Object.entries(r.columns).map(([k, [n, m]]) => `${k} ${n}: ${m.toFixed(3)}`).join(', ');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), dirs = args.filter(a => !a.startsWith('--'));
  if (!dirs.length) { console.error('usage: node research/s6/wire-columns6.mjs [--write | --write-2 | --check] <dir> …'); process.exit(1); }
  const designs = loadConnections(dirs), of = g => designs.filter(d => d.grade === g).flatMap(d => d.conns);
  if (args.includes('--check')) for (const d of designs) console.log(`${d.name} (${d.part}): ${show(wireErrors((d.grade === 2 ? S6_SPEED_2 : S6_SPEED_3).wires, d.conns))}`);
  else if (args.includes('--write-2')) {
    const conns = of(2).filter(c => !toPad(c)), w = correctedWires(S6_SPEED_2.wires, conns), url = new URL('../../src/fpga/s6/timing-model-2.js', import.meta.url);
    console.log(`columns ${JSON.stringify(w.columns)}\n-2 before: ${show(wireErrors(S6_SPEED_2.wires, conns))}\n-2 after:  ${show(wireErrors(w, conns))}`);
    fs.writeFileSync(url, withWires(fs.readFileSync(url, 'utf8'), w));
  }
  else {
    const w3 = correctedWires(S6_SPEED_3.wires, of(3)), { k, wires: w2 } = of(2).length ? gradeWires(w3, of(2)) : { k: 1, wires: S6_SPEED_2.wires };
    console.log(`columns ${JSON.stringify(w3.columns)}, -2's ${JSON.stringify(w2.columns)}; -2's factor ${k.toFixed(4)}`);
    for (const [g, now, then] of [[3, S6_SPEED_3.wires, w3], [2, S6_SPEED_2.wires, w2]]) if (of(g).length) console.log(`-${g} before: ${show(wireErrors(now, of(g)))}\n-${g} after:  ${show(wireErrors(then, of(g)))}`);
    if (args.includes('--write')) for (const [f, w] of [['timing-model.js', w3], ['timing-model-2.js', w2]]) {
      const url = new URL(`../../src/fpga/s6/${f}`, import.meta.url);
      fs.writeFileSync(url, withWires(fs.readFileSync(url, 'utf8'), w));
    }
  }
}
