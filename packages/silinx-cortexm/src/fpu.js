// silinx-cortexm - the Cortex-M4F's floating-point arithmetic (#6647, phase 3; FPv4-SP, single precision, the ARMv7-M
// ARM's A2.5): IEEE 754 binary32 values as their 32 bits, computed in JavaScript's double precision and rounded to
// single by FPSCR's rounding mode (nearest, towards +∞, -∞, zero: the double's exact result for +, -, ×, rounded once;
// ÷ and √ correctly rounded as double rounding to single from a double cannot err for them); FPSCR's cumulative flags
// (IOC, DZC, OFC, UFC, IXC, IDC); flush to zero (FZ: a denormal operand or result as zero); NaNs (a signalling one an
// invalid operation, quietened; the default NaN with DN); the conversions to and from integers, fixed point and half
// precision. The fused multiply-adds (VFMA…) are computed with their product exact and one rounding of the sum in
// double, then to single. The Cortex-M33's FPv5-SP adds (#7038) the rounding to an integral value in any mode (VRINT…,
// VCVTA…: to nearest with ties away from zero too) and IEEE 754-2008's maxNum and minNum (VMAXNM, VMINNM).

const IOC = 1, DZC = 2, OFC = 4, UFC = 8, IXC = 16, IDC = 128;
const DEFAULT_NAN = 0x7fc00000;
const buf = new ArrayBuffer(4), u32 = new Uint32Array(buf), f32 = new Float32Array(buf);
const MIN_NORMAL = 2 ** -126, MAX = 3.4028234663852886e38;

/** A float's bits (not a NaN's: those are made by bits). */
function bitsOf(f) { f32[0] = f; return u32[0]; }
/** The float of bits. */
function floatOf(b) { u32[0] = b; return f32[0]; }
const isNaNBits = (b) => (b & 0x7f800000) === 0x7f800000 && (b & 0x7fffff) !== 0;
const isSignalling = (b) => isNaNBits(b) && !(b & 0x400000);
const isDenormal = (b) => (b & 0x7f800000) === 0 && (b & 0x7fffff) !== 0;

/** The next float from f towards +∞ (up) or -∞. */
function step(f, up) {
  if (f === 0) return up ? 2 ** -149 : -(2 ** -149);
  const b = bitsOf(f);
  return floatOf(((f > 0) === up ? b + 1 : b - 1) >>> 0);
}

/** A double rounded to single under `mode` (0 nearest, 1 +∞, 2 -∞, 3 zero). */
function roundSingle(d, mode) {
  let r = Math.fround(d);
  if (mode === 0 || r === d || Number.isNaN(d)) return r;
  if (!Number.isFinite(r) && Number.isFinite(d)) {
    if (mode === 3) return d > 0 ? MAX : -MAX;
    if (mode === 1) return d > 0 ? Infinity : -MAX;
    return d < 0 ? -Infinity : MAX;
  }
  if (mode === 3 && Math.abs(r) > Math.abs(d)) r = step(r, r < 0);
  else if (mode === 1 && r < d) r = step(r, true);
  else if (mode === 2 && r > d) r = step(r, false);
  return r;
}

/** The FPU's state and arithmetic on its registers' bits: s (S0-S31), fpscr. */
export class Fpu {
  constructor() {
    this.s = new Uint32Array(32);
    this.fpscr = 0;
    this.fpdscr = 0;
  }

  get mode() { return (this.fpscr >>> 22) & 3; }
  get fz() { return (this.fpscr & (1 << 24)) !== 0; }
  get dn() { return (this.fpscr & (1 << 25)) !== 0; }
  raise(flags) { this.fpscr = (this.fpscr | flags) >>> 0; }

  /** An operand's value: a denormal flushed with FZ (IDC). */
  value(b) {
    if (this.fz && isDenormal(b)) { this.raise(IDC); return (b >>> 31) ? -0 : 0; }
    return floatOf(b);
  }

  /** The NaN result of operands' bits (in ARM's order of choice), or null when none is a NaN. */
  nanOf(...ops) {
    const s = ops.find(isSignalling);
    if (s !== undefined) { this.raise(IOC); return this.dn ? DEFAULT_NAN : (s | 0x400000) >>> 0; }
    const q = ops.find(isNaNBits);
    if (q !== undefined) return this.dn ? DEFAULT_NAN : q;
    return null;
  }

  /** A double result rounded to single, its flags raised; the result's bits. `exact`: whether d is the exact result. */
  result(d) {
    if (Number.isNaN(d)) { this.raise(IOC); return DEFAULT_NAN; }
    let r = roundSingle(d, this.mode);
    if (!Number.isFinite(d)) return bitsOf(d);
    if (!Number.isFinite(r) || Math.abs(r) === MAX && Math.abs(d) > MAX) this.raise(OFC | IXC);
    else if (r !== d) {
      if (r !== 0 && Math.abs(r) < MIN_NORMAL) this.raise(UFC);
      if (!(this.fz && Math.abs(r) < MIN_NORMAL)) this.raise(IXC);
    }
    if (this.fz && r !== 0 && Math.abs(r) < MIN_NORMAL) { this.raise(UFC); r = r < 0 ? -0 : 0; }
    if (r === 0 && d !== 0 && Math.abs(d) < MIN_NORMAL) this.raise(UFC);
    return bitsOf(r);
  }

