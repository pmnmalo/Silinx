#!/usr/bin/env node
// Critical-path swaps against nextpnr's seeds in the same time (#9521), on the ECP5 (LFE5U-85F, the ULX3S's) and the Gowin
// (GW1NR-9C, the Tang Nano 9K's): scripts/critical-swaps.mjs's comparison, for families whose placement has no delay model
// here: a swap is chosen by the length of the critical path's connections and of the nets it touches, then routed and timed by
// nextpnr. A place holds a LUT and its flip-flop, moved together; carry chains, wide multiplexers and memories stay.
//   ECP5: the placement given back to nextpnr (--no-pack --no-place), so a try costs the routing alone;
//   Gowin: its nextpnr takes no placement back; the synthesized netlist is run again with each cell's BEL attribute.
//
//   node scripts/critical-swaps-families.mjs --family ecp5|gowin --examples uart-fpga,… [--ways seeds,swaps] [--seconds 60] [--first 1] [--json file]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exampleVerilog, fmax, stripRouting } from './exact-place.mjs';
import { circuitDifferences, criticalCells, random } from './critical-swaps.mjs';

const quiet = { stdout: null, stderr: null, fetchProgress: () => {} };
const text = b => typeof b === 'string' ? b : new TextDecoder().decode(b);
const cellsOf = j => Object.values(j.modules)[0].cells;
const linked = (c, pins) => pins.some(p => (c.connections[p] || []).length);

/** The families: their bels (a place's name and whether it is the LUT's or the flip-flop's), what stays, a flip-flop's control. */
export const FAMILIES = {
  ecp5: {
    synth: 'synth_ecp5', load: async () => (await import('@yowasp/nextpnr-ecp5')).runNextpnrEcp5,
    args: ['--85k', '--package', 'CABGA381', '--speed', '6', '--lpf-allow-unconstrained'],
    bel: b => { const m = /^(X(\d+)\/Y(\d+)\/SLICE[A-D])\.(K|FF)([01])$/.exec(b); return m && { site: `${m[1]}.${m[5]}`, x: +m[2], y: +m[3], lut: m[4] === 'K' }; },
    name: (site, lut) => site.replace(/\.([01])$/, (_, z) => `.${lut ? 'K' : 'FF'}${z}`),
    sites: (x, y) => ['A', 'B', 'C', 'D'].flatMap(s => [0, 1].map(z => `X${x}/Y${y}/SLICE${s}.${z}`)),
    stays: c => c.type === 'TRELLIS_COMB' && (!/^LOGIC\s*$/.test(c.parameters.MODE ?? 'LOGIC') || linked(c, ['OFX', 'FXA', 'FXB', 'F1', 'M', 'FCI', 'FCO', 'WCK', 'WRE'])),
    control: c => JSON.stringify([c.connections.CLK, c.connections.CE, c.connections.LSR, c.parameters.CLKMUX, c.parameters.CEMUX, c.parameters.LSRMUX, c.parameters.GSR, c.parameters.SRMODE]),
  },
  gowin: {
    synth: 'synth_gowin -nowidelut', load: async () => (await import('@yowasp/nextpnr-himbaechel-gowin')).runNextpnrHimbaechelGowin,
    args: ['--device', 'GW1NR-LV9QN88PC6/I5', '--vopt', 'family=GW1N-9C', '--vopt', 'cst=c.cst'], attributes: true,
    bel: b => { const m = /^X(\d+)Y(\d+)\/(LUT|DFF|ALU)([0-7])$/.exec(b); return m && { site: `X${m[1]}Y${m[2]}/${m[4]}`, x: +m[1], y: +m[2], lut: m[3] !== 'DFF' }; },
    name: (site, lut) => site.replace('/', lut ? '/LUT' : '/DFF'),
    sites: (x, y) => [0, 1, 2, 3, 4, 5].map(z => `X${x}Y${y}/${z}`),   // (6 and 7 have no flip-flop)
    stays: c => !/^(LUT[1-4]|DFF\w*)$/.test(c.type),
    control: c => JSON.stringify([c.type, c.connections.CLK, c.connections.CE, c.connections.RESET, c.connections.SET, c.connections.CLEAR, c.connections.PRESET]),
  },
};

