// silinx-cortexm - the RP2350's double-precision coprocessor, the DCP (CP4, and CP5: the Non-secure instance as the Secure
// code sees it; #7038, #11444; the RP2350 datasheet's 3.6.2, the instructions' encodings those of the Pico SDK's
// hardware/dcp_instr.inc.S). Two unpacked values, X and Y (a 64-bit mantissa in Q62, a 14-bit exponent, four flags: sign,
// zero, infinity, NaN), and a status of nine bits (the operands' alignment, how they compare, "engaged"); a program runs the
// SDK's canned sequences of its instructions (dcp_canned.inc.S), its multiplications the core's own UMULL, and gets IEEE
// 754's result to nearest even, denormals flushed to zero. Every instruction of the datasheet's Tables 114 to 116 is here, a
// cycle each; an encoding of none is said, an undefined instruction's UsageFault.
// Not in the datasheet, so chosen here: the exponent kept with a double's bias; the words of WEFD / REFD (save and restore
// agree); the first approximations of 1/y and 1/sqrt(x) (a program sees them only in ddiv_fast's and sqrt_fast's last bit);
// RXVD's VERSION, 0; the NaN made, 0x7FF80000_00000000 (0x7FC00000), and a NaN to an integer, 0; a special value's result
// worked out where the operands are combined, not where it is read, the same for every canned sequence.
const h4 = (v) => v.toString(16).toUpperCase().padStart(4, '0');

const SIGN = 8, ZERO = 4, INF = 2, NAN = 1;   // the flags, as RXVD gives them in N, Z, C, V
const LESS = 0, EQUAL = 1, GREATER = 2;       // |X| against |Y|
const BIAS = 1023, TWO32 = 4294967296;
const K = 2 ** 52 + 2 ** 32;                  // Y in the conversions of integers: an integer added to it has its units at bit 10
const K_HI = 0x40000400, K_EXP = BIAS + 52;

// the first approximations, by the mantissa's top bits: 2^61 / y (y in Q30, 1 to 2) and 2^31 / sqrt(x) (x 1 to 4)
const RECIP = Uint32Array.from({ length: 256 }, (_, i) => Math.round(2 ** 31 / ((256.5 + i) / 256)));
// (the first one low, its interval's end: the sequence then multiplies by it refined as a signed number, which 2^31 is not)
const RSQRT = Uint32Array.from({ length: 512 }, (_, i) => (i < 128 ? 0x7fffffff : Math.round(2 ** 31 / Math.sqrt((i === 128 ? 129 : i + 0.5) / 128))));

/** A DCP's state (the Secure or the Non-secure instance's): INIT's, all 0. */
export class DcpState {
  constructor() { this.init(); }
  init() { this.xh = this.xl = this.yh = this.yl = 0; this.xe = this.ye = 0; this.xf = this.yf = 0; this.shift = 0; this.cmp = LESS; this.engaged = 0; }

  // ---- operands written
  /** A double unpacked: [mantissa's high word, low word, exponent, flags]. */
  static double(lo, hi) {
    const e = (hi >>> 20) & 0x7ff, frac = ((hi & 0xfffff) | lo) !== 0, sign = hi >>> 31 ? SIGN : 0;
    return [(0x40000000 | ((hi & 0xfffff) << 10) | (lo >>> 22)) >>> 0, (lo << 10) >>> 0, e, sign | (e === 0 ? ZERO : e === 0x7ff ? (frac ? NAN : INF) : 0)];
  }
  static single(v) {
    const e = (v >>> 23) & 0xff, sign = v >>> 31 ? SIGN : 0;
    return [(0x40000000 | ((v & 0x7fffff) << 7)) >>> 0, 0, e === 0 ? 0 : e === 0xff ? 0x7ff : e - 127 + BIAS, sign | (e === 0 ? ZERO : e === 0xff ? (v & 0x7fffff ? NAN : INF) : 0)];
  }
  x([h, l, e, f]) { this.xh = h; this.xl = l; this.xe = e; this.xf = f; }
  y([h, l, e, f]) { this.yh = h; this.yl = l; this.ye = e; this.yf = f; }
  yK() { this.yh = K_HI; this.yl = 0; this.ye = K_EXP; this.yf = 0; }
  /** WXIC, WXUC: X an integer + 2^52 + 2^32. */
  integer(v) {
    const n = v + K, hi = Math.floor(n / TWO32), lo = n >>> 0;   // (2^52 to 2^53: its leading 1 is bit 52)
    this.xh = ((hi << 10) | (lo >>> 22)) >>> 0; this.xl = (lo << 10) >>> 0; this.xe = K_EXP; this.xf = 0; this.yK();
  }