  /** A binary operation's bits: op 'add', 'sub', 'mul', 'div'. */
  binary(op, a, b) {
    const nan = this.nanOf(a, b);
    if (nan !== null) return nan;
    const x = this.value(a), y = this.value(b);
    if (op === 'div' && y === 0 && Number.isFinite(x) && x !== 0) {
      this.raise(DZC);
      return ((a ^ b) & 0x80000000 ? 0xff800000 : 0x7f800000) >>> 0;
    }
    const d = op === 'add' ? x + y : op === 'sub' ? x - y : op === 'mul' ? x * y : x / y;
    if (d === 0 && (op === 'add' || op === 'sub')) {
      // (an exact zero sum: -0 only from two -0s, or towards -∞ unless both were +0)
      const y2 = op === 'sub' ? -y : y;
      return Object.is(d, -0) || (this.mode === 2 && !(Object.is(x, 0) && Object.is(y2, 0))) ? 0x80000000 : 0;
    }
    return this.result(d);
  }

  /** A fused multiply-add: addend + n × m (the operands' bits), rounded once. */
  fused(addend, n, m) {
    const nan = this.nanOf(addend, n, m);
    if (nan !== null) return nan;
    const a = this.value(addend), x = this.value(n), y = this.value(m);
    const p = x * y;
    if (Number.isNaN(p)) { this.raise(IOC); return DEFAULT_NAN; }
    return this.result(a + p);
  }

  sqrt(a) {
    const nan = this.nanOf(a);
    if (nan !== null) return nan;
    const x = this.value(a);
    if (x < 0) { this.raise(IOC); return DEFAULT_NAN; }
    return Object.is(x, -0) ? 0x80000000 : this.result(Math.sqrt(x));
  }

  /** VCMP / VCMPE: FPSCR's NZCV; `e` any NaN invalid (VCMPE), else only a signalling one. */
  compare(a, b, e) {
    let nzcv;
    if (isNaNBits(a) || isNaNBits(b)) {
      if (e || isSignalling(a) || isSignalling(b)) this.raise(IOC);
      nzcv = 3;
    } else {
      const x = this.value(a), y = this.value(b);
      nzcv = x === y ? 6 : x < y ? 8 : 2;
    }
    this.fpscr = ((this.fpscr & 0x0fffffff) | (nzcv << 28)) >>> 0;
  }

  /** A float's bits to an integer: signed or not, rounded toward zero (`rz`) or by FPSCR's mode; saturated (IOC). */
  toInt(a, signed, rz, mode = rz ? 3 : this.mode) {
    if (isNaNBits(a)) { this.raise(IOC); return 0; }
    const x = this.value(a);
    let r = roundBy(x, mode);
    const lo = signed ? -0x80000000 : 0, hi = signed ? 0x7fffffff : 0xffffffff;
    if (r < lo || r > hi) { this.raise(IOC); r = r < lo ? lo : hi; } else if (r !== x) this.raise(IXC);
    return r >>> 0;
  }

  /** A float's bits rounded to an integral value (FPv5's VRINT…) by `mode` (ROUNDING's: FPSCR's 0-3, or 4 ties away
   *  from zero), its sign kept; `exact`: an inexact result raises IXC (VRINTX). */
  roundInt(a, mode, exact = false) {
    const nan = this.nanOf(a);
    if (nan !== null) return nan;
    const x = this.value(a);
    if (x === 0) return Object.is(x, -0) ? 0x80000000 : 0;
    if (!Number.isFinite(x)) return a >>> 0;
    let r = roundBy(x, mode);
    if (r === 0) r = x < 0 ? -0 : 0;
    if (exact && r !== x) this.raise(IXC);
    return bitsOf(r);
  }

  /** IEEE 754-2008's maxNum (or minNum with `min`: FPv5's VMAXNM, VMINNM): a quiet NaN against a number the number;
   *  a signalling NaN, or two NaNs, as any operation's NaNs; +0 above -0. */
  maxNum(a, b, min) {
    const quiet = (x) => isNaNBits(x) && !isSignalling(x);
    if (quiet(a) && !isNaNBits(b)) a = b;
    else if (quiet(b) && !isNaNBits(a)) b = a;
    const nan = this.nanOf(a, b);
    if (nan !== null) return nan;
    const x = this.value(a), y = this.value(b);
    let r;
    if (x === y) r = x !== 0 ? x : (min ? (Object.is(x, -0) || Object.is(y, -0) ? -0 : 0) : (Object.is(x, 0) || Object.is(y, 0) ? 0 : -0));
    else r = (x > y) !== !!min ? x : y;
    return bitsOf(r);
  }

