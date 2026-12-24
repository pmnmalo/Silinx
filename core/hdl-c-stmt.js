// Silinx (#1530): HDL to C, the statements (out of hdlToC in core/hdl-c.js): the C of a process's or a function's body
// (core/elaborate.js's statements): a signal assigned into nx (the next values: VHDL's signals, Verilog's nonblocking
// assignments) or now and into nx (a blocking one), a variable now; the functions as C functions. Isomorphic.
import { bitpos } from './interp.js';
import * as V from './values.js';

/** { S, fnOf, fnTexts, take } of hdlToC (G: its fields by signal, isArr, fail, hex, id, name and the expressions). */
export function mountStmts(G) {
  const { field, isArr, fail, at, hex, id, name, E, W, SG, ext, idx, dynSlice, psLo, psLoRun, unknown, known, undriven } = G;

  // ---------------- statements: the C of a process's body; a signal written into nx (the next values), a variable now
  let lines = [];
  // ---------------- the functions: a C function each (its variables a frame of its own, made at each call)
  const fnNames = new Map(), fnTexts = [], making = new Set();
  function fnOf(f) {
    if (fnNames.has(f)) return fnNames.get(f);
    if (making.has(f)) fail(`'${f.name}' calls itself: recursion cannot be modelled`, f);
    making.add(f);
    const nm = `ap_f${fnNames.size}_${id(f.name || 'fn')}`;
    const fr = f.frameInit ? f.frameInit() : [];
    const saved = lines, caller = at.stmt;
    lines = [];
    const fctx = {
      clockedPhase: false,
      local: (x) => { if (x.up != null) fail('a variable of an enclosing subprogram', x); return `v[${x.i}]`; },
      var: (i) => `v[${i}]`,
      ret: (x) => (x ? `return ${ext(x, fctx, f.retT.w, SG(x))};` : 'return 0;'),
    };
    S(f.body, fctx, '  ');
    const body = lines;
    lines = saved;
    at.stmt = caller;
    const T = `${id(name)}_t`;
    for (const x of [`/* function ${f.name} */`, `static uint64_t ${nm}(${T} *s${f.params.map((p, k) => `, uint64_t a${k}`).join('')}) {`,
      `  uint64_t v[${Math.max(1, fr.length)}] = { ${fr.length ? fr.map((x) => (x && x.v !== undefined ? hex(x.x ? BigInt(x.v) & ~BigInt(x.x) : x.v, x.w || 64) : '0')).join(', ') : '0'} };`,
      '  (void)s;', ...f.params.map((p, k) => `  v[${p.i}] = a${k};`), ...body, `  return ${f.retSlot != null ? `v[${f.retSlot}]` : '0'};`, '}', '']) fnTexts.push(x);
    making.delete(f);
    fnNames.set(f, nm);
    return nm;
  }
  function lv(L, ctx) {   // { get: text read now, set: (value text, value width, sign) -> statement text }
    switch (L.k) {
      case 'sig': {
        if (isArr(L.sig)) fail(`the whole array '${L.sig.name}' assigned: only its elements can be modelled`, L);
        const f = field.get(L.sig), w = L.sig.t.w;
        return { w, set: (v, nb) => (nb ? `nx->${f} = ${v};` : `s->${f} = nx->${f} = ${v};`), base: (nb) => (nb ? `nx->${f}` : `s->${f}`), within: (st) => st };
      }
      case 'loc': return { w: L.t.w, set: (v) => `${ctx.local(L)} = ${v};`, base: () => ctx.local(L), within: (st) => st, local: true };
      case 'bit': case 'slice': case 'dslice': case 'pslice': {
        // (a part of a part: their positions added, in the signal, variable or array element that holds them, #9721)
        const b = lv(L.base, ctx), of = b.part || { at: b, lo: 0 };
        for (const x of [L.index, L.left, L.right, L.start]) if (x?.k) known(x, 'as an index');
        let lo, w = L.t.w, run = null, unless = '';
        if (L.k === 'bit') {
          w = 1;
          if (L.index.k !== 'c') {
            const i = idx(L.index, ctx);
            lo = L.base.t.desc ? `(${i} - (${L.base.t.right}))` : `((${L.base.t.right}) - ${i})`;
          } else lo = bitpos(L.base.t, Number(L.index.val.v));
        } else if (L.k === 'slice') lo = L.lo;
        else if (L.k === 'pslice') lo = L.start.k === 'c' ? psLo(L.base.t, Number(V.toBig(L.start.val)), w, L.dir) : psLoRun(L.base.t, L.start, w, L.dir, ctx);
        else if (L.left.k === 'c' && L.right.k === 'c') lo = Math.min(bitpos(L.base.t, Number(L.left.val.v)), bitpos(L.base.t, Number(L.right.val.v)));
        else {   // (bounds known at run time: as many bits as they say; VHDL's null slice writes none)
          const d = dynSlice(L.base.t, L.left, L.right, ctx);
          lo = `(${d.p1} < ${d.p2} ? ${d.p1} : ${d.p2})`;
          run = `(int)((${d.p1} < ${d.p2} ? ${d.p2} - ${d.p1} : ${d.p1} - ${d.p2}) + 1)`;
          w = of.at.w;   // (its type's width is a guess, made with the signals' initial values: the value is cut by `run`)
          if (L.dir) unless = `if (${idx(L.left, ctx)} ${L.dir === 'to' ? '<=' : '>='} ${idx(L.right, ctx)}) `;
        }
        const { at } = of, still = typeof lo === 'number' && typeof of.lo === 'number';
        const pos = still ? of.lo + lo : of.lo === 0 ? lo : `(${of.lo} + ${lo})`;
        if (at.w > 64 && !(still && pos + w <= 64)) fail(`a part of a value of ${at.w} bits: a C model's values have at most 64`, L);
        return { w, part: { at, lo: pos, run }, set: (v, nb) => {
          const t = at.base(nb);
          const upd = still && pos >= 0 && pos + w <= at.w ? `ap_m((${t} & ~(ap_m(~0ULL, ${w}) << ${pos})) | (ap_m(${v}, ${w}) << ${pos}), ${at.w})` : `ap_put(${t}, ${v}, ${pos}, ${run || w}, ${at.w})`;
          return at.within(`${unless}${at.local ? `${t} = ${upd};` : nb ? `${t} = ${upd};` : `s->${t.slice(3)} = nx->${t.slice(3)} = ${upd};`}`);
        } };
      }
      case 'elem': {
        const a = L.base;
        if (a.k !== 'sig' || !isArr(a.sig)) fail('an element of an array that is not a signal', L);
        const f = field.get(a.sig), i = `(${idx(L.index, ctx)} - (${a.t.lo ?? 0}))`;
        const base = (nb) => `${nb ? 'nx' : 's'}->${f}[ap_i]`, within = (st) => `{ int64_t ap_i = ${i}; if ((uint64_t)ap_i < ${a.sig.t.len}) { ${st} } }`;
        return { w: L.t.w, base, within, set: (v, nb) => within(`${nb ? base(true) : `${base(false)} = nx->${f}[ap_i]`} = ${v};`) };
      }
      case 'cat': {
        const parts = L.parts.map((p) => lv(p, ctx));
        if (parts.some((p) => p.part?.run)) fail('a slice of a width known at run time only, in a group of targets, cannot be modelled', L);
        const total = parts.reduce((a, p) => a + p.w, 0);
        return { w: total, cat: parts };
      }
      default: fail(`an assignment to '${L.k}' cannot be modelled`, L);
    }
    return null;
  }
  function S(s, ctx, ind) {
    if (!s) return;
    if (s.loc) at.stmt = s;   // (the line of what an expression of it cannot say)
    switch (s.k) {
      case 'blk': for (const x of s.stmts || []) S(x, ctx, ind); return;
      case 'null': return;
      case 'asg': {
        if (s.delay && s.delay.k !== 'c') fail('an assignment with a delay that is not a constant', s);
        const nb = !!s.nb && s.target.k !== 'loc';
        const T = lv(s.target, ctx);
        if (undriven(s.value)) lines.push(`${ind}/* not driven (z) in some cases or bits: given as 0 */`);
        const vw = W(s.value), vs = SG(s.value), vx = E(s.value, ctx, T.w);
        if (T.cat) {
          lines.push(`${ind}{ uint64_t ap_v = ap_x(${vx}, ${vw}, ${T.w}, ${vs ? 1 : 0});`);
          // (a group of more than 64 bits: those from 64 on are its value's sign, or 0)
          const from = (o) => (T.w > 64 && vs ? `(uint64_t)((int64_t)ap_v >> ${Math.min(o, 63)})` : o >= 64 ? '0' : `ap_v >> ${o}`);
          let off = T.w;
          for (const p of T.cat) { off -= p.w; lines.push(`${ind}  ${p.set(`ap_m(${from(off)}, ${p.w})`, nb)}`); }
          lines.push(`${ind}}`);
          return;
        }
        lines.push(`${ind}${T.set(vw === T.w && (!vs || T.w === vw) ? vx : `ap_x(${vx}, ${vw}, ${T.w}, ${vs ? 1 : 0})`, nb)}`);
        return;
      }
      case 'if':
        known(s.c, 'as a condition');
        lines.push(`${ind}if ((${E(s.c, ctx)}) != 0) {`);
        S(s.then, ctx, `${ind}  `);
        if (s.else) { lines.push(`${ind}} else {`); S(s.else, ctx, `${ind}  `); }
        lines.push(`${ind}}`);
        return;
      case 'case': {
        const sel = s.sel, sw = W(sel);
        let first = true;
        const cond = (ch) => {
          if (ch.range) {
            const v = `ap_s(${ext(sel, ctx, Math.max(64, sw), !!sel.t.s)}, 64)`;
            const a = E(ch.range.lo, ctx), b = E(ch.range.hi, ctx);
            return `(${v} >= (int64_t)${a} && ${v} <= (int64_t)${b}) || (${v} >= (int64_t)${b} && ${v} <= (int64_t)${a})`;
          }
          const cw = Math.max(sw, W(ch), s.cw || 0), sg = s.ss === undefined ? null : !!s.ss;
          // (the simulator's caseMatch, packages/silinx-hdl/src/values.js, on what is known here: the constants' x and z;
          // the model's own values have none, #9694)
          const run = (p, q) => { if (s.variant === 'casex' || (s.variant === 'casez' && p.z !== q.z)) fail(`a ${s.variant} with a wildcard chosen at run time cannot be modelled`, s); };
          const a = unknown(sel, cw, sg ?? SG(sel), run), b = unknown(ch, cw, sg ?? SG(ch), run);
          if (a.x || b.x) {
            const all = (1n << BigInt(cw)) - 1n;
            const care = all & ~(s.match ? a.d | b.d : s.variant === 'casex' ? a.x | b.x : s.variant === 'casez' ? a.z | b.z : 0n);
            if (((a.x ^ b.x) | (a.z ^ b.z)) & care) return '0';   // (an x or a z that is no wildcard: no value of the model's is one)
            if (!care) return '1';
            const v = ch.k === 'c' ? hex(V.resize(V.withSign({ ...ch.val, v: ch.val.v & ~(ch.val.x || 0n) }, sg ?? SG(ch)), cw).v & care, cw) : `(${ext(ch, ctx, cw, sg ?? SG(ch))} & ${hex(care, cw)})`;
            return `(${ext(sel, ctx, cw, sg ?? SG(sel))} & ${hex(care, cw)}) == ${v}`;
          }
          return `${ext(sel, ctx, cw, sg ?? SG(sel))} == ${ext(ch, ctx, cw, sg ?? SG(ch))}`;
        };
        for (const it of s.items) {
          lines.push(`${ind}${first ? '' : '} else '}if (${it.choices.map(cond).join(' || ')}) {`);
          first = false;
          S(it.body, ctx, `${ind}  `);
        }
        if (s.def) { lines.push(first ? `${ind}{` : `${ind}} else {`); S(s.def, ctx, `${ind}  `); first = false; }
        if (!first) lines.push(`${ind}}`);
        return;
      }
      case 'for':
        lines.push(`${ind}{`);
        S(s.init, ctx, `${ind}  `);
        known(s.cond, 'as a condition');
        lines.push(`${ind}  for (int ap_g = 0; (${E(s.cond, ctx)}) != 0; ) {`, `${ind}    if (++ap_g > 1000000) break;`);
        S(s.body, ctx, `${ind}    `);
        S(s.step, ctx, `${ind}    `);
        lines.push(`${ind}  }`, `${ind}}`);
        return;
      case 'forrange': {
        const a = E(s.from, ctx), b = E(s.to, ctx), v = ctx.var(s.var, s.varT);
        lines.push(`${ind}for (int64_t ap_k = ap_s(${a}, ${W(s.from)}); ${s.down ? `ap_k >= ap_s(${b}, ${W(s.to)})` : `ap_k <= ap_s(${b}, ${W(s.to)})`}; ap_k${s.down ? '--' : '++'}) {`, `${ind}  ${v} = ap_m((uint64_t)ap_k, ${s.varT.w});`);
        S(s.body, ctx, `${ind}  `);
        lines.push(`${ind}}`);
        return;
      }
      case 'while':
        known(s.cond, 'as a condition');
        lines.push(`${ind}for (int ap_g = 0; (${E(s.cond, ctx)}) != 0; ) {`, `${ind}  if (++ap_g > 1000000) break;`);
        S(s.body, ctx, `${ind}  `);
        lines.push(`${ind}}`);
        return;
      case 'exit': case 'next':
        if (s.label) fail(`a ${s.k} of a labelled loop`, s);
        if (s.c) known(s.c, 'as a condition');
        lines.push(`${ind}${s.c ? `if ((${E(s.c, ctx)}) != 0) ` : ''}${s.k === 'exit' ? 'break' : 'continue'};`);
        return;
      case 'ret': if (!ctx.ret) fail('a return outside a function', s); lines.push(`${ind}${ctx.ret(s.value)}`); return;
      case 'report': case 'assert': return;   // (no messages in the model)
      case 'wait': case 'delay': case 'event': fail('a wait (a test bench\'s): it cannot be modelled', s); break;
      default: fail(`the statement '${s.k}' cannot be modelled yet`, s);
    }
  }

  /** The lines written since the last take. */
  const take = () => { const t = lines; lines = []; return t; };
  return { S, fnOf, fnTexts, take };
}
