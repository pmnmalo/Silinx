// The bits of the DCM tiles' switches from gen-dcmpips.mjs's designs and ISE's bitstreams of them (#10249). What a tile has in
// a bitstream is the bits of its switches in the design; each switch is with others in every tile and design, so its bits are
// those it has every time, each proved its own by a tile where no other switch could have it. Taken only if the switches of every tile then give exactly what ISE wrote there, the switches the
// database knows come out with their bits, and nothing differs outside the DCM tiles.
//   node ana-dcmpips.mjs out.json part:dir [part:dir …]      (dir: P00.xdl, P00.bit…; exit 1: nothing written)
import fs from 'node:fs';
import path from 'node:path';
import { loadDb } from './db.mjs';
import { featureBits, frameData, tileBase, tileOf } from '../../src/fpga/bitgen.js';
import { readBit, diffFrames } from '../../src/fpga/bitstream.js';
import { parseXdl } from '../../src/xdl.js';

const [out, ...sets] = process.argv.slice(2);
const uses = [], stray = [], types = {};
let designs = 0;
for (const set of sets) {
  const [part, dir] = [set.slice(0, set.indexOf(':')), set.slice(set.indexOf(':') + 1)], db = loadDb(part);
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.xdl')).sort()) {
    const d = parseXdl(fs.readFileSync(path.join(dir, f), 'utf8')), tiles = new Map();
    for (const net of d.nets) net.pips = net.pips.filter(p => {
      if (!/^DCM_/.test(p.tile)) return true;
      (tiles.get(p.tile) || tiles.set(p.tile, []).get(p.tile)).push(`${p.from}->${p.to}`);
      return false;
    });
    designs++;
    const { frames, unknown } = frameData(d, db), left = new Map(diffFrames(frames, readBit(fs.readFileSync(path.join(dir, f.replace(/xdl$/, 'bit')))).frames).map(x => [`${x.frame},${x.bit}`, x]));
    for (const u of unknown) stray.push(`${f} ${u.tile} ${u.feature}`);
    for (const [tile, switches] of tiles) {
      const t = tileOf(tile, db), base = tileBase(t, db), bits = new Set();
      types[t.type] ||= db.types[t.type];
      for (const [k, x] of left) if (x.frame >= base.frame && x.frame < base.frame + 19 && x.bit >= base.bit && x.bit < base.bit + 64) { bits.add(`${x.value ? '' : '!'}${x.frame - base.frame},${x.bit - base.bit}`); left.delete(k); }
      uses.push({ where: `${part} ${f} ${tile}`, type: t.type, switches, bits });
    }
    for (const k of left.keys()) stray.push(`${part} ${f} ${k}`);
  }
}
const seen = new Map(), at = new Map();   // switch -> its bits; -> the tile types it was seen in
for (const u of uses) for (const s of u.switches) {
  seen.set(s, seen.has(s) ? seen.get(s).filter(b => u.bits.has(b)) : [...u.bits]);
  (at.get(s) || at.set(s, new Set()).get(s)).add(u.type);
}
// a bit is a switch's for certain when, in some tile, no other switch there could have it; one that never is may be a
// neighbour's that happened to be there every time: the switch is in doubt
const sure = new Map([...seen.keys()].map(s => [s, new Set()]));
for (const u of uses) for (const b of u.bits) {
  const could = u.switches.filter(s => seen.get(s).includes(b));
  if (could.length === 1) sure.get(could[0]).add(b);
}
const doubt = new Set([...seen].filter(([s, l]) => l.some(b => !sure.get(s).has(b))).map(([s]) => s));
const wrong = uses.filter(u => { const all = new Set(u.switches.flatMap(s => seen.get(s))); return all.size !== u.bits.size; }).map(u => u.where);
const known = [], fresh = {}, none = new Set();
let same = 0, count = 0;
for (const [s, ts] of at) for (const t of ts) {
  const have = featureBits(types[t], s), bits = seen.get(s).slice().sort();
  if (doubt.has(s)) continue;
  if (!have && !bits.length) none.add(s);
  else if (!have) { ((fresh[t] ||= { features: {} }).features)[s] = bits; count++; }
  else if ([...have].map(String).sort().join() === bits.join()) same++;
  else known.push(`${t} ${s}: ${bits.join(' ')}, the database ${have.join(' ')}`);
}
console.log(`${designs} designs, ${uses.length} DCM tiles: ${same} known switches with their bits, ${known.length} not; ${count} new ones; ${none.size} left out, no bit seen; ${doubt.size} in doubt, left out; ${wrong.length} tiles not explained; ${stray.length} differences elsewhere`);
for (const [what, l] of [['not as known', known], ['no bit', [...none]], ['in doubt', [...doubt]], ['not explained', wrong], ['elsewhere', stray]]) if (l.length) console.error(`${what}: ${l.slice(0, 5).join('; ')}`);
if (known.length || wrong.length || stray.length) process.exit(1);
fs.writeFileSync(out, `${JSON.stringify({ types: fresh }, null, 1)}\n`);
