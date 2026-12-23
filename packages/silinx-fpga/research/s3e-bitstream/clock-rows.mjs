// The bit of every horizontal clock row (GCLKH) of a die, measured (#10099): gen-layout.mjs needs it, and a wrong one
// leaves part of the die without its clock with no error from bitgen. From the designs of gen-clock.mjs (every global
// line through every clock row of every column, the switches removed by codewords) as ISE's bitgen writes them. A row's
// switches set one bit each, in the frames of its column, in the I/O rows at the top or bottom of the frame, the same bit
// in every column: the bit is the one that every switch of the row shares among those of its column that change with its
// codeword. The columns' frames are the chip map's (decode-map.mjs); no layout is needed.
//   node clock-rows.mjs dir map.json > clock-rows.json      (dir: key.json, BASE.bit, V*.bit; { rows: { Y: bit } })
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBit, diffFrames } from '../../src/fpga/bitstream.js';

/** The clock rows' bits: { rows: { Y: bit }, switches: { Y: how many showed it }, bad: [what is wrong] }. key: gen-clock's
 *  key.json; base, variants: the frame data (readBit().frames); FW: a frame's words; colFrame: the chip map's lutF.colFrame. */
export function clockRows(key, base, variants, FW, colFrame) {
  const FB = FW * 32, vs = new Map();
  variants.forEach((f, v) => {
    for (const x of diffFrames(base, f, FW)) {
      if (x.bit >= 80 && x.bit < FB - 80) continue;
      const k = `${x.frame},${x.bit}`;
      vs.set(k, [...(vs.get(k) || []), v]);
    }
  });
  const byCode = new Map();   // codeword -> the bits [frame, bit] of the I/O rows that change with it
  for (const [k, l] of vs) { const c = l.join(','); if (!byCode.has(c)) byCode.set(c, []); byCode.get(c).push(k.split(',').map(Number)); }
  const seen = new Map();   // Y -> [the candidates of each switch]
  for (const [tile, ps] of Object.entries(key.tiles)) {
    const m = /^GCLKH_X(\d+)Y(\d+)$/.exec(tile);
    if (!m) continue;
    const y = +m[2], first = colFrame[2 * (m[1] - 1)];   // (a CLB column: 19 frames from its even slices' LUTs)
    if (!seen.has(y)) seen.set(y, []);
    for (const p of ps) seen.get(y).push(new Set((byCode.get(p.code.join(',')) || []).filter(([f]) => f >= first && f < first + 19).map(([, b]) => b)));
  }
  const rows = {}, switches = {}, bad = [];
  for (const [y, l] of [...seen].sort((a, b) => a[0] - b[0])) {
    const common = [...l[0]].filter(b => l.every(s => s.has(b)));
    switches[y] = l.length;
    if (common.length === 1) rows[y] = common[0];
    else bad.push(`row Y${y}: ${common.length ? `bits ${common.join(', ')}` : 'no bit'} common to its ${l.length} switches`);
  }
  if (!seen.size) bad.push('no clock row in the designs');
  const twice = Object.values(rows).filter((b, i, a) => a.indexOf(b) !== i);
  if (twice.length) bad.push(`two rows on bit ${twice.join(', ')}`);
  return { rows, switches, bad };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, map] = process.argv.slice(2);
  const key = JSON.parse(fs.readFileSync(`${dir}/key.json`, 'utf8'));
  const rd = n => readBit(fs.readFileSync(`${dir}/${n}.bit`));
  const base = rd('BASE');
  const r = clockRows(key, base.frames, Array.from({ length: key.L }, (_, v) => rd(`V${String(v).padStart(2, '0')}`).frames), base.frameWords, JSON.parse(fs.readFileSync(map, 'utf8')).lutF.colFrame);
  for (const [y, b] of Object.entries(r.rows)) console.error(`clock row Y${y}: bit ${b} (${r.switches[y]} switches)`);
  for (const b of r.bad) console.error(b);
  if (r.bad.length) process.exit(1);
  console.log(JSON.stringify({ rows: r.rows }));
}
