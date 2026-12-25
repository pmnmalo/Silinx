// The pads' registers, input delays and bidirectional settings checked on a die (#10099): designs that give every pad every
// such setting the family's pads have, so that comparing whole bitstreams checks settings known otherwise
// (predict-pads.mjs --registers) and tells apart the ones the other dies' pads disagree on (its `candidates`).
// Each design gives each pad one way to use it (a direct input with a delay; an input register, the second one, or both; an
// output register, the second one, or both; an output enable; a bidirectional pad) at random settings, the one of many that
// shows the most not shown yet; designs are added until every bit of every candidate shows: a bit that no other setting used
// in the design sets or clears. A bit that no use of the pad alone shows (two settings that always go together) is left out.
// The settings are written as ISE's map does (src/fpga/pack-iobcfg.js), every pin they use on a net of its own
// routed by router.mjs (ISE clears the settings of a pin with no net); a use that does not route is left to another design. solve-ioregs.mjs reads the bitstreams.
//   PART=… node gen-ioregs.mjs dev.xdlrc.gz outdir predicted.json [max=200]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGraph } from './xdlrc-graph.mjs';
import { makeRouter } from './router.mjs';
import { PART, splitPart, readDbFiles, loadDb } from './db.mjs';
import { setDelay } from './gen-iobrand.mjs';
import { iobRegFeatures, featureBits, tileOf } from '../../src/fpga/bitgen.js';

const [xdlrc, out, file, max = '200'] = process.argv.slice(2);
let seed = 1;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)], maybe = () => rnd() < 0.5;

// a register's settings, as ISE's map writes them: g its group (I, O, T), n which flip-flop (1, 2)
const flop = (g, n) => [[`${g}FF${n}`, 'r', '#FF'], [`${g}FF${n}_INIT_ATTR`, '', pick(['INIT0', 'INIT1'])]];
const clock = (g, n) => { const c = `${g === 'I' ? 'ICLK' : 'OTCLK'}${n}`; return [[`${c}INV`, '', pick([c, `${c}_B`])]]; };
const enable = g => [[`${g}CEINV`, '', pick([`${g}CE`, `${g}CE_B`])]];
const reset = (g, ns, rev) => [...ns.map(n => [`${g}FF${n}_SR_ATTR`, '', pick(['SRLOW', 'SRHIGH'])]), [`${g}FFATTRBOX`, '', pick(['SYNC', 'ASYNC'])], [`${g}SR_USED`, '', '0'], ['SRINV', '', pick(['SR', 'SR_B'])],
  ...(rev ? [[`${g}REV_USED`, '', '0'], ['REVINV', '', pick(['REV', 'REV_B'])]] : [])];
const regs = (g, ns, rev = false) => [...ns.flatMap(n => [...flop(g, n), ...clock(g, n)]), ...(maybe() ? enable(g) : []), ...(maybe() ? reset(g, ns, rev && maybe()) : [])];
const delayed = (cfg, v) => {
  const t = setDelay(` PAD:p: ${cfg.map(([a, n, x]) => `${a}:${n}:${x}`).join(' ')} `, v);
  return t.trim().split(/\s+/).map(s => { const [a, n, ...x] = s.split(':'); return [a, n, x.join(':')]; }).filter(([a]) => a !== 'PAD');
};
const direct = () => delayed([['IDELMUX', '', '1'], ['IMUX', '', '1']], Math.floor(rnd() * 13));
const inputs = ns => delayed([...regs('I', ns, true), ['IDDRIN_MUX', '', '2'], ['IFFDMUX', '', '1']], Math.floor(rnd() * 7));
const outputs = ns => { const c = regs('O', ns); return [...c, ...(c.some(([a]) => a === 'OCEINV') ? [['PCICE_MUX', '', 'OCE']] : []), ...ns.flatMap(n => [[`O${n}INV`, '', pick([`O${n}`, `O${n}_B`])], [`O${n}_DDRMUX`, '', '1']]),
  ['OMUX', '', ns.length > 1 ? 'OFFDDR' : `OFF${ns[0]}`], ...(ns.length > 1 ? [['OFFDDRBLACKBOX', 'r', '']] : [])]; };
