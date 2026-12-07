// #5491: two .hex files compared by what they load (silinx-pic24's parseHex: the program words, the configuration
// words), not by their records' layout: "same", or the first differing addresses
//   usage: node hexcmp.mjs <silinx repo> <a.hex> <b.hex>
import { readFileSync } from 'node:fs';
const [repo, a, b] = process.argv.slice(2);
const { parseHex } = await import(`${repo}/packages/silinx-pic24/src/hex.js`);
const [x, y] = [a, b].map((f) => parseHex(readFileSync(f, 'utf8')));
const diffs = [];
const n = Math.max(x.program.length, y.program.length);
for (let i = 0; i < n && diffs.length < 5; i++) if ((x.program[i] ?? 0xffffff) !== (y.program[i] ?? 0xffffff)) diffs.push(`0x${(2 * i).toString(16)}: ${x.program[i]?.toString(16)} / ${y.program[i]?.toString(16)}`);
const cfg = (m) => JSON.stringify([...m.config].sort());
if (cfg(x) !== cfg(y)) diffs.push(`config ${cfg(x)} / ${cfg(y)}`);
console.log(diffs.length ? `DIFF ${diffs.join(', ')}` : `same (${x.program.filter((w) => w != null && w !== 0xffffff).length} words)`);
