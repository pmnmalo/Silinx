// The pads' settings together, from gen-iob6.mjs --pairs' bitstreams (#10865, #10866): each pad's bits after its first
// output bit, by its settings, the same on every pad or said; compared with the bitstream writer's (fpga/s6/bitgen.js
// predictIob). bitgen writes a .bit even when it has no programming for a pad's drive in its bank ("Could not find
// programming information …", "This is an illegal condition"): the pads its .blog names, and those of the banks it
// names for the drive, are left out and listed as ISE's refusals.
//   node research/s6/ana-iob-pairs6.mjs <dir with .xdl, .bit and .blog> …
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXdl } from '../../src/xdl.js';
import { readBit6, bitFormat6, emptyFdri } from '../../src/fpga/s6/bitstream.js';
import { loadBitDbS6 } from '../../src/fpga/s6/bitdb-node.js';
import { padBit, predictIob } from '../../src/fpga/s6/bitgen.js';
import { s6Sites } from '../../src/fpga/s6/sites.js';
import { s6Device } from '../../../../test/s6-lib.mjs';
import { bitsOf } from './ana-iob6.mjs';

/** The bits read of a pad, after its first output bit (64: the next pad's are 64 further). */
const OFFSETS = Array.from({ length: 64 }, (_, i) => i - 15);

/** What a .blog refuses: Set of '<standard> <mA> <bank>'. */
export function refusedDrives(blog) {
  return new Set([...blog.matchAll(/^ERROR:Bitgen - Could not find\s+programming\s+information\s+for\s+I\/O\s+standard\s+(\w+)\s+drive=(\d+),[^.]*?bank\s+(\d)/gm)].map(m => `${m[1]} ${m[2]} ${m[3]}`));
}

/** A pad's settings in a line: 'out LVCMOS33 8 SLOW PULLUP', 'in LVCMOS25'. */
export function settingsOf(cfg) {
  const c = Object.fromEntries(cfg.map(x => [x.attr, x.value])), inb = c.ISTANDARD !== undefined, pull = c.PULLTYPE && c.PULLTYPE !== '#OFF' ? ` ${c.PULLTYPE}` : '';
  if (c.OUSED !== '0') return `in ${c.ISTANDARD}${pull}`;
  return `${inb ? 'inout' : c.TUSED === '0' ? 'tri' : 'out'} ${c.OSTANDARD} ${c.DRIVEATTRBOX} ${c.SLEW}${pull}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const of = new Map(), refused = new Map(), wrong = new Map();
  for (const dir of process.argv.slice(2)) for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.bit')).sort()) {
    const base = path.join(dir, f.slice(0, -4)), design = parseXdl(fs.readFileSync(`${base}.xdl`, 'utf8'));
    const part = design.part.replace(/^(xc6slx\d+)-?([a-z]+\d+)(-\d)?$/, '$1$2-3'), db = loadBitDbS6(part), banks = s6Sites(s6Device(part).device).pads;
    const bits = bitsOf(readBit6(fs.readFileSync(`${base}.bit`)).fdri, emptyFdri(bitFormat6(part))), no = refusedDrives(fs.readFileSync(`${base}.blog`, 'utf8'));
    for (const inst of design.insts) {
      const pad = db.iob.pads[inst.site], bank = banks.get(inst.site).bank, what = settingsOf(inst.cfg), [, std, mA] = what.split(' ');
      if (no.has(`${std} ${mA} ${bank}`)) { const k = `${std} ${mA} mA`; refused.set(k, (refused.get(k) ?? new Set()).add(bank)); continue; }
      const got = OFFSETS.filter(o => bits.has(padBit(pad, o))).join(' '), by = of.get(what) ?? of.set(what, new Map()).get(what);
      by.set(got, (by.get(got) ?? 0) + 1);
      const p = predictIob(pad, inst.cfg, { routed: false }), ours = OFFSETS.filter(o => p.bits.has(padBit(pad, o))).join(' ');
      if (ours !== got || p.unknown.length) wrong.set(what, `${ours}${p.unknown.length ? ` (${p.unknown})` : ''}`);
    }
  }
  for (const [what, by] of [...of].sort()) for (const [bits, n] of by) console.log(`${what}: ${bits}  (${n} pads)${wrong.has(what) ? `  Silinx: ${wrong.get(what)}` : ''}`);
  console.log(`refused by bitgen: ${[...refused].map(([k, b]) => `${k} in banks ${[...b].sort().join(', ')}`).join('; ') || 'none'}`);
  console.log(`${of.size} settings, ${[...of.values()].filter(b => b.size > 1).length} not the same on every pad, ${wrong.size} not as Silinx's`);
}