  /** An integer to a float's bits. */
  fromInt(v, signed) { return this.result(signed ? v | 0 : v >>> 0); }

  /** A float to fixed point (`fbits` fraction bits, `size` 16 or 32, unsigned or not), rounded toward zero. */
  toFixed(a, fbits, size, unsigned) {
    if (isNaNBits(a)) { this.raise(IOC); return 0; }
    const x = this.value(a) * 2 ** fbits;
    let r = Math.trunc(x);
    const lo = unsigned ? 0 : -(2 ** (size - 1)), hi = unsigned ? 2 ** size - 1 : 2 ** (size - 1) - 1;
    if (r < lo || r > hi) { this.raise(IOC); r = r < lo ? lo : hi; } else if (r !== x) this.raise(IXC);
    return size === 16 ? (unsigned ? r & 0xffff : ((r << 16) >> 16) >>> 0) : r >>> 0;
  }

  /** Fixed point to a float's bits (`v` the register: its low 16 bits for size 16, sign-extended unless unsigned). */
  fromFixed(v, fbits, size, unsigned) {
    let n = size === 16 ? (unsigned ? v & 0xffff : (v << 16) >> 16) : (unsigned ? v >>> 0 : v | 0);
    return this.result(n / 2 ** fbits);
  }

  /** Half precision (its 16 bits) to a float's bits, exactly. */
  fromHalf(h) {
    const sign = (h & 0x8000) << 16, e = (h >>> 10) & 31, f = h & 0x3ff;
    if (e === 31) {
      if (!f) return (sign | 0x7f800000) >>> 0;
      if (!(f & 0x200)) this.raise(IOC);
      return this.dn ? DEFAULT_NAN : (sign | 0x7fc00000 | (f << 13)) >>> 0;
    }
    const v = (e ? (1 + f / 1024) * 2 ** (e - 15) : (f / 1024) * 2 ** -14) * (sign ? -1 : 1);
    return v === 0 ? sign >>> 0 : bitsOf(v);
  }

  /** A float's bits to half precision (16 bits), rounded by FPSCR's mode. */
  toHalf(a) {
    if (isNaNBits(a)) {
      if (isSignalling(a)) this.raise(IOC);
      return this.dn ? 0x7e00 : ((a >>> 16) & 0x8000) | 0x7e00 | ((a >>> 13) & 0x1ff);
    }
    const x = this.value(a), sign = (a >>> 31) ? 0x8000 : 0, m = Math.abs(x);
    if (m === Infinity) return sign | 0x7c00;
    if (m === 0) return sign;
    // the half's grid at this magnitude (its exponent from the float's own, at least the subnormals' -14)
    const e = Math.max(-14, ((a >>> 23) & 255) - 127), q = 2 ** (e - 10), mode = this.mode;
    const t = m / q, away = (mode === 1 && !sign) || (mode === 2 && sign);
    const n = mode === 0 ? roundEven(t) : away ? Math.ceil(t) : Math.floor(t);
    if (n !== t) this.raise(IXC);
    const v = n * q;
    if (v > 65504) {
      this.raise(OFC | IXC);
      return sign | (mode === 0 || away ? 0x7c00 : 0x7bff);
    }
    if (v < 2 ** -14 && n !== t) this.raise(UFC);
    if (v < 2 ** -14) return sign | (v / 2 ** -24);
    const ve = v >= 2 ** (e + 1) ? e + 1 : e;
    return sign | ((ve + 15) << 10) | ((v / 2 ** ve - 1) * 1024);
  }
}

/** The rounding modes of roundBy: FPSCR.RMode's (to nearest with ties to even, towards +∞, towards -∞, towards zero)
 *  and to nearest with ties away from zero (FPv5's VRINTA, VCVTA). */
export const ROUNDING = { nearest: 0, plus: 1, minus: 2, zero: 3, away: 4 };

/** `x` rounded to an integer by `mode` (ROUNDING's). */
function roundBy(x, mode) {
  switch (mode) {
    case 0: return roundEven(x);
    case 1: return Math.ceil(x);
    case 2: return Math.floor(x);
    case 3: return Math.trunc(x);
    default: return Math.sign(x) * Math.floor(Math.abs(x) + 0.5);
  }
}

/** Rounding to the nearest integer, ties to even. */
function roundEven(x) {
  const f = Math.floor(x), d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

/** VFPExpandImm: VMOV's 8-bit immediate as a float's bits. */
export function expandImm(imm8) {
  const b6 = (imm8 >>> 6) & 1;
  return ((((imm8 >>> 7) & 1) << 31) | ((b6 ^ 1) << 30) | ((b6 ? 0x1f : 0) << 25) | (((imm8 >>> 4) & 3) << 23) | ((imm8 & 15) << 19)) >>> 0;
}
