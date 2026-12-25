// The way to a tri-state pad's T pin (#10755): its PIPs' bits, from designs with tri-state pads ISE implemented, or its
// bitgen wrote from Silinx's own routing. The way: IOI_LOGICINB24 / 45 -> T1_OLOGIC_SITE[_S] -> TQ_OLOGIC_SITE[_S] (a
// route-through of the OLOGIC2) -> the IOB tile's T wire -> its pin wire. What a design has in an I/O logic tile beyond the
// prediction without those PIPs is its T1 -> TQ route-throughs': by tile type and by which of the tile's two pads (M, S)
// are tri-state, the same in every tile or an error; a pad alone in its tile gives its own bits.
//   node research/s6/ana-tristate6.mjs [--write] <dir> …   (each with top.xdl, top.bit)   -> bitdb/s6/s6-pips-flow.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXdl } from '../../src/xdl.js';
import { bitFormat6, emptyFdri, readBit6 } from '../../src/fpga/s6/bitstream.js';
import { predictDesign } from '../../src/fpga/s6/bitgen.js';
import { gridRegion } from '../../src/fpga/s6/bitgen-regions.js';
import { loadBitDbS6 } from '../../src/fpga/s6/bitdb-node.js';
import { bitsOf } from './ana-iob6.mjs';
import { s6Device } from '../../../../test/s6-lib.mjs';

const T_PIP = /^\w+ (IOI_LOGICINB\d+ -> T1_OLOGIC_SITE(_S)?|T1_OLOGIC_SITE(_S)? -> TQ_OLOGIC_SITE(_S)?|TQ_OLOGIC_SITE(_S)? -> \w+|\w+_T\d -> \w+_T\d_PINW)$/;
const typeOf = tile => tile.replace(/_X\d+Y\d+$/, '');

/** A design's T PIPs ({ key }) and, per I/O logic tile with tri-state pads, { type, pads: 'M' | 'S' | 'MS', bits } (the tile's bits over, as offsets). */
export function tristateLeft(xdlText, bit) {
  const design = parseXdl(xdlText), part = design.part.replace(/^(xc6slx\d+)-?([a-z]+\d+)(-\d)?$/, '$1$2-3');
  const { device } = s6Device(part), dev = bitFormat6(part), db = loadBitDbS6(part);
  db.other = { pips: Object.fromEntries(Object.entries(db.other.pips).filter(([k]) => !T_PIP.test(k))) };
  const { bits } = predictDesign(design, device, dev, db), pips = new Set(), pads = new Map();
  for (const net of design.nets) {
    for (const p of net.pips) {
      const key = `${typeOf(p.tile)} ${p.from} ${p.dir} ${p.to}`;
      if (!T_PIP.test(key)) continue;
      pips.add(key);
      if (p.from.startsWith('T1_')) pads.set(p.tile, [...(pads.get(p.tile) ?? []), p.from.endsWith('_S') ? 'S' : 'M'].sort());
    }
  }
  const left = [...bitsOf(readBit6(bit).fdri, emptyFdri(dev))].filter(b => !bits.has(b)).map(b => b.split(',').map(Number));
  const tiles = [...pads].map(([tile, which]) => {
    const [c, b, n, nb] = gridRegion(device, dev, tile);
    return { type: typeOf(tile), pads: which.join(''), bits: left.filter(([f, k]) => f >= c && f < c + n && k >= b && k < b + nb).map(([f, k]) => `${f - c},${k - b}`).sort() };
  });
  return { pips, tiles };
}

/** The T PIPs' bits of several designs: { pips: { key: bits }, alone: { 'type M': tiles } }; an error where the tiles do not agree. */
export function tristatePips(designs) {
  const keys = new Set(), own = {}, alone = {};
  const all = designs.map(([xdl, bit]) => tristateLeft(xdl, bit));
  for (const d of all) {
    for (const k of d.pips) keys.add(k);
    for (const t of d.tiles.filter(x => x.pads.length === 1)) {
      own[t.pads] ??= t.bits;
      if (t.bits.join(' ') !== own[t.pads].join(' ')) throw new Error(`${t.type} ${t.pads}: ${t.bits.join(' ')}, elsewhere ${own[t.pads].join(' ')}`);
      alone[`${t.type} ${t.pads}`] = (alone[`${t.type} ${t.pads}`] ?? 0) + 1;
    }
  }
  if (!own.M || !own.S) throw new Error(`no tile with its ${own.M ? 'S' : 'M'} pad alone tri-state`);
  const both = [...own.M, ...own.S].sort().join(' ');
  for (const t of all.flatMap(d => d.tiles)) if (t.pads === 'MS' && t.bits.join(' ') !== both) throw new Error(`${t.type}, both pads: ${t.bits.join(' ')}, not ${both}`);
  const pips = {};
  for (const k of [...keys].sort()) pips[k] = / T1_OLOGIC_SITE(_S)? -> /.test(k) ? own[k.endsWith('_S') ? 'S' : 'M'] : [];
  return { pips, alone };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.slice(2).filter(a => a !== '--write');
  const { pips, alone } = tristatePips(dirs.map(d => [fs.readFileSync(path.join(d, 'top.xdl'), 'utf8'), fs.readFileSync(path.join(d, 'top.bit'))]));
  console.log(`${Object.keys(pips).length} PIPs; a pad alone in its tile: ${Object.entries(alone).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  if (process.argv.includes('--write')) {
    const file = fileURLToPath(new URL('../../bitdb/s6/s6-pips-flow.json', import.meta.url)), db = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...db, pips: { ...db.pips, ...pips } }));
  }
}
