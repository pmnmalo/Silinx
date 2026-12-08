// @silinx/xc16's C library oracle (#7816): an oracle-libc program's results, the text it writes to out[] (0x1000) before
// LATA 0xa5, run in the PIC24 emulator; and two texts' cases ('|' between them) compared.

const LATA = 0x0666, OUT = 0x1000, SIZE = 2048;

/** The program's text (its cases, '|' after each), or null if it never finishes (5 s). */
export function text(hex, Pic24Node) {
  const node = new Pic24Node({ hex });
  for (let ms = 50; ms <= 5000 && (node.mcu.get(LATA) & 0xff) !== 0xa5; ms += 50) node.run(ms * 1e9, []);
  if ((node.mcu.get(LATA) & 0xff) !== 0xa5) return null;
  let s = '';
  for (let a = OUT; a < OUT + SIZE; a += 2) { const w = node.mcu.get(a); s += String.fromCharCode(w & 0xff, w >> 8); }
  return s.slice(0, s.indexOf('\0') < 0 ? SIZE : s.indexOf('\0'));
}

/** The cases where two texts differ: { index: [one's, the other's] } (and count if they have not as many). */
export function compare(a, b) {
  const x = a.split('|'), y = b.split('|'), diff = {};
  if (x.length !== y.length) diff.count = [x.length, y.length];
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) diff[i] = [x[i], y[i]];
  return diff;
}
