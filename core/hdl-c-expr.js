// Silinx (#1530): HDL to C, the expressions (out of hdlToC in core/hdl-c.js): the C text of an elaborated design's
// value (core/elaborate.js's nodes), with its width and the sign it carries, at the widths and with the extensions
// Silinx's simulator evaluates it with (core/interp.js: evalE, evalBin, evalUn). Isomorphic ES module.
import { bitpos } from './interp.js';
import * as V from './values.js';
import { wideReads } from './hdl-c-wide.js';

const CMP = new Set(['==', '!=', '===', '!==', '<', '<=', '>', '>=']);
const REDUCE = new Set(['&', '~&', '|', '~|', '^', '~^', '^~', 'nand', 'nor', 'xnor']);

/** { E, W, SG, ext, dynSlice, psLo, psLoRun } of hdlToC (G: its fields by signal, clock(), isArr, fail, hex, fnOf). */
export function mountExprs(G) {
  const { field, isArr, fail, hex } = G;
  const fnOf = (...a) => G.fnOf(...a);

  // ---------------- expressions: C text of a node, with its width (w) and the sign its value carries (s)
  const W = (n) => {
    switch (n.k) {
      case 'c': return n.val.w;
      case 'sig': return n.sig.t.w;
      case 'bin': return CMP.has(n.o) || n.o === '&&' || n.o === '||' ? 1 : (n.ew || n.t.w);
      case 'un': return n.o === '!' || REDUCE.has(n.o) ? 1 : (n.ew || n.t.w);
      case 'bit': case 'edge': case 'event': return 1;
      case 'cat': return n.parts.reduce((a, p) => a + p.t.w, 0);
      default: return n.ew || n.t.w;
    }
  };
  const SG = (n) => {
    switch (n.k) {
      case 'c': return !!n.val.s;
      case 'sig': return !!n.sig.t.s;
      case 'bin': return CMP.has(n.o) || n.o === '&&' || n.o === '||' ? false : !!(n.es ?? n.t.s);
      case 'un': return n.o === '!' || REDUCE.has(n.o) ? false : !!(n.es ?? n.t.s);
      case 'cond': return n.vh ? !!n.t.s : !!(n.es ?? n.t.s);
      case 'bit': case 'edge': case 'event': return false;
      default: return !!n.t?.s;
    }
  };
  // (an index, a bound: its value with its own sign, as the simulator reads it: a 3-bit k[2:0] of 7 is 7, #1530)
  const reads = wideReads({ W, psLo, fail });
  const idx = (n, ctx) => {
    reads(n);
    known(n, 'as an index');
    return SG(n) ? `ap_s(${E(n, ctx)}, ${W(n)})` : `(int64_t)${E(n, ctx)}`;
  };
  // (the values are kept at their width: to the same width, as they are)
  const ext = (n, ctx, to, s) => { const w = W(n); const x = E(n, ctx); return w === to ? x : `ap_x(${x}, ${w}, ${to}, ${s ? 1 : 0})`; };
  // ---------------- the x and the z of the constants (#9694): the model's own values have none
  const KNOWN = { x: 0n, z: 0n, d: 0n };
  /** The bits of the value `n` that are x or z (VHDL's '-', 'X', 'Z'…) whatever the inputs, extended to `to` bits (with
   *  its sign bit when `sign`): { x: the x and the z, z: the z, d: VHDL's '-' }. run(a, b): told of those known at run time only, a
   *  ?: whose branches' differ (a and b), an operator on an x or a z. */
  function unknown(n, to, sign, run) {
    const u = constUnknown(n, run);
    if (!u.x) return u;
    const { v, x } = V.resize({ w: W(n), v: u.z, x: u.x, s: sign }, to);
    return { x, z: x & v, d: u.d && V.resize({ w: W(n), v: u.d, x: 0n, s: false }, to).v };
  }
  function constUnknown(n, run) {
    const join = (parts) => parts.reduce((a, { u, w }) => ({ x: (a.x << BigInt(w)) | u.x, z: (a.z << BigInt(w)) | u.z, d: (a.d << BigInt(w)) | u.d }), KNOWN);
    switch (n.k) {
      case 'c': { const x = BigInt(n.val.x || 0n); return { x, z: x && x & BigInt(n.val.v), d: BigInt(n.val.d || 0n) }; }
      case 'cat': return join(n.parts.map((p) => ({ u: unknown(p, p.t.w, SG(p), run), w: p.t.w })));
      case 'repl': return n.count.k === 'c' ? join(Array(Number(n.count.val.v)).fill({ u: unknown(n.a, n.a.t.w, SG(n.a), run), w: n.a.t.w })) : KNOWN;
      case 'cond': {
        const w = W(n), sg = (b) => (n.vh ? SG(b) : SG(n));
        const a = unknown(n.a, w, sg(n.a), run), b = unknown(n.b, w, sg(n.b), run);
        if (a.x === b.x && a.z === b.z && a.d === b.d) return a;
        run(a, b);
        return KNOWN;
      }
      case 'conv': {
        const u = unknown(n.a, n.t.w, !!n.ext, run);
        if (!n.sres || n.t.w >= W(n.a)) return u;
        const all = unknown(n.a, W(n.a), !!n.ext, run);
        if (all.x) run(all, KNOWN);   // (numeric_std's resize to fewer bits moves the sign bit)
        return KNOWN;
      }
      default:
        if (onUnknown(n)) run({ x: 1n, z: 1n }, KNOWN);
        return KNOWN;
    }
  }
  const exact = (n) => n.k === 'bin' && (n.vh || n.o === '===' || n.o === '!==');   // (0 or 1, whatever its operands)
  /** Whether the value `n` is computed on a constant with an x or a z. */
  function onUnknown(n) {
    if (!n || exact(n)) return false;
    if (n.k === 'c') return !!n.val?.x;
    return [n.a, n.b, n.c, n.base, n.index, n.start, n.left, n.right, ...(n.parts || []), ...(n.args || [])].some((m) => m?.k && onUnknown(m));
  }
  // ---------------- a value computed on an x or a z has no meaning in C: refused, never read as a number (#9703)
  const vague = new WeakMap();
  function isVague(n) {
    if (!vague.has(n)) {
      let run = false;
      const u = unknown(n, W(n), SG(n), () => { run = true; });
      vague.set(n, !!u.x || run);
    }
    return vague.get(n);
  }
  /** Refused when the value `n`, used as `what` says, has an x or a z whatever the inputs, or may have one. */
  const known = (n, what) => { if (isVague(n)) fail(`an x or a z ${what} cannot be modelled`, n); };
  /** Whether a bit of the value `n` may be a z, not driven (en ? d : 1'bz): given as 0. */
  function undriven(n) {
    switch (n.k) {
      case 'c': return !!(n.val.x && BigInt(n.val.x) & BigInt(n.val.v));
      case 'cat': return n.parts.some(undriven);
      case 'cond': return undriven(n.a) || undriven(n.b);
      case 'repl': case 'conv': return undriven(n.a);
      default: return false;
    }
  }
  // (a shift or a product of 8 or 16-bit values: in 64 bits, not in the int C would promote them to, #9703)
  const wide = (x) => `(uint64_t)${x}`;
  const sv = (n, ctx) => (n.sig === G.clock() && ctx.clockedPhase ? '1' : `s->${field.get(n.sig)}`);
  /** The bits of a part `n` of its base, from the position lo known here: those outside it 0. */
  const part = (n, lo, ctx) => (n.t.w < 1 ? '0' : lo >= 0 && lo < W(n.base) ? `ap_m(${E(n.base, ctx)} >> ${lo}, ${n.t.w})` : `ap_get(${E(n.base, ctx)}, ${lo}, ${n.t.w})`);
  function E(n, ctx) {
    switch (n.k) {
      case 'c': {
        if (Array.isArray(n.val) || n.val.v === undefined) fail('a constant that is not a number (an array, a string, a real)', n);
        return hex(BigInt(n.val.v) & ~BigInt(n.val.x || 0n), n.val.w);   // (an unknown bit is 0, a z too, #9703)
      }
      case 'sig':
        if (isArr(n.sig)) fail(`the whole array '${n.sig.name}' read: only its elements can be modelled`, n);
        return sv(n, ctx);
      case 'loc': return ctx.local(n);
      case 'edge': case 'event': return ctx.clockedPhase && n.sig === G.clock() ? '1' : '0';
      case 'bit': {
        const b = E(n.base, ctx);
        known(n.index, 'as an index');
        if (n.index.k === 'c') { const p = bitpos(n.base.t, V.toNum(n.index.val)); return p < 0 || p >= W(n.base) ? '0' : `((${b} >> ${p}) & 1)`; }   // (none outside it, #9733)
        const i = idx(n.index, ctx);
        const p = n.base.t.desc ? `(${i} - (${n.base.t.right}))` : `((${n.base.t.right}) - ${i})`;
        return `((uint64_t)${p} < ${W(n.base)} ? (${b} >> ${p}) & 1 : 0)`;
      }
      case 'slice': return part(n, n.lo, ctx);
      case 'dslice': {
        for (const x of [n.left, n.right]) known(x, 'as an index');
        if (n.left.k === 'c' && n.right.k === 'c') {
          const p1 = bitpos(n.base.t, V.toNum(n.left.val)), p2 = bitpos(n.base.t, V.toNum(n.right.val));
          return part(n, Math.min(p1, p2), ctx);
        }
        // (bounds known at run time: its bits from the lower position, as many as the bounds say, at its type's width; a
        // VHDL null slice has none)
        const d = dynSlice(n.base.t, n.left, n.right, ctx);
        const bits = `ap_dsl(${E(n.base, ctx)}, ${d.p1}, ${d.p2}, ${n.t.w})`;
        // (a signed one: its sign copied past its length, #10716)
        const x = n.dyn && n.t.s ? `ap_x(${bits}, (int)((${d.p1}) < (${d.p2}) ? (${d.p2}) - (${d.p1}) : (${d.p1}) - (${d.p2})) + 1, ${n.t.w}, 1)` : bits;
        return n.dir ? `(${idx(n.left, ctx)} ${n.dir === 'to' ? '<=' : '>='} ${idx(n.right, ctx)} ? ${x} : 0)` : x;
      }
      case 'pslice': {
        known(n.start, 'as an index');
        if (n.start.k === 'c') return part(n, psLo(n.base.t, V.toNum(n.start.val), n.t.w, n.dir), ctx);
        return `ap_get(${E(n.base, ctx)}, ${psLoRun(n.base.t, n.start, n.t.w, n.dir, ctx)}, ${n.t.w})`;   // (past the vector too, #9783)
      }
      case 'elem': {
        const a = n.base;
        if (a.k !== 'sig' || !isArr(a.sig)) fail('an element of an array that is not a signal', n);
        const i = `(${idx(n.index, ctx)} - (${a.t.lo ?? 0}))`;   // (a port's own bounds, #10268)
        return `((uint64_t)${i} < ${a.sig.t.len} ? s->${field.get(a.sig)}[${i}] : 0)`;
      }
      case 'cat': {
        let off = 0;
        const parts = [];
        for (const p of [...n.parts].reverse()) { if (p.t.w && off < 64) parts.push(`(${wide(ext(p, ctx, p.t.w, SG(p)))} << ${off})`); off += p.t.w; }
        return parts.length ? `ap_m(${parts.join(' | ')}, ${off})` : '0';
      }
      case 'repl': {
        if (n.count.k !== 'c') fail('a replication of a count that is not a constant', n);
        const k = Number(n.count.val.v), w = n.a.t.w, x = ext(n.a, ctx, w, SG(n.a));
        return `ap_m(${Array.from({ length: w ? Math.min(k, Math.ceil(64 / w)) : 0 }, (_, j) => `(${wide(x)} << ${j * w})`).join(' | ') || '0'}, ${k * w})`;
      }
      case 'conv': {
        if (n.t.kind === 'real') fail('a real value', n);
        if (n.sres && n.t.w < W(n.a)) return `ap_m((${E(n.a, ctx)} >> ${W(n.a) - 1} << ${n.t.w - 1}) | ap_m(${E(n.a, ctx)}, ${n.t.w - 1}), ${n.t.w})`;
        return ext(n.a, ctx, n.t.w, !!n.ext);
      }
      case 'cond': {
        known(n.c, 'as a condition');
        const w = W(n), s = SG(n);
        const c = `(${E(n.c, ctx)}) != 0`;
        if (n.vh) return `(${c} ? ${ext(n.a, ctx, w, SG(n.a))} : ${ext(n.b, ctx, w, SG(n.b))})`;
        return `(${c} ? ${ext(n.a, ctx, w, s)} : ${ext(n.b, ctx, w, s)})`;
      }
      case 'un': {
        const w = W(n), s = SG(n);
        known(n.a, n.o === '!' ? 'as a condition' : `in an operation (${n.o})`);
        switch (n.o) {
          case '~': return `ap_m(~${ext(n.a, ctx, w, s)}, ${w})`;
          case '-': return `ap_m(-${ext(n.a, ctx, w, s)}, ${w})`;
          case '!': return `(uint64_t)(${E(n.a, ctx)} == 0)`;
          case 'abs': return `ap_m((uint64_t)(ap_s(${ext(n.a, ctx, w, s)}, ${w}) < 0 ? -ap_s(${ext(n.a, ctx, w, s)}, ${w}) : ap_s(${ext(n.a, ctx, w, s)}, ${w})), ${w})`;
        }
        const a = E(n.a, ctx), aw = W(n.a), all = `ap_m(~0ULL, ${aw})`;
        switch (n.o) {
          case '&': return `(uint64_t)(${a} == ${all})`;
          case '~&': case 'nand': return `(uint64_t)(${a} != ${all})`;
          case '|': return `(uint64_t)(${a} != 0)`;
          case '~|': case 'nor': return `(uint64_t)(${a} == 0)`;
          case '^': return `ap_par(${a})`;
          case '~^': case '^~': case 'xnor': return `(ap_par(${a}) ^ 1)`;
          default: fail(`the operator '${n.o}' cannot be modelled yet`, n);
        }
        return null;
      }
      case 'bin': return B(n, ctx);
      case 'call': {
        const f = n.fn;
        if (!f?.body || n.outTargets) fail(`a call of ${f?.name ? `'${f.name}'` : 'a subprogram'} with output arguments cannot be modelled yet`, n);
        if (f.retT?.kind === 'real' || f.retT?.kind === 'str' || f.retT?.kind === 'array') fail(`'${f.name}' returns a value that is not a number`, n);
        const args = f.params.map((p, k) => (n.args[k] ? ext(n.args[k], ctx, p.t.w, SG(n.args[k])) : '0'));
        return `${fnOf(f)}(s${args.map((a) => `, ${a}`).join('')})`;
      }
      default: fail(`'${n.k}' cannot be modelled in C`, n);
    }
    return null;
  }
  function B(n, ctx) {
    const o = n.o;
    if (n.fp) fail('a real value', n);
    if (o === '&&' || o === '||') for (const x of [n.a, n.b]) known(x, 'as a condition');
    if (o === '&&' || o === '||') return `(uint64_t)((${E(n.a, ctx)}) != 0 ${o} (${E(n.b, ctx)}) != 0)`;
    if (CMP.has(o)) {
      const os = !!(n.a.t.s && n.b.t.s), cw = Math.max(n.cw || 0, W(n.a), W(n.b));
      // (the comparisons that tell an x or a z from a 0 and a 1, as the simulator's evalBin1 makes them: ===, !==, VHDL's
      // = and /=, and ?= and ?/=, whose '-' is a wildcard, #9694, #9708)
      if (exact(n)) {
        if (n.match === 'std' && W(n.a) !== W(n.b)) return '0';   // (operands of different lengths match never)
        const run = () => fail(`a comparison with an x or a z chosen at run time cannot be modelled`, n);
        const a = unknown(n.a, cw, os, run), b = unknown(n.b, cw, os, run);
        if (a.x || b.x) {
          const all = (1n << BigInt(cw)) - 1n, dash = n.match ? a.d | b.d : 0n, bad = n.match ? (a.x | b.x) & ~dash : 0n;
          const care = all & ~(dash | bad), ne = o === '!=' || o === '!==';
          // (?= with an x or a z that is no '-': 0 or unknown, given as 0; ?/=: 1 where a known bit differs, else unknown)
          if (bad && (!ne || n.match === 'num')) return '0';
          if (!n.match && ((a.x ^ b.x) | (a.z ^ b.z) | (a.d ^ b.d)) & care) return ne ? '1' : '0';
          if (!care) return ne ? '0' : '1';
          return `(uint64_t)((${ext(n.a, ctx, cw, os)} & ${hex(care, cw)}) ${ne ? '!=' : '=='} (${ext(n.b, ctx, cw, os)} & ${hex(care, cw)}))`;
        }
      }
      if (!exact(n)) for (const x of [n.a, n.b]) known(x, `in a comparison (${o})`);
      const A = ext(n.a, ctx, cw, os), Bx = ext(n.b, ctx, cw, os);
      const op = { '==': '==', '!=': '!=', '===': '==', '!==': '!=', '<': '<', '<=': '<=', '>': '>', '>=': '>=' }[o];
      return os && !['==', '!='].includes(op) ? `(uint64_t)(ap_s(${A}, ${cw}) ${op} ap_s(${Bx}, ${cw}))` : `(uint64_t)(${A} ${op} ${Bx})`;
    }
    const shift = ['<<', '<<<', '>>', '>>>', 'rol', 'ror'].includes(o);
    if (shift) known(n.b, 'as a shift amount');
    else if (o !== '&' && o !== '|') for (const x of [n.a, n.b]) known(x, `in an operation (${o})`);   // (& and |: a 0 or a 1 decides, the rest is unknown, 0)
    const w = n.ew || n.t.w, s = !!(n.es ?? n.t.s);
    const A = ext(n.a, ctx, w, s);
    if (shift) {
      if (n.vs && n.fill) fail('a VHDL shift with a fill value', n);
      const k = `ap_m(${E(n.b, ctx)}, ${W(n.b)})`;
      // (VHDL: an amount below 0 shifts the other way, rotations by the amount modulo the width)
      if (n.vs) return `ap_vsh(${['<<', '>>', '<<<', '>>>', 'rol', 'ror'].indexOf(o)}, ${A}, ${n.b.t.s ? `ap_s(${E(n.b, ctx)}, ${W(n.b)})` : `(int64_t)${k}`}, ${w})`;
      if (o === '<<' || o === '<<<') return `ap_shl(${A}, ${k}, ${w})`;
      if (o === '>>' || o === '>>>') return `ap_shr(${A}, ${k}, ${w}, ${o === '>>>' && s ? 1 : 0})`;
      return o === 'rol' ? `ap_m((${wide(A)} << (${k} % ${w})) | (${A} >> ((${w} - ${k} % ${w}) % ${w})), ${w})` : `ap_m((${A} >> (${k} % ${w})) | (${wide(A)} << ((${w} - ${k} % ${w}) % ${w})), ${w})`;
    }
    const Bx = ext(n.b, ctx, w, s);
    switch (o) {
      case '+': case '-': return `ap_m(${A} ${o} ${Bx}, ${w})`;
      case '*': return `ap_m(${wide(A)} * ${Bx}, ${w})`;
      case '&': case '|': case '^': return `(${A} ${o} ${Bx})`;
      case '~^': case 'xnor': return `ap_m(~(${A} ^ ${Bx}), ${w})`;
      case 'nand': return `ap_m(~(${A} & ${Bx}), ${w})`;
      case 'nor': return `ap_m(~(${A} | ${Bx}), ${w})`;
      case '/': return s ? `(${Bx} ? ap_m((uint64_t)(ap_s(${A}, ${w}) / ap_s(${Bx}, ${w})), ${w}) : 0)` : `(${Bx} ? ${A} / ${Bx} : 0)`;
      case '%': case 'rem': return s ? `(${Bx} ? ap_m((uint64_t)(ap_s(${A}, ${w}) % ap_s(${Bx}, ${w})), ${w}) : 0)` : `(${Bx} ? ${A} % ${Bx} : 0)`;
      case 'mod': return s ? `(${Bx} ? ap_m((uint64_t)((ap_s(${A}, ${w}) % ap_s(${Bx}, ${w}) + ap_s(${Bx}, ${w})) % ap_s(${Bx}, ${w})), ${w}) : 0)` : `(${Bx} ? ${A} % ${Bx} : 0)`;
      default: fail(`the operator '${o}' cannot be modelled yet`, n);
    }
    return null;
  }

  // (a part-select's lowest bit: Verilog's [start +: w] / [start -: w], at run time a C expression)
  function psLo(t, st, w, dir) { const b = dir === '+' ? st + w - 1 : st - w + 1; return Math.min(bitpos(t, st), bitpos(t, b)); }
  function psLoRun(t, start, w, dir, ctx) {
    const i = idx(start, ctx);
    const b = dir === '+' ? `(${i} + ${w - 1})` : `(${i} - ${w - 1})`;
    const pos = (x) => (t.desc ? `(${x} - (${t.right}))` : `((${t.right}) - ${x})`);
    return `(${pos(i)} < ${pos(b)} ? ${pos(i)} : ${pos(b)})`;
  }
  function dynSlice(t, l, r, ctx) {
    const pos = (x) => { const i = idx(x, ctx); return t.desc ? `(${i} - (${t.right}))` : `((${t.right}) - ${i})`; };
    return { p1: pos(l), p2: pos(r) };
  }
  // (what a statement reads: `need` low bits of the value, all of them by default, none from bit 64 on, #9888)
  const read = (n, ctx, need) => { reads(n, need); return E(n, ctx); };
  const readExt = (n, ctx, to, s) => { reads(n, to); return ext(n, ctx, to, s); };
  return { E: read, W, SG, ext: readExt, idx, dynSlice, psLo, psLoRun, unknown, known, undriven };
}
