// silinx-pic24 - XC16's Intel HEX (#5480): the program words its records (ihex.js) hold. In it a program address is
// twice its byte address over two: each instruction word takes four bytes, its low, middle and high bytes and a
// phantom 0, so the HEX's byte address is the program address * 2.

import { FLASH_END, ERASED } from './device.js';
import { hexBytes } from './ihex.js';

/** The HEX's program words: { program (the flash's words, erased where it has none), config (the words at or above
 *  0x800000 by address), words (how many it set), warnings }. Throws on a malformed record. flashEnd: the flash's last word's
 *  address (the PIC24FJ1024GB610's; a dsPIC33's its own, #5506). */
export function parseHex(text, flashEnd = FLASH_END) {
  const bytes = hexBytes(text);
  // the bytes by word: four HEX bytes a program word (the fourth, the phantom byte, ignored)
  const program = new Uint32Array((flashEnd >> 1) + 1).fill(ERASED), config = new Map(), warnings = [];
  const seen = new Map();
  for (const [a, b] of bytes) {
    const word = Math.floor(a / 4), k = a % 4;
    if (k === 3) continue;
    seen.set(word, ((seen.get(word) ?? ERASED) & ~(0xff << (8 * k))) | (b << (8 * k)));
  }
  let outside = 0;
  for (const [word, v] of seen) {
    const addr = word * 2;
    if (addr <= flashEnd) program[word] = v >>> 0;
    else if (addr >= 0x800000) config.set(addr, v >>> 0);
    else outside++;
  }
  if (outside) warnings.push(`${outside} program word(s) beyond the flash's end (0x${flashEnd.toString(16).toUpperCase()}) ignored`);
  return { program, config, words: seen.size, warnings };
}

/** Program words written as XC16's Intel HEX (four bytes a word, 16 a record), from program address `base`. */
export function writeHex(words, base = 0) {
  const lines = [], h2 = (v) => v.toString(16).toUpperCase().padStart(2, '0');
  let upper = -1;
  const bytes = [];
  for (let i = 0; i < words.length; i++) { const w = words[i]; bytes.push(w & 0xff, (w >> 8) & 0xff, (w >> 16) & 0xff, 0); }
  const start = base * 2;
  for (let i = 0, n; i < bytes.length; i += n) {
    const a = start + i;
    if (Math.floor(a / 0x10000) !== upper) {
      upper = Math.floor(a / 0x10000);
      const r = [2, 0, 0, 4, (upper >> 8) & 0xff, upper & 0xff];
      lines.push(`:${r.map(h2).join('')}${h2(-r.reduce((x, y) => x + y, 0) & 0xff)}`);
    }
    n = Math.min(16, 0x10000 - (a & 0xffff));   // (a record within its 64K page)
    const chunk = bytes.slice(i, i + n), r = [chunk.length, (a >> 8) & 0xff, a & 0xff, 0, ...chunk];
    lines.push(`:${r.map(h2).join('')}${h2(-r.reduce((x, y) => x + y, 0) & 0xff)}`);
  }
  return `${[...lines, ':00000001FF'].join('\n')}\n`;
}