const tristate = n => (n ? [...regs('T', [n]), [`T${n}INV`, '', pick([`T${n}`, `T${n}_B`])], ['TMUX', '', `TFF${n}`]] : [['T1INV', '', pick(['T1', 'T1_B'])], ['TMUX', '', 'T1']]);
const plain = () => [['O1INV', '', pick(['O1', 'O1_B'])], ['OMUX', '', 'O1']];
const IN = [() => ['I', direct()], () => ['I', direct()], () => ['IQ1', inputs([1])], () => ['IQ2', inputs([2])], () => ['IQ1', inputs([1, 2])]];
const OUT = [() => ['O1', outputs([1])], () => ['O2', outputs([2])], () => ['O1', outputs([1, 2])], () => ['O1', [...plain(), ...tristate(pick([0, 1, 2]))]], () => ['O1', [['O1INV', '', 'O1'], ['OMUX', '', 'O1'], ['T1INV', '', 'T1'], ['TMUX', '', 'T1'], ['IDELMUX', '', '1'], ['IMUX', '', '1']], true]];

/** The pins a pad's settings use: each on a net, or ISE leaves the settings of that pin out. */
export function pinsOf(cfg) {
  const pins = cfg.flatMap(([a, , v]) => {
    const inv = /^(ICLK[12]|OTCLK[12]|[IOT]CE|SR|REV|[OT][12])INV$/.exec(a), ff = /^IFF([12])$/.exec(a);
    return inv ? [inv[1]] : ff ? [`IQ${ff[1]}`] : a === 'IMUX' && v === '1' ? ['I'] : [];
  });
  return [...new Set(pins)];
}

