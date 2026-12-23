#!/usr/bin/env node
// Critical-path windows against nextpnr's seeds in the same time (#9521, the research line #6580), on the iCE40 HX1K. Three
// ways to spend a budget on a design's placement, each candidate routed and timed by nextpnr-ice40 itself, the fastest kept:
//   seeds    one nextpnr seed after another;
//   swaps    ten seeds, then a local search from the best: a logic cell of nextpnr's critical path swapped with another cell, or
//            moved to a free place, near its neighbours on the path, the most promising by the delay model of
//            scripts/exact-place.py, and routed; kept when it is as fast or faster. JavaScript alone, no solver;
//   (what these two leave of the time goes to more seeds)
//   windows  ten seeds, then scripts/exact-place.py's exact windows on the critical path (OR-Tools, one thread) from the best.
//
//   node scripts/critical-swaps.mjs --examples uart-fpga,… [--ways seeds,swaps,windows] [--seconds 60] [--first 1] [--json file]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { exampleVerilog, fmax, stripRouting } from './exact-place.mjs';

const PY = path.join(path.dirname(fileURLToPath(import.meta.url)), 'exact-place.py');
const DEVICE = ['--hx1k', '--package', 'tq144', '--pcf-allow-unconstrained'];
const quiet = { stdout: null, stderr: null, fetchProgress: () => {} };
const text = b => typeof b === 'string' ? b : new TextDecoder().decode(b);
const LUT_PINS = ['I0', 'I1', 'I2', 'I3'], CONTROL = ['CLK', 'CEN', 'SR'];
const LOGIC = { I0: 460, I1: 400, I2: 390, I3: 330 };   // (ps, as exact-place.py)
const isNet = b => typeof b === 'number';
const set = v => parseInt(String(v ?? 0), 2) !== 0;

/** The routed delay (ps) of a connection dx, dy tiles long: exact-place.py's model. */
export function wire(dx, dy) {
  if (dx <= 1 && dy <= 1) return 588;
  const d = dx + dy;
  if (dx === 0 || dy === 0) return d <= 2 ? 959 : d <= 7 ? 1230 : d <= 12 ? 1668 : 1967;
  return d <= 4 ? 1274 : d <= 7 ? 1650 : 1900;
}

