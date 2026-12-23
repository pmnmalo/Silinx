// Silinx - the Cyclone V's PLL solver (#9219): Quartus Prime 17.0.2's choices for a generic altera_pll ("General", direct
// compensation) on the 5CSEBA6U23I7, the DE10-Nano's part; the DE0-CV's and the DE1-SoC's published bitstreams have the
// same settings for the PLLs it answers (Quartus Prime 17 to 23, #9219). A port of DeanoC/nextpnr's mistral/pll_solver.h (ISC licence,
// NOTICE), which @silinx/nextpnr-mistral 0.2.0 runs on the same parameters: the Clocking Wizard offers what the place and
// route takes, at the frequencies it makes. Frequencies only, as the place and route takes them: integer and fractional-N,
// 1 to 9 outputs, a 50 % duty, no phase shift. Where Quartus's choice was not measured the solver fails closed (an error),
// as the C++ one does. Exact rational arithmetic on BigInt (the C++ one's __int128); the fractional word's double
// precision steps as Quartus's. test/pll-solver-intel.test.js checks it against the 218 PLLs Quartus compiled that the
// fork's CI checks the C++ one against (test/fixtures/pll-intel-cases.txt).
//
// Isomorphic ES module (browser + Node), no DOM.

const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };

/** An exact rational number, reduced, its denominator positive. */
class Rat {
  constructor(n, d = 1n) {
    n = BigInt(n); d = BigInt(d);
    if (d < 0n) { n = -n; d = -d; }
    const g = gcd(n, d);
    if (g > 1n) { n /= g; d /= g; }
    this.n = n; this.d = d;
  }
  add(b) { return new Rat(this.n * b.d + b.n * this.d, this.d * b.d); }
  sub(b) { return new Rat(this.n * b.d - b.n * this.d, this.d * b.d); }
  mul(b) { return new Rat(this.n * b.n, this.d * b.d); }
  div(b) { return new Rat(this.n * b.d, this.d * b.n); }
  lt(b) { return this.n * b.d < b.n * this.d; }
  gt(b) { return b.lt(this); }
  le(b) { return !b.lt(this); }
  ge(b) { return !this.lt(b); }
  eq(b) { return this.n === b.n && this.d === b.d; }
  abs() { return this.n < 0n ? new Rat(-this.n, this.d) : this; }
  floor() { return this.n >= 0n ? this.n / this.d : -((-this.n + this.d - 1n) / this.d); }
  round() { return this.add(new Rat(1n, 2n)).floor(); }
  toNumber() { return Number(this.n) / Number(this.d); }
}
const R = (n, d) => new Rat(n, d);
const big = x => BigInt(x);

// the statuses, ordered: the worst of two is the larger
const ACCEPT = 0, UNKNOWN = 1, REJECT = 2;
const worst = (a, b) => Math.max(a, b);

// --- Measured device / engine constants (pll_solver.h's)
const VCO_MIN = R(300000000n), VCO_MAX = R(1600000000n), VCO_DIV_BOUNDARY = R(600000000n);
/** The highest output (Hz): the Cyclone V -7 grade's global clocks'. */
export const MAX_OUTPUT_HZ = 550000000;
/** The integer mode's references (Hz), and the fractional-N mode's. */
export const INTEGER_REF_HZ = [5000000, 320000000], FRACTIONAL_REF_HZ = [50000000, 100000000];
/** The VCO's range (Hz). */
export const VCO_HZ = [300000000, 1600000000];
/** The most outputs of one PLL. */
const MAX_OUTPUTS = 9;
const EPS = R(1n, 1000n);   // (Quartus compares in floating point: this close to a boundary is unknown)

// measured: 500 Hz absolute, or 100 ppm below 5 MHz
const tolerance = hz => { const ppm = R(big(hz), 10000n); return ppm.lt(R(500n)) ? ppm : R(500n); };

/** Quartus's request parsing: "<decimal> MHz", at most six decimal places (1 Hz); 0 for anything else. */
export function parseHz(text) {
  const m = /^([0-9]{1,4})(\.([0-9]+))? ?MHz$/.exec(String(text));
  if (!m || String(text).length > 40) return 0;
  const frac = (m[3] || '').replace(/0+$/, '');
  return frac.length > 6 ? 0 : +m[1] * 1000000 + +(frac.padEnd(6, '0') || 0);
}

/** A frequency (Hz, whole) as Quartus's parameters write it: "25.0 MHz", "12.288 MHz". */
export function mhzParam(hz) {
  const whole = Math.floor(hz / 1000000), frac = String(hz % 1000000).padStart(6, '0').replace(/0+$/, '');
  return `${whole}.${frac || '0'} MHz`;
}

