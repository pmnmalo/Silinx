// The DCM tiles' switches a design can want (#10380): the clock inputs (CLKIN, CLKFB, PSCLK), the reset and phase shift
// controls (DCM_G1_B1-3: PSEN, PSINCDEC, RST) and the LOCKED, PSDONE and STATUS outputs onto the output multiplexer
// (OMUXk), known or not. Each design has, in every DCM tile, one source on each of these inputs and one output on each line,
// another in each tile and design, until every switch has been in one: the known ones check the others' method.
// The switches lead nowhere: each wire's are added to a small net of two slices away from the DCMs (bitgen programs every PIP
// of a net with pins, as gen-clkdata.mjs found). ana-dcmpips.mjs reads the bitstreams.
//   PART=xc3s1200efg320-4 node gen-dcmpips.mjs dev.json.gz outdir [designs]   (default: as many as the largest multiplexer has sources)
import fs from 'node:fs';
import { loadGraph } from './xdlrc-graph.mjs';
import { makeRouter } from './router.mjs';
import { PART, loadDb } from './db.mjs';
import { featureBits, tileOf } from '../../src/fpga/bitgen.js';

const [xdlrc, out, count] = process.argv.slice(2);
const g = loadGraph(xdlrc), db = loadDb(), types = g.tiles.map(x => db.types[tileOf(x.name, db)?.type]);
const R = makeRouter(g, { radius: 2, maxDepth: 5, allow: ({ t, from, to }) => !!featureBits(types[t], `${from}->${to}`) });
const IN = /^DCM_(CLKIN|CLKFB|PSCLK|G1_B[123])$/, OUT = /^DCM_(LOCKED|PSDONE|STATUS[012])$/;
// tile -> wire driven -> its sources
const muxes = new Map();
for (let i = 0; i < g.pipCount; i++) {
  const t = g.pipT[i];
  if (g.rt[i] || !/^DCM_/.test(g.tiles[t].name)) continue;
  const p = g.pip(i);
  if (!IN.test(p.to) && !(OUT.test(p.from) && /^OMUX\d+$/.test(p.to))) continue;
  const m = muxes.get(t) || muxes.set(t, new Map()).get(t);
  (m.get(p.to) || m.set(p.to, []).get(p.to)).push({ i, ...p });
}
const dcms = [...muxes.keys()], rounds = +count || Math.max(...[...muxes.values()].flatMap(m => [...m.values()].map(l => l.length)));
const far = t => dcms.every(d => Math.abs(g.tiles[d].r - g.tiles[t].r) > 8 || Math.abs(g.tiles[d].c - g.tiles[t].c) > 8);
// each mux's sources in an order of its own in each tile, another each time they start again: no two switches always together
let seed = 1;
const rnd = n => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
const shuffled = l => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const orders = dcms.map(t => [...muxes.get(t).values()].map(l => { const o = []; while (o.length < rounds) o.push(...shuffled(l)); return o; }));
fs.mkdirSync(out, { recursive: true });
for (let r = 0; r < rounds; r++) {
  // the switches of the design, by the wire they start from: a wire, its net
  const nets = new Map(), driven = new Set();
  dcms.forEach((t, k) => orders[k].forEach(l => {
    const p = l[r], from = g.node(t, p.from), to = g.node(t, p.to);
    if (driven.has(to)) return;
    driven.add(to);
    (nets.get(from) || nets.set(from, []).get(from)).push(p);
  }));
  R.used.clear();
  const txt = [`design "dcm" ${PART} v3.2 ,\n  cfg "";`], slices = new Map(), lines = [];
  const free = [...R.srcPin].filter(([, s]) => s.pin === 'X' && far(s.t));
  let k = 0;
  for (const l of nets.values()) {
    let src, path;
    do {
      src = free[k++];
      if (!src) throw new Error('no slices left for the nets');
      path = slices.has(src[1].site) ? null : R.search(src[0], R.sinkPin, true, src[1].t);
    } while (!path?.length);
    R.take(path);
    const load = R.sinkPin.get(R.ends(path.at(-1))[1]);
    for (const s of [src[1], load]) if (!slices.has(s.site)) slices.set(s.site, { ...s, x: false });
    slices.get(src[1].site).x = true;
    lines.push(`net "n${lines.length}" ,\n  outpin "${src[1].site}" X ,\n  inpin "${load.site}" ${load.pin} ,\n${path.map(e => `  ${R.text(e)} ,\n`).join('')}${l.map(p => `  pip ${g.tiles[p.t].name} ${p.from} -> ${p.to} ,\n`).join('')}  ;`);
  }
  for (const [s, u] of slices) txt.push(`inst "${s}" "${u.type}",placed ${u.tile} ${s} ,\n  cfg " F:${s}_f:#LUT:D=(A1*A2*A3*A4) G:${s}_g:#LUT:D=(A1*A2*A3*A4) ${u.x ? 'FXMUX::F XUSED::0 ' : ''}"\n  ;`);
  fs.writeFileSync(`${out}/P${String(r).padStart(2, '0')}.xdl`, [...txt, ...lines].join('\n') + '\n');
}
const all = [...muxes.values()].flatMap(m => [...m.values()].flat());
console.log(`${rounds} designs, ${dcms.length} DCM tiles, ${all.length} switches, ${all.filter(p => !featureBits(types[p.t], `${p.from}->${p.to}`)).length} with no bits known`);
