// Silinx - native (JavaScript) evaluation of the Lattice Nexus primitives (#9212), as native-lattice.js's of the iCE40's and
// the ECP5's: a synth_lattice netlist's LUTs, wide multiplexers, carry cells, flip-flops and clock gates each a single native
// process with the behaviour of its VHDL model (nexus-prims.js). The others (the I/O cells, the RAMs, the multipliers, the
// oscillator) keep their VHDL models.
import { lut4, sel, xor } from './native-lattice.js';

// a LUT's INIT: a "0x…" string, its 16 bits (0 when it is not one, as the VHDL model's hex16 without digits)
const init = (v, d = 0n) => (v?.str === undefined ? d : /^0x[0-9a-f]+$/i.test(v.str) ? BigInt.asUintN(16, BigInt(v.str)) : 0n);
const PINS0 = ['A0', 'B0', 'C0', 'D0'], PINS1 = ['A1', 'B1', 'C1', 'D1'];

/** The native process of Nexus primitive N (upper case), or null; h as native-lattice.js ice40Primitive's. */
export function nexusPrimitive(N, h) {
  const { P, param, ins, outs, set, comb, b, bit, rising, VAL } = h;
  const pinsOf = (names) => { const p = names.map((k) => P.get(k)); return p.some((s) => !s) ? null : p; };
  const bits = (pins) => pins.map((p) => bit(p.val));
  if (N === 'LUT4') {
    const pins = pinsOf(['A', 'B', 'C', 'D']);
    if (!pins || !P.get('Z')) return null;
    const iv = init(param('INIT'));
    return comb(pins, outs('Z'), () => lut4(iv, bits(pins)));
  }
  if (N === 'WIDEFN9') {
    const p0 = pinsOf(PINS0), p1 = pinsOf(PINS1), s = P.get('SEL');
    if (!p0 || !p1 || !s) return null;
    const i0 = init(param('INIT0')), i1 = init(param('INIT1'));
    return comb([...p0, ...p1, s], outs('Z'), () => sel(bit(s.val), lut4(i0, bits(p0)), lut4(i1, bits(p1))));
  }
  if (N === 'INV') return comb(ins('A'), outs('Z'), () => { const x = b('A'); return x === 2 ? 2 : 1 - x; });
  if (N === 'VLO' || N === 'VHI') {
    const v = N === 'VHI' ? 1 : 0;
    return { inputs: [], outputs: outs('Z'), init: outs('Z').map((s) => [s, VAL[v]]), fn: (sim) => set(sim, outs('Z'), v) };
  }
  if (N === 'CCU2') {
    const p0 = pinsOf(PINS0), p1 = pinsOf(PINS1), cin = P.get('CIN');
    if (!p0 || !p1 || !cin) return null;
    const i0 = init(param('INIT0')), i1 = init(param('INIT1'), 0x1111n), inj = (param('INJECT')?.str ?? 'YES') === 'YES';
    const s0 = outs('S0'), s1 = outs('S1'), co = outs('COUT');
    // (S = LUT4 xor the carry in; the carry out the carry in where the LUT4 is 1, else its LUT3, INIT's low 8 bits)
    const half = (iv, pins, c) => {
      const x = bits(pins), f = lut4(iv, x);
      return [xor(f, inj ? 0 : c), sel(f, inj ? 0 : lut4(iv & 255n, x.slice(0, 3)), c)];
    };
    return {
      inputs: [...p0, ...p1, cin], outputs: [...s0, ...s1, ...co], init: [],
      fn(sim) {
        const [x, c0] = half(i0, p0, bit(cin.val)), [y, c1] = half(i1, p1, c0);
        set(sim, s0, x); set(sim, s1, y); set(sim, co, c1);
      },
    };
  }
  const ff = /^FD1P3([BDIJ])X$/.exec(N);
  if (ff) {
    const val = ff[1] === 'B' || ff[1] === 'J' ? 1 : 0, asyn = ff[1] === 'B' || ff[1] === 'D';
    const clk = P.get('CK'), d = P.get('D'), q = P.get('Q'), sr = P.get(val ? 'PD' : 'CD'), ce = P.get('SP');
    if (!clk || !d || !q || !sr || !ce) return null;
    return {
      inputs: [clk, ...(asyn ? [sr] : [])],     // d, sp and a synchronous reset / set are sampled at the edge
      outputs: [q],
      init: [[q, VAL[val]]],
      fn(sim) {
        if (asyn && bit(sr.val) === 1) return set(sim, [q], val);
        if (!rising(sim, clk)) return;
        if (bit(sr.val) === 1) return set(sim, [q], val);
        if (bit(ce.val) !== 1) return;
        set(sim, [q], bit(d.val));
      },
    };
  }
  if (N === 'DCC') {
    const gated = (param('DCCEN')?.str ?? '0') !== '0';
    return comb(ins('CLKI', 'CE'), outs('CLKO'), () => (gated && b('CE') !== 1 ? 0 : b('CLKI')));
  }
  return null;
}
