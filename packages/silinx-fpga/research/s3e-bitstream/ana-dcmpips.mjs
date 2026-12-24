// The bits of the DCM tiles' switches from gen-dcmpips.mjs's designs and ISE's bitstreams of them (#10380). What a tile has in
// a bitstream is the bits of its switches in the design; each switch is with others in every tile and design, so its bits are
// those it has every time (solveSwitches). Taken only if the switches of every tile then give exactly what ISE wrote there, the
// switches the database knows come out with their bits, and nothing differs outside the DCM tiles.
//   node ana-dcmpips.mjs out.json part:dir [part:dir …]      (dir: P00.xdl, P00.bit…; exit 1: nothing written)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadDb } from './db.mjs';
import { featureBits, frameData, tileBase, tileOf } from '../../src/fpga/bitgen.js';
import { readBit, diffFrames } from '../../src/fpga/bitstream.js';
import { parseXdl } from '../../src/xdl.js';

/**
 * The switches' bits from what each tile has: uses, [{ where, switches: ['A->B'], bits: Set('frame,bit') }] ->
 * { bits: Map(switch -> its bits), doubt: Set(switches left out), wrong: [the tiles (where) not explained] }.
 * A bit is a switch's for certain when, in some tile, no other switch there could have it. One that never is may be a
 * neighbour's that happened to be there every time: it is taken from the switch when switches into other wires have it for
 * certain and none into the same wire does (each multiplexer has bits of its own); else the switch is in doubt.
 */
export function solveSwitches(uses) {
  const bits = new Map();
  for (const u of uses) for (const s of u.switches) bits.set(s, bits.has(s) ? bits.get(s).filter(b => u.bits.has(b)) : [...u.bits]);
  const sure = new Map([...bits.keys()].map(s => [s, new Set()])), owners = new Map();   // bit -> the wires whose switches surely have it
  for (const u of uses) for (const b of u.bits) {
    const could = u.switches.filter(s => bits.get(s).includes(b));
    if (could.length !== 1) continue;
    sure.get(could[0]).add(b);
    (owners.get(b) || owners.set(b, new Set()).get(b)).add(could[0].split('->')[1]);
  }
  const doubt = new Set();
  for (const [s, l] of bits) {
    const own = s.split('->')[1], another = b => owners.has(b) && !owners.get(b).has(own);
    const left = l.filter(b => sure.get(s).has(b) || !another(b));
    bits.set(s, left);
    if (left.some(b => !sure.get(s).has(b))) doubt.add(s);
  }
  const wrong = uses.filter(u => new Set(u.switches.flatMap(s => bits.get(s))).size !== u.bits.size).map(u => u.where);
  return { bits, doubt, wrong };
}

function main([out, ...sets]) {
  if (!out || !sets.length) { console.error('usage: ana-dcmpips.mjs out.json part:dir [part:dir …]'); process.exit(2); }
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
  const { bits, doubt, wrong } = solveSwitches(uses), at = new Map();   // at: switch -> the tile types it was seen in
  for (const u of uses) for (const s of u.switches) (at.get(s) || at.set(s, new Set()).get(s)).add(u.type);
  const known = [], fresh = {}, none = new Set();
  let same = 0, count = 0;
  for (const [s, ts] of at) for (const t of ts) {
    const have = featureBits(types[t], s), l = bits.get(s).slice().sort();
    if (doubt.has(s)) continue;
    if (!have && !l.length) none.add(s);
    else if (!have) { ((fresh[t] ||= { features: {} }).features)[s] = l; count++; }
    else if ([...have].map(String).sort().join() === l.join()) same++;
    else known.push(`${t} ${s}: ${l.join(' ')}, the database ${have.join(' ')}`);
  }
  console.log(`${designs} designs, ${uses.length} DCM tiles: ${same} known switches with their bits, ${known.length} not; ${count} new ones; ${none.size} left out, no bit seen; ${doubt.size} in doubt, left out; ${wrong.length} tiles not explained; ${stray.length} differences elsewhere`);
  for (const [what, l] of [['not as known', known], ['no bit', [...none]], ['in doubt', [...doubt]], ['not explained', wrong], ['elsewhere', stray]]) if (l.length) console.error(`${what}: ${l.slice(0, 5).join('; ')}`);
  if (known.length || wrong.length || stray.length) process.exit(1);
  fs.writeFileSync(out, `${JSON.stringify({ types: fresh }, null, 1)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