// an integer-mode VCO Quartus realises (GENERIC_PLL's legality)
function integerVcoLegal(ref, v) {
  const r = v.div(ref), m0 = r.n, n0 = r.d;
  if (v.ge(VCO_DIV_BOUNDARY)) {
    if (ref.div(R(n0)).lt(R(5000000n))) return REJECT;
    if (m0 % 2n === 0n && m0 > 255n) return REJECT;
    return m0 > 255n ? UNKNOWN : ACCEPT;
  }
  if (m0 % 2n === 0n) return ref.div(R(n0)).ge(R(5000000n)) ? ACCEPT : REJECT;
  return ref.div(R(2n * n0)).gt(R(5000000n)) ? ACCEPT : REJECT;
}

// an output's counter c: its setting, or the status alone (a 50 % duty, no phase)
function checkOutput(v, c, hz) {
  if (c < 1 || c > 512) return { st: REJECT };
  const req = R(big(hz) * big(c));
  if (req.lt(VCO_MIN) || req.gt(VCO_MAX)) return { st: REJECT };
  const act = R(v.div(R(big(c))).floor());   // (Quartus truncates the output to 1 Hz)
  const err = act.sub(R(big(hz))).abs(), tol = tolerance(hz);
  if (err.gt(tol)) return { st: REJECT };
  const cs = { c, high: c === 1 ? 0 : Math.floor((c + 1) / 2), low: c === 1 ? 0 : Math.floor(c / 2), odd: c > 1 && (c & 1) === 1,
    bypass: c === 1, achieved: v.div(R(big(c))) };
  return { st: err.eq(tol) ? UNKNOWN : ACCEPT, cs };
}

// every output at one VCO: the worst status, each output's best counter (c0 - 1 to c0 + 1, the first accepted)
function checkAllOutputs(v, outs) {
  let total = ACCEPT;
  const settings = [];
  for (const hz of outs) {
    const c0 = Number(v.div(R(big(hz))).round());
    let best = REJECT, set = null;
    for (let c = c0 - 1; c <= c0 + 1; c++) {
      const r = checkOutput(v, Math.max(0, Math.min(c, 100000)), hz);
      if (r.st < best) { best = r.st; set = r.cs; }
      if (r.st === ACCEPT) break;
    }
    settings.push(set);
    total = worst(total, best);
    if (total === REJECT) break;
  }
  return { st: total, settings };
}

// the loop filter's resistor (BWCTRL) and charge pump (CP_CURRENT) by M x the post-divider: Quartus's "Medium" / Auto,
// and "Low" after M and N are doubled (cp -1: not observed, fails closed)
const TABLE_MEDIUM = [[2, 9, 2], [3, 9, 3], [7, 8, 2], [13, 8, 3], [32, 7, 2], [70, 6, 2], [124, 4, 2], [192, 3, 2], [256, 2, 2]];
const TABLE_LOW = [[2, 8, -1], [3, 9, -1], [7, 8, 1], [13, 8, 1], [32, 7, 1], [70, 6, 1], [124, 4, 1], [192, 3, 1], [256, 2, 1]];
const bwLookup = (low, mEff) => (low ? TABLE_LOW : TABLE_MEDIUM).find(([limit]) => mEff <= limit) || null;

// the integer feedback (M, N) and the analogue settings of a VCO
function integerFeedback(ref, v, s) {
  const r = v.div(ref), m0 = r.n, n0 = r.d;
  const doubled = n0 % 2n === 1n && ref.div(R(2n * n0)).gt(R(5000000n)) && 2n * m0 <= 256n;
  const m = doubled ? 2n * m0 : m0, n = doubled ? 2n * n0 : n0;
  if (m > 256n || (!doubled && m > 255n) || n > 512n) return 'its feedback counter is out of range';
  const vdiv = v.lt(VCO_DIV_BOUNDARY) ? 2 : 1;
  const e = bwLookup(doubled, Number(m) * vdiv);
  if (!e || e[2] < 0) return 'its loop filter\'s setting was not measured';
  Object.assign(s, { m: Number(m), n: Number(n), nBypass: n === 1n, vcoDiv: vdiv, bwctrl: e[1], cpCurrent: e[2], mOdd: (m & 1n) === 1n,
    mLowPreset: 1, mPhasePreset: 0 });
  if (n % 2n === 1n && n > 1n) {
    // (an odd N: Quartus shifts the M counter by half a reference period)
    const q = R(4n * m, n).round();
    s.mLowPreset = Number(1n + q / 8n); s.mPhasePreset = Number(q % 8n);
    if (s.mLowPreset > 255) return 'its M preset is out of range';
  }
  return '';
}