/** A generator of numbers in [0, 1), the same for the same seed (mulberry32). */
export function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** A placed netlist (nextpnr-ice40's JSON) for the search: its logic cells' places, its timing arcs, what may move. */
export class Placement {
  constructor(json) {
    this.json = typeof json === 'string' ? JSON.parse(json) : json;
    this.cells = Object.values(this.json.modules)[0].cells;
    this.lcs = Object.keys(this.cells).filter(n => this.cells[n].type === 'ICESTORM_LC');
    this.at = new Map(); this.bel = new Map();
    for (const n of this.lcs) this.put(n, this.cells[n].attributes.NEXTPNR_BEL);
    const global = new Set(), driver = new Map(), carry = new Map();
    for (const c of Object.values(this.cells)) if (c.type === 'SB_GB') for (const [p, d] of Object.entries(c.port_directions)) if (d === 'output') c.connections[p].forEach(b => global.add(b));
    const net = (n, p) => (this.cells[n].connections[p] || []).find(isNet);
    for (const n of this.lcs) { if (net(n, 'O') !== undefined) driver.set(net(n, 'O'), n); if (net(n, 'COUT') !== undefined) carry.set(net(n, 'COUT'), n); }
    // a carry chain, and a cell fed by a carry-out, stay where they are
    this.fixed = new Set(this.lcs.filter(n => (set(this.cells[n].parameters.CARRY_ENABLE) && (net(n, 'CIN') !== undefined || net(n, 'COUT') !== undefined)) || LUT_PINS.some(p => carry.has(net(n, p)))));
    this.registered = new Set(this.lcs.filter(n => set(this.cells[n].parameters.DFF_ENABLE)));
    this.control = new Map([...this.registered].map(n => [n, CONTROL.map(p => net(n, p) ?? '').join() + this.cells[n].parameters.NEG_CLK]));
    this.inputs = new Map(this.lcs.map(n => [n, [...LUT_PINS, 'CEN', 'SR'].map(p => net(n, p)).filter(b => b !== undefined && !global.has(b))]));
    // the arcs of the arrivals: node n + '/A' the LUT's output, '/C' its carry
    this.arcs = [];
    for (const c of this.lcs) {
      for (const p of LUT_PINS) {
        const d = driver.get(net(c, p)), k = carry.get(net(c, p));
        if (d && d !== c) { this.arcs.push({ from: `${d}/A`, d, c, to: `${c}/A`, plus: LOGIC[p] }); if (p === 'I1' || p === 'I2') this.arcs.push({ from: `${d}/A`, d, c, to: `${c}/C`, plus: 260 }); }
        if (k) this.arcs.push({ from: `${k}/C`, to: `${c}/A`, plus: 260 + LOGIC.I3 });
      }
      const k = carry.get(net(c, 'CIN'));
      if (k) this.arcs.push({ from: `${k}/C`, to: `${c}/C`, plus: 130 }, { from: `${k}/C`, to: `${c}/A`, plus: LOGIC.I3 });
      for (const p of ['CEN', 'SR']) { const d = driver.get(net(c, p)); if (d) this.arcs.push({ from: `${d}/A`, d, c, end: true, plus: 1130 }); }
    }
    this.sort();
  }

  // the arcs in an order in which each comes after those into its start; an arc closing a loop is dropped
  sort() {
    const into = new Map();
    for (const a of this.arcs) if (a.to) { if (!into.has(a.to)) into.set(a.to, []); into.get(a.to).push(a); }
    const state = new Map(), order = [];
    for (const root of into.keys()) {
      if (state.has(root)) continue;
      state.set(root, 1);
      const stack = [[root, 0]];
      while (stack.length) {
        const top = stack.at(-1), arcs = into.get(top[0]) || [];
        if (top[1] === arcs.length) { state.set(top[0], 2); stack.pop(); continue; }
        const a = arcs[top[1]++];
        const start = a.d && this.registered.has(a.d) ? null : a.from;   // (a register's output: a path's start)
        if (start && state.get(start) === 1) { a.loop = true; continue; }
        if (start && !state.has(start)) { state.set(start, 1); stack.push([start, 0]); }
      }
    }
    const done = new Set(), visit = n => { if (done.has(n)) return; done.add(n); for (const a of into.get(n) || []) if (!a.loop) { if (!(a.d && this.registered.has(a.d))) visit(a.from); order.push(a); } };
    for (const n of into.keys()) visit(n);
    this.arcs = [...order, ...this.arcs.filter(a => a.end)];
  }

  put(n, bel) { const [x, y, z] = bel.match(/\d+/g).map(Number); this.at.set(n, [x, y, z]); this.bel.set(bel, n); }

  /** The critical path (ps) under the model. */
  critical() {
    const t = new Map(); let worst = 0;
    for (const a of this.arcs) {
      let v = a.d && this.registered.has(a.d) ? 540 : t.get(a.from) ?? 0;
      if (a.d) { const p = this.at.get(a.d), q = this.at.get(a.c); v += wire(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])); }
      v += a.plus;
      if (a.end) { if (v > worst) worst = v; continue; }
      if (v > (t.get(a.to) ?? 0)) t.set(a.to, v);
      if (v > worst && a.to.endsWith('/A') && this.registered.has(a.to.slice(0, -2))) worst = v;
    }
    return worst;
  }

  /** Whether a tile's cells may be together: one clock, enable and reset, at most 32 nets into its LUTs and controls. */
  legal(x, y) {
    const keys = new Set(), nets = new Set();
    for (let z = 0; z < 8; z++) {
      const n = this.bel.get(`X${x}/Y${y}/lc${z}`);
      if (!n) continue;
      if (this.control.has(n)) keys.add(this.control.get(n));
      this.inputs.get(n).forEach(b => nets.add(b));
    }
    return keys.size <= 1 && nets.size <= 32;
  }

  /** A cell to another place, the cell there (if any) to its own; the same call again undoes it. */
  swap(from, to) {
    const a = this.bel.get(from), b = this.bel.get(to);
    this.bel.delete(from); this.bel.delete(to);
    if (a) this.put(a, to);
    if (b) this.put(b, from);
  }

  text() {
    for (const n of this.lcs) { const [x, y, z] = this.at.get(n); this.cells[n].attributes.NEXTPNR_BEL = `X${x}/Y${y}/lc${z}`; }
    return stripRouting(this.json);
  }
}