  // ---- the operations
  /** ADD0: how |X| and |Y| compare, and the smaller one's shift. */
  compare() {
    const rank = (f) => (f & ZERO ? 0 : f & (INF | NAN) ? 2 : 1), a = rank(this.xf), b = rank(this.yf);
    this.shift = Math.min(63, Math.abs(this.xe - this.ye));
    const d = a - b || (a === 1 ? this.xe - this.ye || this.xh - this.yh || this.xl - this.yl : 0);
    this.cmp = d > 0 ? GREATER : d === 0 ? EQUAL : LESS;
  }
  /** ADD1, SUB1: X = X + Y, X - Y: the smaller one aligned, what it loses kept in its bit 0. */
  add(negate) {
    const sx = this.xf & SIGN, sy = (this.yf & SIGN) ^ negate, any = this.xf | this.yf;
    if (any & NAN || (this.xf & this.yf & INF && sx !== sy)) { this.xf = NAN; return; }
    if (any & INF) { this.xf = INF | (this.xf & INF ? sx : sy); return; }
    if (this.xf & this.yf & ZERO) { this.xf = ZERO | (sx & sy); return; }
    if (this.yf & ZERO) return;
    if (this.xf & ZERO) { this.x([this.yh, this.yl, this.ye, sy]); return; }
    const less = this.cmp === LESS;
    let [ah, al, bh, bl] = less ? [this.yh, this.yl, this.xh, this.xl] : [this.xh, this.xl, this.yh, this.yl];
    [bh, bl] = shiftRight(bh, bl, this.shift);
    if (sx === sy) { const l = al + bl; this.xl = l >>> 0; this.xh = (ah + bh + (l >= TWO32 ? 1 : 0)) >>> 0; }
    else { this.xl = (al - bl) >>> 0; this.xh = (ah - bh - (al < bl ? 1 : 0)) >>> 0; }
    if (less) this.xe = this.ye;
    this.xf = (this.xh | this.xl) === 0 ? ZERO : less ? sy : sx;   // (x - x: +0)
  }
  /** WXMO, WXFM (divide false), WXDD, WXFD: the result's mantissa written, `up` its exponent's offset; its sign and flags. */
  combine(lo, hi, divide, up) {
    this.xh = hi >>> 0; this.xl = lo >>> 0;
    this.xe = (divide ? this.xe - this.ye + BIAS : this.xe + this.ye - BIAS) + up;
    const sign = (this.xf ^ this.yf) & SIGN, x = this.xf, y = this.yf;
    if ((x | y) & NAN) this.xf = NAN;
    else if (divide) this.xf = (x & y & (ZERO | INF)) ? NAN : sign | (x & INF || y & ZERO ? INF : x & ZERO || y & INF ? ZERO : 0);
    else this.xf = (x & ZERO && y & INF) || (x & INF && y & ZERO) ? NAN : sign | ((x | y) & INF ? INF : (x | y) & ZERO);
  }
  /** SQR0: the exponent halved, the mantissa of an odd one doubled (1 to 4). */
  sqrt0() {
    const e = this.xe - BIAS;
    if (e & 1) { this.xh = ((this.xh << 1) | (this.xl >>> 31)) >>> 0; this.xl = (this.xl << 1) >>> 0; }
    this.xe = (e >> 1) + BIAS;
  }
  /** WXDQ, WXFQ: the root's mantissa written. */
  root(lo, hi, up) {
    this.xh = hi >>> 0; this.xl = lo >>> 0; this.xe += up;
    if (this.xf & NAN || (this.xf & SIGN && !(this.xf & ZERO))) this.xf = NAN;
  }
  /** NORM: the leading 1 brought to bit 62. */
  normalise() {
    if (this.xf & (ZERO | INF | NAN)) return false;
    if ((this.xh | this.xl) === 0) { this.xf |= ZERO; return false; }
    if (this.xh >>> 31) { [this.xh, this.xl] = shiftRight(this.xh, this.xl, 1); this.xe++; return true; }
    const n = (this.xh ? Math.clz32(this.xh) : 32 + Math.clz32(this.xl)) - 1;
    if (n >= 32) { this.xh = (this.xl << (n - 32)) >>> 0; this.xl = 0; }
    else if (n > 0) { this.xh = ((this.xh << n) | (this.xl >>> (32 - n))) >>> 0; this.xl = (this.xl << n) >>> 0; }
    this.xe -= n;
    return true;
  }
  /** The mantissa's low `n` bits (1 to 62) rounded off: to nearest even, or down, or up (away from 0). */
  round(n, how) {
    const bit = (k) => (k >= 32 ? this.xh >>> (k - 32) : this.xl >>> k) & 1;
    const any = (k) => (k >= 32 ? this.xl !== 0 || (k > 32 && (this.xh << (64 - k)) !== 0) : k > 0 && (this.xl << (32 - k)) !== 0);   // (of the low k bits)
    const up = how === 'even' ? bit(n - 1) && (any(n - 1) || bit(n)) : how === 'up' && any(n);
    if (n >= 32) { this.xl = 0; this.xh = ((this.xh >>> (n - 32)) << (n - 32)) >>> 0; } else this.xl = ((this.xl >>> n) << n) >>> 0;
    if (!up) return;
    if (n >= 32) this.xh += 2 ** (n - 32);
    else { this.xl += 2 ** n; if (this.xl === TWO32) { this.xl = 0; this.xh++; } }
    if (this.xh >= 0x80000000) { this.xh = 0x40000000; this.xe++; }   // (1.11…1 up to 10.0)
  }
  /** NRDF, NRDD: normalised, rounded, past its range an infinity or 0 (denormals too). */
  result(single) {
    if (!this.normalise()) return;
    this.round(single ? 39 : 10, 'even');
    const e = single ? this.xe - BIAS + 127 : this.xe, sign = this.xf & SIGN;
    if (e >= (single ? 0xff : 0x7ff)) this.xf = sign | INF;
    else if (e <= 0) this.xf = sign | ZERO;
  }
  /** NTDC, NRDC: a value + 2^52 + 2^32 rounded at its units: towards 0 (the value's 0: up, below 2^52 + 2^32) or to nearest. */
  toUnits(truncate) {
    const below = this.xe < this.ye || (this.xe === this.ye && (this.xh < this.yh || (this.xh === this.yh && this.xl < this.yl)));
    if (!this.normalise()) return;
    const n = K_EXP + 10 - this.xe;
    if (n > 0 && n < 63) this.round(n, truncate ? (below ? 'up' : 'down') : 'even');
  }