/** A placed netlist by places: { cells, at (cell → place, x, y), sites (place → { lut, ff }), tiles, nets (each net's cells) }. */
export class Places {
  constructor(family, json) {
    this.f = FAMILIES[family]; this.json = typeof json === 'string' ? JSON.parse(json) : json; this.cells = cellsOf(this.json);
    this.at = new Map(); this.sites = new Map(); this.tiles = new Set(); this.xy = new Map(); this.fixed = new Set();
    this.nets = new Map(); this.of = new Map();
    for (const [n, c] of Object.entries(this.cells)) {
      const bel = c.attributes?.NEXTPNR_BEL ?? '', b = this.f.bel(bel), p = /X(\d+)\/?Y(\d+)/.exec(bel);
      if (p) this.xy.set(n, [+p[1], +p[2]]);
      const bits = new Set(Object.values(c.connections).flat().filter(b => typeof b === 'number'));
      this.of.set(n, [...bits]);
      for (const bit of bits) { if (!this.nets.has(bit)) this.nets.set(bit, []); this.nets.get(bit).push(n); }
      if (!b) continue;
      this.at.set(n, b); this.tiles.add(`${b.x},${b.y}`);
      const s = this.sites.get(b.site) ?? {}; s[b.lut ? 'lut' : 'ff'] = n; this.sites.set(b.site, s);
      if (this.f.stays(c)) this.fixed.add(b.site);
    }
  }

  /** Two places' contents exchanged; the same call again undoes it. */
  swap(a, b) {
    const A = this.sites.get(a), B = this.sites.get(b);
    this.sites.delete(a); this.sites.delete(b);
    for (const [s, to] of [[A, b], [B, a]]) {
      if (!s) continue;
      this.sites.set(to, s);
      for (const n of Object.values(s)) { const p = this.f.bel(this.f.name(to, n === s.lut)); this.at.set(n, p); this.xy.set(n, [p.x, p.y]); }
    }
  }

  /** Whether every flip-flop of a tile has the same clock, enable and reset: stricter than the devices ask. */
  legal(x, y) { return new Set(this.f.sites(x, y).map(s => this.sites.get(s)?.ff).filter(Boolean).map(n => this.f.control(this.cells[n]))).size <= 1; }

  /** The half perimeters of the nets of some cells (nets of over 40 cells, clocks and resets, aside). */
  length(names) {
    let s = 0;
    for (const bit of new Set(names.flatMap(n => this.of.get(n)))) {
      const p = this.nets.get(bit);
      if (p.length > 40) continue;
      let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
      for (const n of p) { const q = this.xy.get(n); if (!q) continue; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      if (x1 >= 0) s += x1 - x0 + y1 - y0;
    }
    return s;
  }

  bels() { return new Map([...this.sites].flatMap(([site, s]) => Object.values(s).map(n => [n, this.f.name(site, n === s.lut)]))); }
}

/** The most promising untried swap of a place on the critical path, of `sample` drawn: { from, to, id }, or null. */
export function pick(P, path, rnd, tried, sample = 80) {
  const movable = path.filter(n => !P.fixed.has(P.at.get(n).site));
  if (!movable.length) return null;
  const steps = path.slice(1).map((c, i) => [path[i], c]);
  const far = ([a, b]) => { const p = P.xy.get(a), q = P.xy.get(b); return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]); };
  let best = null;
  for (let k = 0; k < sample; k++) {
    const n = movable[Math.floor(rnd() * movable.length)], i = path.indexOf(n), near = [path[i - 1], path[i + 1]].filter(Boolean);
    const by = P.xy.get(near.length ? near[Math.floor(rnd() * near.length)] : n), d = () => Math.floor(rnd() * 5) - 2, x = by[0] + d(), y = by[1] + d(), at = P.at.get(n);
    if (!P.tiles.has(`${x},${y}`) || (x === at.x && y === at.y)) continue;
    const places = P.f.sites(x, y), to = places[Math.floor(rnd() * places.length)], id = `${n} ${to} ${P.sites.get(to)?.lut ?? ''} ${P.sites.get(to)?.ff ?? ''}`;
    if (P.fixed.has(to) || tried.has(id)) continue;
    const moved = [P.sites.get(at.site), P.sites.get(to)].flatMap(s => Object.values(s ?? {})), before = P.length(moved);
    P.swap(at.site, to);
    if (P.legal(x, y) && P.legal(at.x, at.y)) {
      const score = steps.reduce((s, e) => s + far(e), 0) + 0.2 * (P.length(moved) - before) + 0.5 * rnd();
      if (!best || score < best.score) best = { from: at.site, to, id, score };
    }
    P.swap(at.site, to);
  }
  if (best) tried.add(best.id);
  return best;
}