/** The logic cells of the slowest clock's critical path in nextpnr's report, in order. */
export function criticalCells(report, placement) {
  const slow = Object.entries(report.fmax).sort((a, b) => a[1].achieved - b[1].achieved)[0][0];
  const p = report.critical_paths.find(p => p.from.endsWith(slow) && p.to.endsWith(slow)) ?? report.critical_paths[0];
  const cells = p.path.flatMap(s => [s.from.cell, s.to.cell]).filter(n => placement.at.has(n));
  return cells.filter((n, i) => cells.indexOf(n) === i);
}

/** The most promising untried swap of a critical cell, of `sample` drawn: { from, to }, or null. */
export function candidate(P, path, rnd, tried, sample = 60) {
  const movable = path.filter(n => !P.fixed.has(n));
  if (!movable.length) return null;
  let best = null;
  for (let k = 0; k < sample; k++) {
    const n = movable[Math.floor(rnd() * movable.length)], i = path.indexOf(n), near = [path[i - 1], path[i + 1]].filter(Boolean);
    const by = near.length ? P.at.get(near[Math.floor(rnd() * near.length)]) : P.at.get(n), d = () => Math.floor(rnd() * 5) - 2;
    const x = by[0] + d(), y = by[1] + d(), z = Math.floor(rnd() * 8);
    if (x < 1 || x > 12 || x === 3 || x === 10 || y < 1 || y > 16) continue;
    const at = P.at.get(n), from = `X${at[0]}/Y${at[1]}/lc${at[2]}`, to = `X${x}/Y${y}/lc${z}`, other = P.bel.get(to), id = `${n} ${to} ${other ?? ''}`;
    if ((x === at[0] && y === at[1]) || (other && P.fixed.has(other)) || tried.has(id)) continue;
    P.swap(from, to);
    if (P.legal(x, y) && P.legal(at[0], at[1])) {
      const length = path.slice(1).reduce((s, c, j) => { const p = P.at.get(path[j]), q = P.at.get(c); return s + wire(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])); }, 0);
      const score = P.critical() + length + rnd();
      if (!best || score < best.score) best = { from, to, id, score };
    }
    P.swap(from, to);
  }
  if (best) tried.add(best.id);
  return best;
}

/** What differs between two placed netlists as circuits: a cell on one side alone, or of another type, parameters or connections (each net
 *  known by the cell and pin that drive it, as nextpnr numbers its nets again); empty when only the places differ. The Gowin's
 *  pass-through LUTs, which its nextpnr adds or not by the seed, are seen through where they copy their input. */
export function circuitDifferences(a, b) {
  const read = j => {
    const cells = Object.values((typeof j === 'string' ? JSON.parse(j) : j).modules)[0].cells, driver = new Map();
    for (const [n, c] of Object.entries(cells)) for (const [p, bits] of Object.entries(c.connections)) if (c.port_directions[p] === 'output') bits.forEach((x, i) => typeof x === 'number' && driver.set(x, `${n}.${p}[${i}]`));
    const through = new Map(Object.entries(cells).filter(([n, c]) => /_passthrough_lut\$$/.test(n) && /^0*1{8}0{8}$/.test(String(c.parameters?.INIT).trim()) && ['I0', 'I1', 'I2'].every(p => !(c.connections[p] || []).length)));
    for (const c of through.values()) driver.set(c.connections.F[0], driver.get(c.connections.I3[0]));
    return new Map(Object.entries(cells).filter(([n]) => !through.has(n)).map(([n, c]) => [n, JSON.stringify([c.type, Object.entries(c.parameters ?? {}).map(([k, v]) => [k, String(v).trim()]).sort(),
      Object.entries(c.connections).filter(([, x]) => x.length).map(([p, x]) => [p, x.map(y => driver.get(y) ?? (typeof y === 'number' ? 'undriven' : y))]).sort()])]));
  };
  const A = read(a), B = read(b);
  return [...new Set([...A.keys(), ...B.keys()])].filter(n => A.get(n) !== B.get(n));
}