  // ---- results read
  /** RDIC, RDUC: the integer, held at its type's limits. */
  toInteger(min, max) {
    const { xf } = this, sign = xf & SIGN ? -1 : 1;
    if (xf & NAN) return 0;
    const v = xf & INF ? sign * Infinity : xf & ZERO ? -K : sign * (this.xh * TWO32 + this.xl) * 2 ** (this.xe - BIAS - 62) - K;
    return (v < min ? min : v > max ? max : v) >>> 0;
  }
  single() {
    const { xf } = this;
    if (xf & NAN) return 0x7fc00000;
    const s = xf & SIGN ? 0x80000000 : 0;
    return (s | (xf & INF ? 0x7f800000 : xf & ZERO ? 0 : (((this.xe - BIAS + 127) & 0xff) << 23) | ((this.xh >>> 7) & 0x7fffff))) >>> 0;
  }
  /** [low word, high word] */
  double() {
    const { xf } = this;
    if (xf & NAN) return [0, 0x7ff80000];
    const s = xf & SIGN ? 0x80000000 : 0;
    if (xf & (INF | ZERO)) return [0, (s | (xf & INF ? 0x7ff00000 : 0)) >>> 0];
    return [((this.xl >>> 10) | (this.xh << 22)) >>> 0, (s | ((this.xe & 0x7ff) << 20) | ((this.xh >>> 10) & 0xfffff)) >>> 0];
  }
  /** RCMP: engaged in N, X = Y in Z, X >= Y in C, unordered in V. */
  compared() {
    const n = this.engaged ? 0x80000000 : 0, { xf, yf } = this;
    if ((xf | yf) & NAN) return (n | 0x10000000) >>> 0;
    const sx = xf & SIGN, sy = yf & SIGN;
    const c = xf & yf & ZERO ? EQUAL : sx !== sy ? (sx ? LESS : GREATER) : sx && this.cmp !== EQUAL ? GREATER - this.cmp : this.cmp;
    return (n | (c === EQUAL ? 0x60000000 : c === GREATER ? 0x20000000 : 0)) >>> 0;
  }
  /** xm, ym >> s, their low 64 bits */
  static shifted(h, l, s) { return s === 0 ? [l, h] : [((l >>> s) | (h << (32 - s))) >>> 0, h >>> s]; }
  status() {
    return [((this.xe & 0x3fff) | (this.xf << 14) | (this.shift << 18) | (this.cmp << 24) | (this.engaged << 26)) >>> 0, ((this.ye & 0x3fff) | (this.yf << 14)) >>> 0];
  }
  setStatus(a, b) {
    this.xe = (a << 18) >> 18; this.xf = (a >>> 14) & 15; this.shift = (a >>> 18) & 63; this.cmp = (a >>> 24) & 3; this.engaged = (a >>> 26) & 1;
    this.ye = (b << 18) >> 18; this.yf = (b >>> 14) & 15;
  }
}