/** A family's nextpnr on one netlist: seed(n), one seed; place(P), the places of P routed (throws when nextpnr gives others). */
export async function runner(family, netlist, cst = '') {
  const f = FAMILIES[family], run = await f.load();
  const go = async (args, input) => {
    const o = await run([...f.args, '--json', 'i.json', '--write', 'o.json', '--report', 'r.json', ...args], { 'i.json': input, 'c.cst': cst }, quiet);
    const report = JSON.parse(text(o['r.json']));
    return { placed: text(o['o.json']), report, mhz: fmax(report) };
  };
  const base = f.attributes && JSON.parse(netlist);
  return {
    seed: async n => ({ seed: n, ...await go(['--seed', String(n)], netlist) }),
    place: async (P, seed) => {
      const want = P.bels(); let r;
      if (f.attributes) {
        const top = Object.values(base.modules).find(m => Number(m.attributes?.top)).cells;
        for (const [n, c] of Object.entries(top)) if (want.has(n) && !f.stays(c)) (c.attributes ??= {}).BEL = want.get(n);
        r = await go(['--seed', String(seed)], JSON.stringify(base));
      } else {
        for (const [n, b] of want) P.cells[n].attributes.NEXTPNR_BEL = b;
        r = await go(['--no-pack', '--no-place'], stripRouting(P.json));
      }
      const got = cellsOf(JSON.parse(r.placed));
      for (const [n, b] of want) if (got[n]?.attributes?.NEXTPNR_BEL !== b && !f.stays(P.cells[n])) throw new Error(`${n} at ${got[n]?.attributes?.NEXTPNR_BEL}, not ${b}`);
      return { seed, ...r };
    },
  };
}

/** The search from a run until `until` (ms, performance.now's) or `routes` tries: { best, routed, gains, refused }. */
export async function search(family, nextpnr, start, { until = Infinity, routes = Infinity, seed = 1, onBest = () => {} } = {}) {
  let best = start, P = new Places(family, start.placed), tried = new Set(), routed = 0, gains = 0, refused = 0, dry = 0;
  const rnd = random(seed);
  let path = criticalCells(best.report, P);
  while (performance.now() < until && routed < routes && dry < 50) {
    const c = pick(P, path, rnd, tried);
    if (!c) { dry++; continue; }
    dry = 0; routed++;
    P.swap(c.from, c.to);
    let r;
    try { r = await nextpnr.place(P, start.seed); } catch { refused++; P.swap(c.from, c.to); continue; }
    if (r.mhz < best.mhz) { P.swap(c.from, c.to); continue; }
    if (r.mhz > best.mhz) { gains++; tried = new Set(); onBest(r.mhz); }
    best = r; P = new Places(family, r.placed); path = criticalCells(r.report, P);
  }
  return { best, routed, gains, refused };
}

