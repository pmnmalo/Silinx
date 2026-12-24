// A die's pad settings from the other dies' (#10099): the pads of the family repeat a few shapes, so a pad whose
// LVCMOS33 and LVCMOS25 bits (gen-iob.mjs --third / --sparse, ana-pads.mjs) lie in its tile as those of pads of other dies
// at the same place in the same type of tile has their other settings too. Only what all such pads
// agree on is given; the rest is listed, to be measured. A prediction, never a measurement: gen-iob.mjs --mix's designs
// check it against ISE (measure-die.mjs, stage mix).
//   PART=xc3s1200efg320-4 node predict-pads.mjs [--registers] > predicted.json      ({ padFeatures, without: [pads], split: ['pad setting'], candidates: { pad: [settings] } })
//   PART=… node predict-pads.mjs --hidden dir predicted.json      the predicted bits that no design of the folder would show wrong
//   (--registers: the pads' registers, delays and bidirectional settings too, which --mix does not check)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PART, splitPart, dbParts, loadDb, readDbFiles, DB_DIR } from './db.mjs';
import { DB_DIR as PACKAGE_DB } from '../../src/fpga/bitdb-node.js';
import { tileOf, tileBase, padsFromDevice, designFeatures } from '../../src/fpga/bitgen.js';
import { loadDeviceCache } from '../../src/fpga/device-node.js';
import { parseXdl } from '../../src/xdl.js';

const SHAPE = /^[IO]:LVCMOS(33|25)$/, SETTINGS = /^[IO]:/;
const parts = b => { const [, not, f, x] = /^(!?)(-?\d+),(-?\d+)$/.exec(b); return [not, +f, +x]; };

/** The pads of a die: [{ pad, key: 'TYPE|place in the tile', base: { frame, bit }, features: { f: 'relative bits' } }]. */
export function padShapes(part, dir = DB_DIR) {
  const { device: die, pkg } = splitPart(part), { padFeatures } = readDbFiles(die, { pkg, dir });
  const device = loadDeviceCache(part), db = loadDb(part, { graph: device, dir }), where = padsFromDevice(device);
  return Object.entries(padFeatures).map(([pad, fs]) => {
    const [tile, k] = where[pad], t = tileOf(tile, db), base = tileBase(t, db);
    const features = Object.fromEntries(Object.entries(fs).map(([f, bits]) => [f, bits.map(b => { const [not, x, y] = parts(b); return `${not}${x - base.frame},${y - base.bit}`; }).sort().join(' ')]));
    return { pad, key: `${tile.replace(/_X\d+Y\d+$/, '')}|${k}`, base, features };
  });
}

/** The bit of an input register's reverse set / reset (IREV_USED), when it is with the second flip-flop's: ISE's DDR input
 *  registers always have both, so designs from HDL do not tell whose it is. The settings with it where it may belong. */
function reverse(c) {
  const [ff, rev, clk] = ['R:IFF2:#FF', 'R:IREV_USED:0', 'R:ICLK1INV:#OFF'].map(f => c[f]);
  if (!ff?.length || !rev || rev.length) return [];
  return ff.filter(b => b[0] !== '!').map(b => ({ 'R:IFF2:#FF': ff.filter(x => x !== b), 'R:IREV_USED:0': [b], ...(clk ? { 'R:ICLK1INV:#OFF': clk.filter(x => x !== `!${b}`) } : {}) }));
}