/** A 64-bit value shifted right by n (0 to 63), what is lost kept in its bit 0. */
function shiftRight(h, l, n) {
  if (n === 0) return [h, l];
  if (n < 32) return [h >>> n, (((l >>> n) | (h << (32 - n))) | ((l << (32 - n)) !== 0 ? 1 : 0)) >>> 0];
  const m = n - 32, lost = l !== 0 || (m > 0 && (h << (32 - m)) !== 0);
  return [0, ((h >>> m) | (lost ? 1 : 0)) >>> 0];
}

// ---- the instructions, by their fields
/** MCRR p4, #op, lo, hi, c<m>: what it writes; false for none. All set "engaged" (but WEFD, which writes it). */
function write(d, op, m, lo, hi) {
  switch ((op << 4) | m) {
    case 0x00: d.xl = lo; d.xh = hi; break;                                                      // WXMD
    case 0x01: d.yl = lo; d.yh = hi; break;                                                      // WYMD
    case 0x02: d.setStatus(lo, hi); return true;                                                 // WEFD
    case 0x10: d.x(DcpState.double(lo, hi)); break;                                              // WXUP
    case 0x11: d.y(DcpState.double(lo, hi)); break;                                              // WYUP
    case 0x12: d.x(DcpState.single(lo)); d.y(DcpState.single(hi)); break;                        // WXYU
    case 0x20: d.xh = 0; d.xl = (lo | hi) !== 0 ? 1 : 0; break;                                  // WXMS
    case 0x30: d.combine((lo | (d.xl & 1)) >>> 0, hi, false, 2); break;                          // WXMO
    case 0x40: d.combine(lo, hi, true, 5); break;                                                // WXDD
    case 0x50: d.root(lo, hi, 2); break;                                                         // WXDQ
    case 0x60: d.integer(lo); break;                                                             // WXUC
    case 0x70: d.integer(lo | 0); break;                                                         // WXIC
    case 0x80: d.x(DcpState.double(lo, hi)); d.yK(); break;                                      // WXDC
    case 0x92: d.x(DcpState.single(lo)); d.yK(); break;                                          // WXFC
    case 0xa0: d.combine(lo, hi, false, 2); break;                                               // WXFM
    case 0xb0: d.combine(lo, hi, true, 1); break;                                                // WXFD
    case 0xc0: d.root(lo, hi, 1); break;                                                         // WXFQ
    default: return false;
  }
  d.engaged = 1;
  return true;
}
/** MRRC (MRRC2: `peek`) p4, #op, lo, hi, c<m>: [lo, hi], or null. A result read ends the sequence: "engaged" cleared. */
function readPair(d, op, m, peek) {
  const middle = (v) => { if (!peek) d.engaged = 1; return v; }, end = (v) => { if (!peek) d.engaged = 0; return v; };
  if (m === 4) return middle(DcpState.shifted(d.xh, d.xl, op));                                   // RXMS
  if (m === 5) return middle(DcpState.shifted(d.yh, d.yl, op));                                   // RYMS
  switch ((op << 4) | m) {
    case 0x08: return [d.xl, d.xh];                                                               // RXMD
    case 0x09: return end([d.yl, d.yh]);                                                          // RYMD
    case 0x0a: return d.status();                                                                 // REFD
    case 0x11: return middle([d.xh, d.yh]);                                                       // RXYH
    case 0x21: return middle([RECIP[(d.yh >>> 22) & 255], ((d.yh << 1) | (d.yl >>> 31)) >>> 0]);  // RYMR: 2^61 / y, y in Q31
    case 0x41: return middle([RSQRT[d.xh >>> 23], d.xh]);                                         // RXMQ
    case 0x10: case 0x30: case 0x50: case 0x70: case 0x90: case 0xb0: return end(d.double());     // RDDA, S, M, D, Q, G
    default: return null;
  }
}
/** MRC (MRC2: `peek`) p4, #0, Rt, c0, c<m>, #op2: its value, or null. */
function readOne(d, m, op2, peek) {
  let v;
  if (m === 0 && op2 === 0) v = d.xf * 0x10000000;                                                // RXVD: its flags, VERSION
  else if (m === 0 && op2 === 1) v = d.compared();                                                // RCMP
  else if (m === 2 && op2 <= 5) v = d.single();                                                   // RDFA, S, M, D, Q, G
  else if (m === 3 && op2 === 0) v = d.toInteger(-2147483648, 2147483647);                        // RDIC
  else if (m === 3 && op2 === 1) v = d.toInteger(0, 4294967295);                                  // RDUC
  else return null;
  if (!peek) d.engaged = 0;
  return v;
}
/** CDP p4, #op, c0, c0, c<m>, #op2: false for none. */
function operate(d, op, m, op2) {
  switch ((op << 8) | (m << 4) | op2) {
    case 0x000: d.init(); return true;                                                            // INIT
    case 0x010: d.compare(); break;                                                               // ADD0
    case 0x110: d.add(0); break;                                                                  // ADD1
    case 0x111: d.add(SIGN); break;                                                               // SUB1
    case 0x210: d.sqrt0(); break;                                                                 // SQR0
    case 0x820: d.normalise(); break;                                                             // NORM
    case 0x821: d.result(true); break;                                                            // NRDF
    case 0x801: d.result(false); break;                                                           // NRDD
    case 0x802: d.toUnits(true); break;                                                           // NTDC
    case 0x803: d.toUnits(false); break;                                                          // NRDC
    default: return false;
  }
  d.engaged = 1;
  return true;
}

