// silinx-pic24 - the dsPIC's address generation (#5506, DS70000157 4.1; the dsPIC33E's data memory in its family
// reference manual): modulo addressing in the X and Y data spaces, and the bit-reversed addressing of X's writes. A CPU has one
// (cpu.agu) only while MODCON or XBREV turns one of them on: a PIC24, and a dsPIC with neither, pays nothing for them.

const MODCONW = 0x46 >> 1, XMODSRTW = 0x48 >> 1, XBREVW = 0x50 >> 1;
const NONE = -1;

// a word address's 15 bits in the reverse order
function reversed(v) {
  let r = 0;
  for (let i = 0; i < 15; i++) if (v & (1 << i)) r |= 0x4000 >> i;
  return r;
}

class Agu {
  constructor(cpu, { xw, yw, bw }) {
    const m = cpu.mem;
    Object.assign(this, { xw, yw, bw });
    this.xs = m[XMODSRTW]; this.xe = m[XMODSRTW + 1];
    this.ys = m[XMODSRTW + 2]; this.ye = m[XMODSRTW + 3];
    this.xb = reversed(m[XBREVW] & 0x7fff);
  }

  /** Whether the pointer Wn's step is modulo or bit-reversed addressing's. */
  owns(n, dest) { return n === this.xw || (dest && n === this.bw); }

  /** X's address a + d by the pointer Wn: past its buffer's end (d up) or below its start (d down), round it. */
  x(n, a, d) { return n === this.xw ? around(a, d, this.xs, this.xe) : (a + d) & 0xffff; }
  y(n, a, d) { return n === this.yw ? around(a, d, this.ys, this.ye) : (a + d) & 0xffff; }

  /** An instruction's pointer Wn stepped by d from a: a destination's by a word up ([Wn++], [++Wn]) in the bit-reversed
   *  order when it is that pointer (XBREV's modifier added with its carries to the right, the step and modulo left
   *  out; the address's bit 0 always clear). */
  step(n, a, d, dest) {
    if (dest && n === this.bw && d === 2) return reversed((reversed(a >> 1) + this.xb) & 0x7fff) << 1;
    return this.x(n, a, d);
  }
}

function around(a, d, start, end) {
  const v = a + d, length = end + 1 - start;
  if (d > 0 && v > end) return (v - length) & 0xffff;
  if (d < 0 && v < start) return (v + length) & 0xffff;
  return v & 0xffff;
}

/** The address generation MODCON and XBREV ask for, or null when they ask for none. */
export function aguOf(cpu) {
  const mod = cpu.mem[MODCONW];
  const pick = (on, w) => (on && w !== 15 ? w : NONE);
  const xw = pick(mod & 0x8000, mod & 15), yw = pick(mod & 0x4000, (mod >> 4) & 15), bw = pick(cpu.mem[XBREVW] & 0x8000, (mod >> 8) & 15);
  return xw < 0 && yw < 0 && bw < 0 ? null : new Agu(cpu, { xw, yw, bw });
}