// Quartus 17 prints the VCO (MHz) truncated to six decimal places and takes the fractional word from that print
function truncate6dp(value) {
  const buf = new DataView(new ArrayBuffer(8));
  buf.setFloat64(0, value);
  const bits = buf.getBigUint64(0), exp = Number((bits >> 52n) & 0x7ffn);
  const mant = (bits & ((1n << 52n) - 1n)) | (exp ? 1n << 52n : 0n);
  const shift = (exp ? exp : 1) - 1075;   // value = mant x 2^shift
  const scaled = mant * 1000000n, whole = shift >= 0 ? scaled << BigInt(shift) : scaled >> BigInt(-shift);
  return Number(`${whole / 1000000n}.${String(whole % 1000000n).padStart(6, '0')}`);
}

// C's nearbyint: to nearest, ties to even
const nearbyint = x => { const f = Math.floor(x), d = x - f; return d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f; };

function fractionalWord(ref, n, v) {
  const refMHz = Number(ref.n) / Number(ref.d * 1000000n), vMHz = Number(v.n) / Number(v.d * 1000000n);
  const r = refMHz / n, x = vMHz / r, mf = Math.floor(x);
  const k1 = nearbyint((x - mf) * 4294967296.0);
  const vs = truncate6dp(r * (mf + k1 / 4294967296.0));
  const k2 = nearbyint((vs / r - mf) * 4294967296.0);
  return { m: mf, k: Number(BigInt.asUintN(32, BigInt(k2))) };
}

const mhzText = v => (v.toNumber() / 1e6).toFixed(6);

function solveInteger(refHz, outs) {
  const ref = R(big(refHz));
  if (refHz < INTEGER_REF_HZ[0] || refHz > INTEGER_REF_HZ[1]) return { error: 'the integer mode takes references from 5 to 320 MHz' };
  // the candidates: the VCOs ref x M / N within the tolerance of the first output x C
  const cands = new Map();
  const o0 = big(outs[0]), tol0 = tolerance(outs[0]), nmax = Math.floor(refHz / 5000000) + 1;
  for (let c = 1; c <= 512; c++) {
    const C = R(big(c)), req = R(o0 * big(c));
    if (req.lt(VCO_MIN.sub(EPS)) || req.gt(VCO_MAX.add(EPS))) continue;
    const lo = R(o0).sub(tol0).sub(EPS).mul(C), hi = R(o0).add(tol0).add(EPS).mul(C);
    for (let n = 1; n <= nmax; n++) {
      const mlo = lo.mul(R(big(n))).div(ref).floor(), mhi = hi.mul(R(big(n))).div(ref).floor();
      for (let m = mlo > 1n ? mlo : 1n; m <= mhi; m++) {
        const v = ref.mul(R(m)).div(R(big(n)));
        if (v.ge(lo) && v.le(hi)) cands.set(`${v.n}/${v.d}`, v);
      }
    }
  }
  const sorted = [...cands.values()].sort((a, b) => (a.lt(b) ? -1 : b.lt(a) ? 1 : 0));
  for (const v of sorted) {
    let st = integerVcoLegal(ref, v);
    if (st === REJECT) continue;
    const all = checkAllOutputs(v, outs);
    st = worst(st, all.st);
    if (st === REJECT) continue;
    if (st === UNKNOWN) return { error: `Quartus's choice was not measured for these frequencies (its first VCO, ${mhzText(v)} MHz, is outside the measured rules)` };
    const s = { fractional: false, vco: v, k: 1, outputs: all.settings };
    const why = integerFeedback(ref, v, s);
    if (why) return { error: `the VCO at ${mhzText(v)} MHz: ${why}` };
    return { solution: s };
  }
  return { error: 'no VCO of the integer mode makes every output within Quartus\'s tolerance' };
}