/** CP4's instruction, or CP5's (exec32's coprocessor space), on that instance's state `d`: its cycles, or null (an
 *  undefined instruction). */
export function dcp(d, cpu, hw1, hw2) {
  const rt = hw2 >>> 12, m = hw2 & 15, peek = hw1 >= 0xfc00;
  if ((hw1 & 0xfff0) === 0xec40) {                                                                // MCRR
    if (write(d, (hw2 >>> 4) & 15, m, cpu.r[rt], cpu.r[hw1 & 15])) return 1;
  } else if ((hw1 & 0xeff0) === 0xec50) {                                                         // MRRC, MRRC2
    const v = readPair(d, (hw2 >>> 4) & 15, m, peek);
    if (v) { cpu.r[rt] = v[0]; cpu.r[hw1 & 15] = v[1]; return 1; }
  } else if ((hw1 & 0xefff) === 0xee10 && hw2 & 0x10) {                                           // MRC, MRC2
    const v = readOne(d, m, (hw2 >>> 5) & 7, peek);
    if (v !== null) {
      if (rt === 15) cpu.apsr = (cpu.apsr & 0x0fffffff) | (v & 0xf0000000); else cpu.r[rt] = v;
      return 1;
    }
  } else if ((hw1 & 0xff0f) === 0xee00 && (hw2 & 0xf010) === 0) {                                 // CDP
    if (operate(d, (hw1 >>> 4) & 15, m, (hw2 >>> 5) & 7)) return 1;
  }
  cpu.say(`the double-precision coprocessor's (DCP, CP${(hw2 >>> 8) & 15}) instruction 0x${h4(hw1)} 0x${h4(hw2)} does not exist`, `dcp-${hw1}-${hw2}`);
  return null;
}