async function nextpnr(args, input) {
  const { runNextpnrIce40 } = await import('@yowasp/nextpnr-ice40');
  const f = await runNextpnrIce40([...DEVICE, '--json', 'i.json', '--write', 'o.json', '--report', 'r.json', ...args], { 'i.json': input }, quiet);
  const report = JSON.parse(text(f['r.json']));
  return { placed: text(f['o.json']), report, mhz: fmax(report) };
}
/** One nextpnr seed, placed and routed. */
export const seedRun = (netlist, seed) => nextpnr(['--seed', String(seed)], netlist);
/** A given placement routed and timed. */
export const routeRun = placed => nextpnr(['--no-pack', '--no-place'], placed);

/** The local search from a run (seedRun's), until `until` (ms, performance.now's) or `routes` candidates: the best run, the candidates routed and gained. */
export async function swapSearch(start, { until = Infinity, routes = Infinity, seed = 1, onBest = () => {} } = {}) {
  let best = start, P = new Placement(start.placed), tried = new Set(), n = 0, gains = 0, dry = 0;
  const rnd = random(seed);
  let path = criticalCells(best.report, P);
  while (performance.now() < until && n < routes && dry < 50) {
    const c = candidate(P, path, rnd, tried);
    if (!c) { dry++; continue; }
    dry = 0; n++;
    P.swap(c.from, c.to);
    let r;
    try { r = await routeRun(P.text()); } catch { P.swap(c.from, c.to); continue; }   // (nextpnr refuses the placement, or cannot route it)
    if (r.mhz < best.mhz) { P.swap(c.from, c.to); continue; }
    if (r.mhz > best.mhz) { gains++; onBest(r.mhz); }
    best = r; path = criticalCells(r.report, P);
    if (r.mhz > start.mhz) tried = new Set();
  }
  return { best, routed: n, gains };
}

