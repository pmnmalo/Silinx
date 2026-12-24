// The pads' registers, input delays and bidirectional settings of a die from gen-ioregs.mjs's designs and ISE's bitstreams of
// them (#10099): of each pad's candidates (predict-pads.mjs --registers) the one its bits agree with, then every design
// written with them and compared with ISE's whole bitstream. A pad with a difference on any bit it may touch is refused, none
// of its settings taken, and listed to be measured; a difference that no refused pad explains refuses everything.
//   PART=… node solve-ioregs.mjs dir predicted.json solved.json      (dir: R000.xdl, R000.bit…; exit 1: nothing taken)
import fs from 'node:fs';
import path from 'node:path';
import { PART, splitPart, readDbFiles, loadDb } from './db.mjs';
import { designFeatures, frameData } from '../../src/fpga/bitgen.js';
import { readBit, diffFrames, getBit } from '../../src/fpga/bitstream.js';
import { parseXdl } from '../../src/xdl.js';

const [dir, file, out] = process.argv.slice(2);
const { device, pkg } = splitPart(PART), have = readDbFiles(device, { pkg }).padFeatures, db = loadDb();
const { padFeatures, candidates = {} } = JSON.parse(fs.readFileSync(file, 'utf8'));
const clean = b => b.replace('!', '');
const envs = {}, may = {};   // pad -> its possible settings; the bits it may touch
for (const pad of Object.keys(have)) {
  envs[pad] = (candidates[pad] || [{}]).map(c => ({ ...have[pad], ...padFeatures[pad], ...c }));
  may[pad] = new Set(envs[pad].flatMap(e => Object.values(e).flat().map(clean)));
}
const designs = fs.readdirSync(dir).filter(f => f.endsWith('.xdl')).sort().map(f => {
  const design = parseXdl(fs.readFileSync(path.join(dir, f), 'utf8')), uses = new Map();
  for (const { tile, feature } of designFeatures(design, db).feats) if (tile[0] === '@') (uses.get(tile.slice(1)) || uses.set(tile.slice(1), []).get(tile.slice(1))).push(feature);
  return { f, design, uses, ise: readBit(fs.readFileSync(path.join(dir, f.replace(/xdl$/, 'bit')))).frames };
});
// each pad's candidate: the fewest bits against ISE's, first on the bits no other pad of the design may touch, then on all
// of its own with the other pads as chosen. Two that write the same bits in every design are one.
const bitsOf = (e, u) => { const all = u.flatMap(f => e[f] || ['none']); return { on: new Set(all.filter(b => b[0] !== '!' && b !== 'none')), off: new Set(all.filter(b => b[0] === '!').map(clean)), none: all.includes('none') }; };
const isOn = (ise, b) => { const [frame, bit] = b.split(',').map(Number); return getBit(ise, db.format.frameWords, frame, bit) === 1; };
const chosen = Object.fromEntries(Object.entries(envs).map(([p, l]) => [p, l[0]])), several = Object.keys(envs).filter(p => envs[p].length > 1);
let unsure = [];
for (let pass = 0; pass < 4; pass++) {
  unsure = [];
  for (const pad of several) {
    const l = envs[pad], wrong = l.map(() => 0), writes = l.map(() => []);
    for (const { uses, ise } of designs) {
      const u = uses.get(pad);
      if (!u) continue;
      const near = [...uses.keys()].filter(q => q !== pad && [...may[q]].some(b => may[pad].has(b)));
      const look = pass ? [...may[pad]] : [...may[pad]].filter(b => !near.some(q => may[q].has(b)));
      const rest = pass ? near.map(q => bitsOf(chosen[q], uses.get(q))) : [];
      l.forEach((e, k) => {
        const w = bitsOf(e, u);
        writes[k].push([...w.on].filter(b => !w.off.has(b)).sort().join(' '), [...w.off].sort().join(' '));
        if (w.none) wrong[k]++;
        for (const b of look) if (isOn(ise, b) !== ((w.on.has(b) || rest.some(r => r.on.has(b))) && !w.off.has(b) && !rest.some(r => r.off.has(b)))) wrong[k]++;
      });
    }
    const least = Math.min(...wrong), best = l.map((_, k) => k).filter(k => wrong[k] === least);
    chosen[pad] = l[best[0]];
    if (new Set(best.map(k => writes[k].join('|'))).size > 1) unsure.push(pad);
  }
}
db.padFeats = chosen;
const refused = new Set(), stray = [];
let same = 0;
for (const { f, design, uses, ise } of designs) {
  const { frames, unknown } = frameData(design, db), diff = diffFrames(frames, ise);
  if (!diff.length && !unknown.length) { same++; continue; }
  for (const u of unknown) if (u.tile[0] === '@') refused.add(u.tile.slice(1)); else stray.push(`${f} ${u.tile} ${u.feature}`);
  for (const { frame, bit } of diff) {
    const whose = [...uses.keys()].filter(p => may[p].has(`${frame},${bit}`));
    if (whose.length) whose.forEach(p => refused.add(p)); else stray.push(`${f} ${frame},${bit}`);
  }
}
const taken = Object.fromEntries(Object.keys(padFeatures).filter(p => !refused.has(p)).map(p => [p, Object.fromEntries(Object.entries(chosen[p]).filter(([f]) => !have[p][f]))]));
console.log(`${same} of ${designs.length} designs byte-identical; ${Object.keys(taken).length} pads taken, ${refused.size} refused${refused.size ? ` (${[...refused].sort().join(' ')})` : ''}${unsure.length ? `; the designs do not tell the candidates of ${unsure.join(' ')} apart` : ''}`);
if (stray.length) { console.error(`${stray.length} differences no pad explains (${stray.slice(0, 5).join('; ')}): nothing taken`); process.exit(1); }
fs.writeFileSync(out, JSON.stringify({ padFeatures: taken, refused: [...refused].sort() }));
