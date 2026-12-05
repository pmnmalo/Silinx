// The XC6SLX9's TQG144 (the EDGE Spartan 6, #7364): the same die as its CSG324, whose I/O sites differ only by their
// names (the package's pins; night 0: its frames word for word, every pad's bits those of the same site). The map of a
// package's pads to the measured package's, site by site, by the site's index in the two device descriptions:
// bitdb/s6/<device><package>-pads.json, which fpga/s6/bitdb.js reads to name the pads' databases (iob, the clock
// pads') by the package's pins.
//   node research/s6/package-pads6.mjs <part> <measured part>   (xc6slx9tqg144-3 xc6slx9csg324-3)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadDeviceCache } from '../../src/fpga/device-node.js';

/** { pads: { its pad: the measured package's pad of the same site } } for the bonded pads of a part (its sites the
 *  other's, site for site: the same die). Throws if a site other than an I/O's differs. */
export function packagePads(device, measured) {
  const a = device.sites(), b = measured.sites();
  if (a.length !== b.length) throw new Error(`not the same die: ${a.length} sites, ${b.length}`);
  const pads = {};
  a.forEach((s, i) => {
    const t = b[i];
    if (s.type !== t.type || s.tileName !== t.tileName) throw new Error(`site ${i}: ${s.name} (${s.type}, ${s.tileName}) is not ${t.name}'s`);
    if (!/^IOB[MS]?$/.test(s.type)) { if (s.name !== t.name) throw new Error(`site ${i}: ${s.name} is not ${t.name}`); return; }
    if (s.bonded === 1) pads[s.name] = t.name;
  });
  return { pads: Object.fromEntries(Object.entries(pads).sort(([x], [y]) => (x < y ? -1 : 1))) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [part, from] = process.argv.slice(2);
  if (!from) { console.error('usage: node research/s6/package-pads6.mjs <part> <measured part>'); process.exit(1); }
  const out = { part, measured: from, ...packagePads(loadDeviceCache(part), loadDeviceCache(from)) };
  const file = new URL(`../../bitdb/s6/${part.replace(/-\d$/, '')}-pads.json`, import.meta.url);
  fs.writeFileSync(file, `${JSON.stringify(out, null, 1)}\n`);
  console.log(`${fileURLToPath(file)}: ${Object.keys(out.pads).length} pads of ${part} named by ${from}'s`);
}