/** The exact windows of exact-place.py from a run, for at most `ms`: every round's placement routed, the fastest kept; aborted: OR-Tools ended with an error. */
export async function windowSearch(start, { ms, onBest = () => {} }) {
  if (ms < 1000) return { best: start, routed: 0, aborted: null };   // (the seeds took all the time)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'critical-swaps-')), end = performance.now() + ms;
  try {
    fs.writeFileSync(path.join(dir, 'p.json'), start.placed);
    // (windows of 3 x 3 tiles, 2 s each: with one thread the 5 x 5 ones, 10 s each, end none in a minute that gains;
    // the last tenth of the time for the routing; the rounds written before the time is over, or an abort, are kept)
    const r = spawnSync('python3', [PY, path.join(dir, 'p.json'), path.join(dir, 'w.json'), '3', '2', '40', 'path'], { encoding: 'utf8', timeout: Math.round(ms * 0.9), killSignal: 'SIGKILL', maxBuffer: 1 << 26, env: { ...process.env, EXACT_PLACE_WORKERS: '1' } });
    const rounds = fs.readdirSync(dir).filter(f => /^w\.json\.\d+$/.test(f)).sort((a, b) => +b.split('.').at(-1) - +a.split('.').at(-1));
    let best = start;
    for (const f of rounds) {
      if (performance.now() > end) break;
      try { const run = await routeRun(fs.readFileSync(path.join(dir, f), 'utf8')); if (run.mhz > best.mhz) { best = run; onBest(run.mhz); } } catch { /* a round nextpnr cannot route */ }
    }
    return { best, routed: rounds.length, aborted: r.error?.code !== 'ETIMEDOUT' && r.status !== 0 ? String(r.stderr).trim().split('\n').at(-1).slice(0, 200) : null };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** One way on one netlist within `seconds`, from seed `first`: { mhz, start (the first seed's), ten (the best of ten), curve [[s, MHz]] … }. */
export async function measureWay(way, netlist, { seconds = 60, first = 1, head = 10 } = {}) {
  const plain = await seedRun(netlist, first);   // (nextpnr's WebAssembly loaded before the clock starts)
  const t0 = performance.now(), until = t0 + seconds * 1000, curve = [];
  const mark = mhz => curve.push([+((performance.now() - t0) / 1000).toFixed(1), mhz]);
  let best = null, start = null, seeds = 0, ten = null;
  while (performance.now() < until && (way === 'seeds' || seeds < head)) {
    const r = await seedRun(netlist, first + seeds++);
    start ??= r.mhz;
    if (!best || r.mhz > best.mhz) { best = r; mark(r.mhz); }
    if (seeds === head) ten = best.mhz;
  }
  let more = {};
  const seedsOn = async () => { while (performance.now() < until) { const r = await seedRun(netlist, first + seeds++); if (r.mhz > best.mhz) { best = r; mark(r.mhz); } } };   // (what is left of the time)
  if (way === 'swaps') { const { best: b, ...rest } = await swapSearch(best, { until, seed: first, onBest: mark }); best = b; more = rest; await seedsOn(); }
  if (way === 'windows') { const { best: b, ...rest } = await windowSearch(best, { ms: until - performance.now(), onBest: mark }); best = b; more = rest; await seedsOn(); }
  return { way, first, start, ten: ten ?? best.mhz, mhz: best.mhz, differences: circuitDifferences(plain.placed, best.placed).length, seeds, seconds: +((performance.now() - t0) / 1000).toFixed(1), curve, ...more };
}

/** An example's netlist by Yosys's synth_ice40 (JSON text). */
async function exampleNetlist(name) {
  const { runYosys } = await import('@yowasp/yosys');
  const v = await exampleVerilog(name);
  return text((await runYosys(['-q', '-p', `read_verilog -sv d.v; synth_ice40 -top ${v.top} -json n.json`], { 'd.v': v.verilog }, quiet))['n.json']);
}

async function main(argv) {
  const o = { examples: '', ways: 'seeds,swaps', seconds: '60', first: '1', json: null };
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i].replace(/^--/, '');
    if (!(k in o) || argv[i + 1] === undefined) { console.error('node scripts/critical-swaps.mjs --examples uart-fpga,… [--ways seeds,swaps,windows] [--seconds 60] [--first 1] [--json file]'); process.exit(2); }
    o[k] = argv[i + 1];
  }
  const results = [];
  for (const design of o.examples.split(',').filter(Boolean)) {
    const netlist = await exampleNetlist(design);
    for (const way of o.ways.split(',')) {
      const r = { design, ...await measureWay(way, netlist, { seconds: +o.seconds, first: +o.first }) };
      results.push(r);
      const pc = (a, b) => `${(100 * (a / b - 1)).toFixed(1)} %`;
      console.log(`${design} ${way} from seed ${r.first}: ${r.start.toFixed(1)} MHz, best of ten ${r.ten.toFixed(1)}, ${r.mhz.toFixed(1)} (${pc(r.mhz, r.start)} on the first, ${pc(r.mhz, r.ten)} on ten); ${r.seeds} seeds, ${r.routed ?? 0} routed${r.gains !== undefined ? `, ${r.gains} gains` : ''}${r.aborted ? `, aborted: ${r.aborted}` : ''}`);
    }
  }
  if (o.json) fs.writeFileSync(o.json, JSON.stringify(results, null, 1) + '\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main(process.argv.slice(2));