/** One use of a pad: { pin (its net's), cfg, features } (inOnly: the pad has no output). */
export function use(inOnly) {
  const [pin, own, both] = pick(inOnly || maybe() ? IN : OUT)(), output = pin[0] === 'O';
  const std = pick(both ? ['LVCMOS33', 'LVCMOS25', 'LVTTL'] : ['LVCMOS33', 'LVCMOS25']);
  const cfg = [['IOATTRBOX', '', std], ...(output ? [['DRIVEATTRBOX', '', '12'], ['SLEW', '', 'SLOW']] : []), ...own.filter(([a], k) => a !== 'SRINV' || own.findIndex(([b]) => b === 'SRINV') === k)];
  const val = cfg.map(([attr, name, value]) => ({ attr, name, value }));
  return { pin, both: !!both, cfg, features: [`${both ? 'IO' : output ? 'O' : 'I'}:${std}`, ...iobRegFeatures(val)] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const g = loadGraph(xdlrc), { device, pkg } = splitPart(PART), db = loadDb();
  // only switches whose bits are known: another's would differ with no pad to explain it
  const types = g.tiles.map(x => db.types[tileOf(x.name, db)?.type]);
  const knows = ({ t, from, to }) => !!featureBits(types[t], `${from}->${to}`);
  const R = makeRouter(g, { radius: 4, maxDepth: 9, allow: knows });
  const { padFeatures, candidates = {} } = JSON.parse(fs.readFileSync(file, 'utf8')), have = readDbFiles(device, { pkg }).padFeatures;
  const pads = [];
  for (const [t, tile] of g.tiles.entries()) for (const s of tile.sites) if (/^(IOB|IBUF|DIFF[MS]I?)$/.test(s.type) && s.bonded === 'bonded') {
    // (one environment for each candidate: the pad's settings if that one is right)
    const known = { ...have[s.name], ...padFeatures[s.name] }, envs = (candidates[s.name] || [{}]).map(c => ({ ...known, ...c }));
    const all = {}; for (const e of envs) for (const [f, bits] of Object.entries(e)) all[f] = [...new Set([...(all[f] || []), ...bits])];
    pads.push({ site: s.name, tile: tile.name, t, pins: s.pins, inOnly: /^(IBUF|DIFF[MS]I)$/.test(s.type), envs, all, left: new Set(), open: new Set([...Object.keys(padFeatures[s.name] || {}), ...Object.keys(all).filter(f => !known[f])]) });
  }
  // what a use shows of a pad: 'environment setting bit' (others: the bits the other pads may touch in the design)
  const shows = (p, u, others = null) => p.envs.flatMap((e, k) => {
    if (u.features.some(f => !e[f])) return [];
    const n = new Map();
    for (const f of u.features) for (const b of e[f]) n.set(b, (n.get(b) || 0) + 1);
    const alone = b => n.get(b) === 1 && (b[0] === '!' ? n.has(b.slice(1)) : !n.has(`!${b}`)) && !(others && [b, `!${b}`, b.slice(1)].some(x => others.get(x)?.some(q => q !== p)));
    return u.features.filter(f => p.open.has(f)).flatMap(f => [`${k} ${f}`, ...e[f].filter(alone).map(b => `${k} ${f} ${b}`)]);
  });
  const some = p => { for (;;) { const u = use(p.inOnly); if (u.features.every(f => p.all[f])) return u; } };
  for (const p of pads) for (let k = 0; k < 4000; k++) for (const x of shows(p, some(p))) p.left.add(x);
  const count = () => pads.reduce((a, p) => a + p.left.size, 0), total = count();
  fs.mkdirSync(out, { recursive: true });
  let n = 0, idle = 0, unrouted = 0;
  while (count() && n < +max && idle < 150) {
    const uses = pads.map(p => {
      // (a pad now and then left out, one with nothing more to show mostly: its neighbour's bits then show)
      if (rnd() < (p.left.size ? 0.15 : 0.7)) return [p, null];
      let best = null, score = -1;
      for (let k = 0; k < (p.left.size ? 120 : 1); k++) {
        const u = some(p), v = shows(p, u).filter(x => p.left.has(x)).length;
        if (v > score) { best = u; score = v; }
      }
      return [p, best];
    }).filter(([, u]) => u);
    // the nets: an output from a slice, an input to one
    R.used.clear();
    const nets = [], slices = new Map(), placed = [];
    for (const [p, u] of uses) {
      const own = [], held = [];
      const hold = n0 => { if (!R.used.has(n0)) { R.used.add(n0); held.push(n0); } };
      const ok = pinsOf(u.cfg).every(pin => {
        const output = !/^I(Q[12])?$/.test(pin), n0 = g.node(p.t, p.pins[pin].wire), path = R.search(n0, output ? R.srcPin : R.sinkPin, !output, p.t);
        if (!path) return false;
        const end = path.length ? R.ends(output ? path[0] : path.at(-1))[output ? 0 : 1] : n0;
        for (const x of [n0, end, ...R.nodesOf(path)]) hold(x);
        own.push({ pin, output, path, s: (output ? R.srcPin : R.sinkPin).get(end) });
        return true;
      });
      if (!ok) { for (const x of held) R.used.delete(x); unrouted++; continue; }
      for (const { pin, output, path, s } of own) {
        const sl = slices.get(s.site) || slices.set(s.site, { ...s, out: new Set() }).get(s.site);
        if (output) sl.out.add(s.pin);
        const pad = `"p_${p.site}" ${pin}`, slice = `"${s.site}" ${s.pin}`;
        nets.push(`net "n_${p.site}_${pin}" ,\n  outpin ${output ? slice : pad} ,\n  inpin ${output ? pad : slice} ,\n${path.map(e => `  ${R.text(e)} ,\n`).join('')}  ;`);
      }
      placed.push([p, u]);
    }
    const others = new Map(), before = count();
    for (const [p, u] of placed) for (const f of u.features) for (const b of p.all[f]) (others.get(b) || others.set(b, []).get(b)).push(p);
    for (const [p, u] of placed) for (const x of shows(p, u, others)) p.left.delete(x);
    if (count() === before) { idle++; continue; }
    idle = 0;
    const txt = [`design "iob" ${PART} v3.2 ,\n  cfg "";`];
    for (const [s, u] of slices) txt.push(`inst "${s}" "${u.type}",placed ${u.tile} ${s} ,\n  cfg " F:${s}_f:#LUT:D=(A1*A2*A3*A4) G:${s}_g:#LUT:D=(A1*A2*A3*A4) ${u.out.has('X') ? 'FXMUX::F XUSED::0 ' : ''}${u.out.has('Y') ? 'GYMUX::G YUSED::0 ' : ''}"\n  ;`);
    for (const [p, u] of placed) {
      const buf = [...(u.pin[0] !== 'O' || u.both ? [`INBUF:p_${p.site}_ib:`] : []), ...(u.pin[0] === 'O' ? [`OUTBUF:p_${p.site}_ob:`] : []), `PAD:p_${p.site}:`];
      const own = u.cfg.map(([a, nm, v]) => `${a}:${nm && `p_${p.site}${nm === 'r' ? `_${a}` : nm.replace(/^[^.]*/, '')}`}:${v}`);
      txt.push(`inst "p_${p.site}" "${p.inOnly ? 'IBUF' : 'IOB'}",placed ${p.tile} ${p.site} ,\n  cfg " ${[...own, ...buf].join(' ')} "\n  ;`);
    }
    fs.writeFileSync(`${out}/R${String(n).padStart(3, '0')}.xdl`, [...txt, ...nets].join('\n') + '\n');
    n++;
  }
  fs.writeFileSync(`${out}/left.json`, JSON.stringify(pads.filter(p => p.left.size).map(p => [p.site, [...p.left]])));
  console.log(`${n} designs; ${total - count()} of ${total} settings and bits show${unrouted ? `; ${unrouted} uses not routed, tried again` : ''}`);
}