/** One way within `seconds`, as critical-swaps.mjs's measureWay. */
export async function measureFamily(family, way, netlist, cst, { seconds = 60, first = 1, head = 10 } = {}) {
  const nextpnr = await runner(family, netlist, cst);
  const plain = await nextpnr.seed(first);   // (the WebAssembly loaded before the clock starts)
  const t0 = performance.now(), until = t0 + seconds * 1000, curve = [], mark = mhz => curve.push([+((performance.now() - t0) / 1000).toFixed(1), mhz]);
  let best = null, start = null, ten = null, seeds = 0, more = {};
  const seedsTo = async n => { while (performance.now() < until && seeds < n) { const r = await nextpnr.seed(first + seeds++); start ??= r.mhz; if (!best || r.mhz > best.mhz) { best = r; mark(r.mhz); } if (seeds === head) ten = best.mhz; } };
  await seedsTo(way === 'seeds' ? Infinity : head);
  if (way === 'swaps') { const { best: b, ...rest } = await search(family, nextpnr, best, { until, seed: first, onBest: mark }); best = b; more = rest; await seedsTo(Infinity); }
  return { family, way, first, start, ten: ten ?? best.mhz, mhz: best.mhz, differences: circuitDifferences(plain.placed, best.placed).length, seeds, seconds: +((performance.now() - t0) / 1000).toFixed(1), curve, ...more };
}

/** An example's netlist; the Gowin's as Silinx's flow synthesizes it for the Tang Nano 9K, and its pins there: { netlist, cst }. */
async function familyExample(family, name) {
  if (family === 'gowin') {
    const { exampleBoard, exampleProject, silinxFlow } = await import('../test/examples-lib.mjs');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'critical-swaps-'));
    try {
      const { dir, project } = exampleProject(name, exampleBoard(name, { board: 'tangnano9k' }), tmp);
      const job = await silinxFlow(dir, project, ['synth']);
      if (job.status !== 'ok') throw new Error(`${name}: ${job.lines.filter(l => /ERROR/.test(l)).join(' ')}`);
      const open = path.join(dir, 'build', 'open'), file = fs.readdirSync(open).find(f => f.endsWith('_syn.v')).replace(/_syn\.v$/, '.json');
      const netlist = fs.readFileSync(path.join(open, file), 'utf8'), ports = Object.values(JSON.parse(netlist).modules).find(m => Number(m.attributes?.top)).ports;
      // (a port of one bit, declared a vector: nextpnr knows it with no index)
      const pin = l => l.replace(/"(\w+)\[\d+\]"/, (t, n) => ports[n]?.bits.length === 1 ? `"${n}"` : t);
      return { netlist, cst: fs.readFileSync(path.join(dir, project.constraints), 'utf8').split('\n').filter(l => /^IO_(LOC|PORT)/.test(l)).map(pin).join('\n') };
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  const { runYosys } = await import('@yowasp/yosys');
  const v = await exampleVerilog(name);
  const y = await runYosys(['-q', '-p', `read_verilog -sv d.v; ${FAMILIES[family].synth} -top ${v.top} -json n.json`], { 'd.v': v.verilog }, quiet);
  return { netlist: text(y['n.json']), cst: '' };
}

async function main(argv) {
  const o = { family: 'ecp5', examples: '', ways: 'seeds,swaps', seconds: '60', first: '1', json: null };
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i].replace(/^--/, '');
    if (!(k in o) || argv[i + 1] === undefined) { console.error('node scripts/critical-swaps-families.mjs --family ecp5|gowin --examples uart-fpga,… [--ways seeds,swaps] [--seconds 60] [--first 1] [--json file]'); process.exit(2); }
    o[k] = argv[i + 1];
  }
  const results = [];
  for (const design of o.examples.split(',').filter(Boolean)) {
    const { netlist, cst } = await familyExample(o.family, design);
    for (const way of o.ways.split(',')) {
      const r = { design, ...await measureFamily(o.family, way, netlist, cst, { seconds: +o.seconds, first: +o.first }) };
      results.push(r);
      const pc = (a, b) => `${(100 * (a / b - 1)).toFixed(1)} %`;
      console.log(`${o.family} ${design} ${way} from seed ${r.first}: ${r.start.toFixed(1)} MHz, best of ten ${r.ten.toFixed(1)}, ${r.mhz.toFixed(1)} (${pc(r.mhz, r.start)} on the first, ${pc(r.mhz, r.ten)} on ten); ${r.seeds} seeds, ${r.routed ?? 0} routed${r.gains !== undefined ? `, ${r.gains} gains, ${r.refused} refused` : ''}`);
    }
  }
  if (o.json) fs.writeFileSync(o.json, JSON.stringify(results, null, 1) + '\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main(process.argv.slice(2));