function solveFractional(refHz, outs) {
  const ref = R(big(refHz));
  if (refHz < FRACTIONAL_REF_HZ[0] || refHz > FRACTIONAL_REF_HZ[1]) return { error: 'the fractional-N mode takes references from 50 to 100 MHz' };
  const nmax = Math.floor(refHz / 50000000);   // (the PFD at 50 MHz or more)
  const FLO = R(5n, 100n), FHI = R(95n, 100n), FEPS = R(1n, 10000000n);
  // one N's legality: an integer part of 8 or more, the fraction within the measured [0.05, 0.95]
  const fracStatus = (v, n) => {
    const x = v.mul(R(big(n))).div(ref), m = x.floor(), fr = x.sub(R(m));
    if (m < 8n || fr.eq(R(0n))) return REJECT;
    if (fr.gt(FLO.add(FEPS)) && fr.lt(FHI.sub(FEPS))) return ACCEPT;
    return fr.sub(FLO).abs().le(FEPS) || fr.sub(FHI).abs().le(FEPS) ? UNKNOWN : REJECT;
  };
  const cands = [];
  for (const hz of outs) {
    for (let c = 1; c <= 512; c++) {
      const v = R(big(hz) * big(c));
      if (v.lt(R(399000000n)) || v.gt(VCO_MAX)) continue;
      // (any N up to nmax may realise it: more than one legal, Quartus's choice was not measured)
      let legalN = 0, legal = 0, st = REJECT;
      for (let n = 1; n <= nmax; n++) {
        const sn = fracStatus(v, n);
        if (sn !== REJECT) { legal++; legalN = n; st = worst(st === REJECT ? ACCEPT : st, sn); }
      }
      if (legal > 1) st = UNKNOWN;
      if (legal > 0) cands.push({ v, st, integer: false, n: legalN });
      // (an integer multiple of the PFD within the tolerance is legal too)
      for (let n = 1; n <= nmax; n++) {
        const pfd = ref.div(R(big(n))), mi = v.div(pfd).round(), vi = pfd.mul(R(mi));
        if (mi >= 8n && vi.ge(VCO_MIN) && vi.le(VCO_MAX)) cands.push({ v: vi, st: nmax > 1 ? UNKNOWN : ACCEPT, integer: true, n });
      }
    }
  }
  // (a stable sort: the first entry of a value is the one taken)
  cands.sort((a, b) => (a.v.lt(b.v) ? -1 : b.v.lt(a.v) ? 1 : 0));
  for (let i = 0; i < cands.length; i++) {
    if (i > 0 && cands[i].v.eq(cands[i - 1].v)) continue;
    const cand = cands[i];
    let st = cand.st;
    // (Quartus merges nearby per-output candidates: only a VCO common to every output exactly is modelled)
    if (outs.length > 1) for (const hz of outs) if (cand.v.div(R(big(hz))).d !== 1n) st = worst(st, UNKNOWN);
    const all = checkAllOutputs(cand.v, outs);
    st = worst(st, all.st);
    if (st === REJECT) continue;
    if (st === UNKNOWN) return { error: `Quartus's fractional-N choice was not measured for these frequencies (its first VCO, ${mhzText(cand.v)} MHz, is outside the measured rules)` };
    const n = cand.n, pfd = ref.div(R(big(n)));
    let { m, k } = fractionalWord(ref, n, cand.v);
    if (cand.integer || R(big(m)).eq(cand.v.div(pfd))) { m = Number(cand.v.div(pfd).round()); k = 0; }
    const vdiv = cand.v.lt(VCO_DIV_BOUNDARY) ? 2 : 1;
    const e = bwLookup(false, m * vdiv);
    if (!e || e[2] < 0) return { error: 'the fractional-N mode\'s loop filter setting was not measured' };
    // (the VCO made is the programmed word's)
    const real = pfd.mul(R(big(m)).add(R(big(k), 1n << 32n)));
    for (const cs of all.settings) cs.achieved = real.div(R(big(cs.c)));
    return { solution: { fractional: true, vco: real, m, n, nBypass: n === 1, k, vcoDiv: vdiv, bwctrl: e[1], cpCurrent: e[2], mOdd: (m & 1) === 1,
      mLowPreset: 1, mPhasePreset: 0, outputs: all.settings } };
  }
  return { error: 'no VCO of the fractional-N mode makes every output within Quartus\'s tolerance' };
}

/**
 * Quartus's PLL for a reference and outputs (Hz, whole), in the integer or the fractional-N mode: { solution } or { error }.
 * solution: { fractional, vco (Hz), m, n, k, vcoDiv, bwctrl, cpCurrent, outputs: [{ c, high, low, odd, bypass, achieved (Hz) }] },
 * the frequencies numbers (the exact ones are rationals: vcoRat, achievedRat).
 */
export function solvePll(refHz, outs, fractional = false) {
  if (!outs.length || outs.length > MAX_OUTPUTS) return { error: 'a PLL has 1 to 9 outputs' };
  if (outs.some(hz => !(hz > 0) || !Number.isInteger(hz))) return { error: 'the outputs\' frequencies must be positive, in whole hertz' };
  if (outs.some(hz => hz > MAX_OUTPUT_HZ)) return { error: 'an output above 550 MHz exceeds the -7 grade\'s global clocks' };
  const r = (fractional ? solveFractional : solveInteger)(refHz, outs);
  if (!r.solution) return r;
  const s = r.solution;
  return { solution: { ...s, vcoRat: s.vco, vco: s.vco.toNumber(),
    outputs: s.outputs.map(o => ({ ...o, achievedRat: o.achieved, achieved: o.achieved.toNumber() })) } };
}
