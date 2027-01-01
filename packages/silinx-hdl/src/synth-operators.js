// The Verilog translator's operators (#405: out of toVerilog in synth-verilog.js): indices as bit positions (narrow
// integers and vectors widened to integers kept at their own width), selects that start below bit 0, conditions, and
// the unary and binary operators of Verilog and VHDL at their exact widths and signedness, as the simulator computes
// them. Isomorphic (no DOM, no Node APIs).
import * as V from './values.js';
import { esign, lit, signedInt } from './synth-verilog.js';
import { walk } from './bound-walk.js';

/** { asSign, bin, lowBits, narrowIndex, posExpr, truth, un } of toVerilog. */
export function mountOperators(ctx) {
  const {
    S, U, constSig, e, fail, fit, frameCtx, localName, sigName, sized, wOf
  } = ctx;

  // a VHDL / Verilog index as a bit position (the simulator's bitpos)
  // the w bits of x from bit position lo (a signed expression) up: a select that starts below bit 0
  // (x[n +: 2] with n = -1) keeps its bits that are in the range (Verilog shifts by an unsigned amount)
  // x (a Verilog text of w bits, signed when xs) with the sign s (a select of a signed vector is unsigned)
  const asSign = (x, xs, s, w) => (!!xs === !!s ? x : s ? S(x, w) : U(x, w));
  const lowBits = (x, lo, w) => `${w}'((${lo}) < 0 ? ${x} << -(${lo}) : ${x} >> (${lo}))`;
  // an index that is an unsigned vector widened to an integer (VHDL to_integer(u)): the vector
  // itself (a 3-bit index, not a 32-bit signed one: Yosys built 32-bit index logic for it, #14)
  const narrowIndex = idx => {
    let n = idx;
    while (n.k === 'conv' && !n.ext && n.a.t.kind === 'logic' && !n.a.t.s && n.a.t.w > 0 && n.a.t.w < (n.t.w || 32)) n = n.a;
    return n;
  };
  // an integer signal / variable of a range narrower than 32 bits (VHDL's natural range 3 downto 0): its own
  // bits (signed when its range goes below 0), its range (as 32 signed bits, a write's index made Yosys build a
  // 32-bit carry chain for its range check: itc99-b12's critical path, #514)
  const narrowInt = (n, ctx) => {
    const t = n.k === 'sig' ? n.sig.t : n.k === 'loc' ? n.t : null;
    if (t?.kind !== 'int' || t.rlo === undefined || t.rhi === undefined || wOf(t) >= t.w) return null;
    const r = { w: wOf(t), s: signedInt(t), lo: Number(t.rlo), hi: Number(t.rhi) };
    if (n.k === 'sig') return constSig.has(n.sig) ? null : { x: sigName.get(n.sig), ...r };
    const fc = frameCtx(ctx, n);
    if (fc.subst?.get(n.i)?.rv) return null;
    return { x: localName(fc, n.i, t), ...r };
  };
  function posExpr(t, idx, ctx, signedPos = false) {
    idx = narrowIndex(idx);
    // a narrow integer (#514): every value of its range an index of the vector, the position computed in its bits
    // and the vector's, unsigned (sized literals: a size cast there, Yosys negates at 33 bits; exact modulo 2^pw,
    // the position being in 0 … w-1); else, from 0 up and by the low index 0, the integer itself (a value above the
    // vector: a write does nothing, a read is X, as a signed index's); otherwise as any index
    const n = narrowInt(idx, ctx);
    if (n) {
      const [lo, hi] = t.desc ? [t.right, t.right + t.w - 1] : [t.right - t.w + 1, t.right];
      const pw = Math.max(n.w, (t.w - 1).toString(2).length);
      if (n.lo >= lo && n.hi <= hi) {
        if (!t.desc) return `(${pw}'d${t.right} - ${n.x})`;
        return t.right > 0 ? `(${n.x} - ${pw}'d${t.right})` : t.right < 0 ? `(${n.x} + ${pw}'d${-t.right})` : n.x;
      }
      if (!n.s && t.desc && !t.right) return signedPos ? `$signed({1'b0, ${n.x}})` : n.x;
    }
    const i = e(idx, ctx);
    // (signedPos: the position as a signed number, it can be below 0; read selects only: Yosys 0.68
    // fails on a signed index in a memory word's part-select write)
    const v = i.s ? S(i.x, i.w) : signedPos ? `$signed({1'b0, ${i.x}})` : i.x;
    return t.desc ? (t.right ? `(${v} - ${t.right})` : v) : `(${t.right} - ${v})`;
  }

  const truthOf = v => (v.w === 1 ? v.x : `(${v.x} != 0)`);
  const truth = (n, ctx) => truthOf(e(n, ctx));

  function un(n, ctx) {
    const t = n.t, w = n.ew || t.w, es = esign(n), a = e(n.a, ctx);
    if (n.fp) fail('real arithmetic cannot be synthesized', n);
    switch (n.o) {
      // (the operand of a unary operator is parenthesized: Yosys reads ~8'(x) as (~8)'(x))
      case '~': return { x: `${w}'(~(${fit(a.x, a.w, es, w, a.s)}))`, w, s: es };
      // (-x as 0 - x, a subtraction: Yosys 0.70's alumacc, after wreduce, merges a $neg narrower than the
      // sum that reads it into that sum at its full width, so a negation that wraps, -(-16) at 5 bits, comes out
      // unwrapped: VlogHammer wideexpr_24040, #743. A sum keeps its width there)
      case '-': return { x: `${w}'(${w}'${es ? 's' : ''}d0 - (${fit(a.x, a.w, es, w, a.s)}))`, w, s: es };
      case '!': return { x: `!(${a.w === 1 ? a.x : `${a.x} != 0`})`, w: 1, s: false };
      case 'abs': { const v = fit(a.x, a.w, !!t.s, w); return { x: `${w}'(${S(v, w)} < 0 ? -(${S(v, w)}) : ${S(v, w)})`, w, s: !!t.s }; }
      case '&': case '|': case '^': case '~&': case '~|': case '~^': case '^~': return { x: `(${n.o}(${sized(a.x, a.w)}))`, w: 1, s: false };
      default: fail(`operator ${n.o} not supported by synthesis`, n);
    }
    return null;
  }

  // the amount of a VHDL shift: its text, its bits, and the values it can have (lo … hi), so that a negative one's
  // logic, and a rotation's modulo, are made only when they are needed
  function countOf(idx, ctx) {
    const n = narrowIndex(idx);
    if (n.k === 'c') { const v = V.toNum(n.val); return { x: `${v}`, w: 32, lo: v, hi: v, v }; }
    const i = narrowInt(n, ctx);
    if (i) return { ...i, x: i.s ? S(i.x, i.w) : i.x };
    const b = e(n, ctx), top = 2 ** (b.s ? b.w - 1 : b.w);
    // (a natural's sign bit is always 0)
    const t = n.k === 'sig' ? n.sig.t : n.t, natural = t?.kind === 'int' && t.rlo !== undefined && Number(t.rlo) >= 0;
    return { x: b.s ? S(b.x, b.w) : b.x, w: b.w, s: b.s, lo: b.s && !natural ? -top : 0, hi: top - 1 };
  }

  // Z (w bits, unsigned) turned by c, modulo w (a negative amount: the other way), as the low half of Z & Z shifted
  function rotation(o, Z, c, w) {
    const pw = Math.max(1, (w - 1).toString(2).length);
    if (c.v !== undefined) {
      const k = (((o === 'rol' ? w - c.v : c.v) % w) + w) % w;
      return k ? `${w}'((${Z} >> ${k}) | (${Z} << ${w - k}))` : Z;
    }
    if (w === 1) return Z;
    // the amount modulo w: its low bits when w is a power of 2, itself when it is always below w
    const k = c.lo >= 0 && c.hi < w ? `${pw}'(${c.x})`
      : 2 ** pw === w ? `${pw}'(${c.x})`
        : c.lo >= 0 ? `${pw}'(${U(c.x, c.w)} % ${Math.max(c.w, pw)}'d${w})`
          : `${pw}'((${c.x} % ${w} < 0) ? ${c.x} % ${w} + ${w} : ${c.x} % ${w})`;
    return o === 'ror' ? `${w}'({2{${sized(Z, w)}}} >> ${k})` : `${w}'(({2{${sized(Z, w)}}} << ${k}) >> ${w})`;
  }

  // VHDL's sll / srl / sla / sra / rol / ror, as the simulator's vhShift: a negative amount shifts the other way;
  // n.fill: a bit_vector's sla / sra, the bits left empty as its rightmost / leftmost one
  function vhShift(n, o, A, Z, ctx, w, s) {
    const c = countOf(n.b, ctx), zeros = x => asSign(x, false, s, w);
    if (o === 'rol' || o === 'ror') return { x: zeros(rotation(o, Z, c, w)), w, s };
    const shift = (op, k) => {
      if (op === '<<<' && n.fill) return zeros(`(1'(${Z}) ? ${w}'(~(${w}'(~(${Z})) << ${k})) : ${w}'(${Z} << ${k}))`);
      if (op === '<<' || op === '<<<') return zeros(`${w}'(${Z} << ${k})`);
      if (op === '>>>' && (s || n.fill)) return asSign(`${w}'(${S(A, w)} >>> ${k})`, true, s, w);
      return zeros(`${w}'(${Z} >> ${k})`);
    };
    const other = { '<<': '>>', '>>': '<<', '<<<': '>>>', '>>>': '<<<' }[o];
    if (c.lo >= 0) return { x: shift(o, c.x), w, s };
    if (c.hi < 0) return { x: shift(other, c.v !== undefined ? `${-c.v}` : `(-(${c.x}))`), w, s };
    return { x: `((${c.x} < 0) ? ${shift(other, `(-(${c.x}))`)} : ${shift(o, c.x)})`, w, s };
  }

  // ?=, ?/= and std_match (#11992): the '-' bits of a constant operand left out of the comparison. A constant with an X, a Z, a W or a U
  // is equal to no value of the hardware's, as in a case?. (A '-' chosen as it runs, of a table's row, is not known here.)
  function matching(n, A, B, cw, os) {
    const dashes = v => (Array.isArray(v) ? v.some(dashes) : !!v?.d), ne = n.o === '!=';
    if (n.match === 'std' && (n.a.t.w !== n.b.t.w || !n.a.t.w)) return { x: "1'b0", w: 1, s: false };
    const at = [n.a, n.b].map(x => {
      if (x.k === 'c') return V.resize(V.withSign(x.val, os), cw, os);
      walk(x, y => { if (y.k === 'c' && dashes(y.val)) fail("a comparison with a '-' chosen as it runs (?=, ?/=, std_match) cannot be synthesized", n); });
      return null;
    });
    const all = (1n << BigInt(cw)) - 1n, dash = at.reduce((m, v) => m | BigInt(v?.d || 0), 0n), bad = at.reduce((m, v) => m | BigInt(v?.x || 0), 0n) & ~dash;
    if (bad && (!ne || n.match === 'num')) return { x: "1'b0", w: 1, s: false };
    const care = all & ~(dash | bad), op = ne ? '!=' : '==';
    if (care === all) return { x: `(${A} ${op} ${B})`, w: 1, s: false };
    const hex = v => `${cw}'h${v.toString(16)}`, side = (v, x) => (v ? hex(v.v & care) : `(${x} & ${hex(care)})`);
    return { x: `(${side(at[0], A)} ${op} ${side(at[1], B)})`, w: 1, s: false };
  }

  // (a: its left operand written, if it is already: e writes a chain of operators in a loop, #3375)
  function bin(n, ctx, a = null) {
    const o = n.o, t = n.t;
    if (n.fp) fail('real arithmetic cannot be synthesized', n);
    if (o === '&&' || o === '||') return { x: `(${a ? truthOf(a) : truth(n.a, ctx)} ${o} ${truth(n.b, ctx)})`, w: 1, s: false };
    a ??= e(n.a, ctx);
    const b = e(n.b, ctx);
    const w = n.ew || t.w, s = esign(n);
    if (['==', '!=', '===', '!==', '<', '<=', '>', '>='].includes(o)) {
      const os = !!(n.a.t?.s && n.b.t?.s);
      const cw = Math.max(n.cw || 0, a.w, b.w);
      const A = sized(fit(a.x, a.w, os, cw, a.s), cw), B = sized(fit(b.x, b.w, os, cw, b.s), cw);
      const op = o === '===' ? '==' : o === '!==' ? '!=' : o;
      if (n.match) return matching(n, A, B, cw, os);
      return { x: os ? `(${S(A, cw)} ${op} ${S(B, cw)})` : `(${A} ${op} ${B})`, w: 1, s: false };
    }
    const A = fit(a.x, a.w, s, w, a.s);
    // A for a shift that brings zeros in from above: the text of a signed value read as unsigned (Yosys widens it, by
    // its sign, to the width of its casts' operands before it shifts: 8'(x) >> 1 of a signed 32-bit x, #9280), the
    // result with the operator's sign again
    const Z = s ? U(A, w) : A, zeros = x => asSign(x, false, s, w);
    if (['<<', '<<<', '>>', '>>>', 'rol', 'ror'].includes(o)) {
      if (n.vs) return vhShift(n, o, A, Z, ctx, w, s);
      const cnt = b.s ? S(b.x, b.w) : b.x;
      switch (o) {
        case '<<': case '<<<': return { x: `${w}'(${A} << ${cnt})`, w, s };
        case '>>': return { x: zeros(`${w}'(${Z} >> ${cnt})`), w, s };
        // (an arithmetic shift only of a signed expression: >>> of an unsigned one is >>)
        case '>>>': return { x: s ? `${w}'(${S(A, w)} >>> ${cnt})` : zeros(`${w}'(${Z} >> ${cnt})`), w, s };
        case 'rol': case 'ror': return { x: zeros(rotation(o, Z, countOf(n.b, ctx), w)), w, s };
      }
    }
    const B = fit(b.x, b.w, s, w, b.s);
    const SA = s ? S(A, w) : A, SB = s ? S(B, w) : B;
    switch (o) {
      case '+': case '-': case '*': return { x: `${w}'(${SA} ${o} ${SB})`, w, s };
      case '/': return { x: `${w}'(${SA} / ${SB})`, w, s };
      case '%': case 'rem': return { x: `${w}'(${SA} % ${SB})`, w, s };
      case 'mod': {
        if (!s) return { x: `${w}'(${A} % ${B})`, w, s };
        return { x: `${w}'((${SA} % ${SB} != 0 && ((${SA} % ${SB} < 0) != (${SB} < 0))) ? ${SA} % ${SB} + ${SB} : ${SA} % ${SB})`, w, s };
      }
      case '**': {
        if (n.a.k === 'c' && n.b.k === 'c') return { x: lit(V.pow(V.withSign(n.a.val, s), V.withSign(n.b.val, n.b.t.s), w, s), w), w, s };
        if (n.a.k === 'c' && V.toNum(n.a.val) === 2) return { x: `${w}'(${w}'d1 << ${b.x})`, w, s };
        fail('** with a non-constant base other than 2', n);
        break;
      }
      case '&': return { x: `(${A} & ${B})`, w, s };
      case '|': return { x: `(${A} | ${B})`, w, s };
      case '^': return { x: `(${A} ^ ${B})`, w, s };
      case '~^': return { x: `${w}'(~((${A} ^ ${B})))`, w, s };
      case 'nand': return { x: `${w}'(~(${A} & ${B}))`, w, s };
      case 'nor': return { x: `${w}'(~(${A} | ${B}))`, w, s };
    }
    fail(`operator ${o} not supported by synthesis`, n);
    return null;
  }

  return { asSign, bin, lowBits, narrowIndex, posExpr, truth, un };
}