/** The settings of `pads` (padShapes) from `donors`: { die: padShapes }; those the pads have already are left out. */
export function predictPads(pads, donors, { which = SETTINGS } = {}) {
  const all = Object.values(donors).flat();
  const padFeatures = {}, without = [], split = [], candidates = {};
  for (const p of pads) {
    const shape = Object.keys(p.features).filter(f => SHAPE.test(f));
    const like = shape.length ? all.filter(d => d.key === p.key && shape.every(f => d.features[f] === p.features[f])) : [];
    if (!like.length) { without.push(p.pad); continue; }
    const out = {}, absolute = rel => (rel ? rel.split(' ').map(b => { const [not, x, y] = parts(b); return `${not}${x + p.base.frame},${y + p.base.bit}`; }).sort() : []);
    for (const f of new Set(like.flatMap(d => Object.keys(d.features)))) {
      if (!which.test(f) || p.features[f] !== undefined) continue;
      const have = like.filter(d => d.features[f] !== undefined);
      if (new Set(have.map(d => d.features[f])).size > 1) { split.push(`${p.pad} ${f}`); continue; }
      out[f] = absolute(have[0].features[f]);
    }
    padFeatures[p.pad] = out;
    // what they disagree on is as one of them has it, the whole of it: its values to choose from (a pad that lacks some
    // settings and has the others as another: that other)
    const open = split.filter(x => x.startsWith(`${p.pad} `)).map(x => x.slice(p.pad.length + 1));
    const sets = [...new Map(like.map(d => [open.map(f => d.features[f] ?? '?').join('|'), open.filter(f => d.features[f] !== undefined).map(f => [f, d.features[f]])])).values()];
    const within = (a, b) => a.length < b.length && a.every(([f, v]) => b.some(([g, w]) => f === g && v === w));
    const own = sets.filter(a => !sets.some(b => within(a, b))).map(l => Object.fromEntries(l.map(([f, v]) => [f, absolute(v)])));
    const choices = own.flatMap(c => [c, ...reverse({ ...out, ...c }).map(r => ({ ...c, ...r }))]);
    if (choices.length < 2 && !open.length) continue;
    // (the settings a candidate changes are no longer agreed on: in every candidate, not in padFeatures)
    const keys = [...new Set(choices.flatMap(c => Object.keys(c)))].filter(f => out[f]);
    candidates[p.pad] = [...new Map(choices.map(c => ({ ...Object.fromEntries(keys.map(f => [f, out[f]])), ...c })).map(c => [JSON.stringify(Object.entries(c).sort()), c])).values()];
    for (const f of keys) delete out[f];
  }
  return { padFeatures, without, split, candidates };
}

/** The bits of `padFeatures` ('pad setting bit') that would be wrong unseen: in none of the designs (parseXdl) is the bit
 *  the setting's alone, not set by another pad's or setting's too nor cleared by one. db: with the predicted settings. */
export function hiddenBits(designs, padFeatures, db) {
  const seen = new Set();
  for (const d of designs) {
    const used = designFeatures(d, db).feats.filter(f => f.tile[0] === '@').map(f => [f.tile.slice(1), f.feature, db.padFeats[f.tile.slice(1)]?.[f.feature] || []]);
    const n = new Map();
    for (const [, , bits] of used) for (const b of bits) n.set(b, (n.get(b) || 0) + 1);
    for (const [pad, f, bits] of used) for (const b of bits) if (n.get(b) === 1 && (b[0] === '!' ? n.has(b.slice(1)) : !n.has(`!${b}`))) seen.add(`${pad} ${f} ${b}`);
  }
  return Object.entries(padFeatures).flatMap(([pad, fs]) => Object.entries(fs).flatMap(([f, bits]) => bits.map(b => `${pad} ${f} ${b}`))).filter(x => !seen.has(x));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--hidden');
  if (at > 0) {
    const [dir, file] = process.argv.slice(at + 1);
    const designs = fs.readdirSync(dir).filter(f => f.endsWith('.xdl')).map(f => parseXdl(fs.readFileSync(path.join(dir, f), 'utf8')));
    console.log(JSON.stringify(hiddenBits(designs, JSON.parse(fs.readFileSync(file, 'utf8')).padFeatures, loadDb())));
    process.exit(0);
  }
  const { device } = splitPart(PART);
  const donors = Object.fromEntries(dbParts(PACKAGE_DB).filter(p => splitPart(p).device !== device).map(p => [splitPart(p).device, padShapes(p, PACKAGE_DB)]));
  const r = predictPads(padShapes(PART), donors, process.argv.includes('--registers') ? { which: /./ } : {});
  console.error(`${Object.keys(r.padFeatures).length} pads, ${Object.values(r.padFeatures).reduce((n, f) => n + Object.keys(f).length, 0)} settings predicted; to measure: ${r.without.length} pads like none${r.without.length ? ` (${r.without.join(' ')})` : ''}, ${r.split.length} settings the other dies do not agree on`);
  console.log(JSON.stringify(r));
}
