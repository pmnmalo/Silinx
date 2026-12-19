// Silinx - the interpreter's assignments (#405: out of interp.js, #9110): an assignment's target resolved to its writes
// ({ sig | loc (in the frame fr), elem, lo, w, t }), a container's new value after a write, and the assignments (blocking,
// non-blocking, with a delay, a VHDL signal's with its delay mechanism; a Verilog intra-assignment delay). interp.js
// re-exports what its importers read.
import * as V from './values.js';
import { svClasses } from './verilog/sv-interfaces-lazy.js';
import { locAssign, locWrite } from './interp-locals.js';
import { toStr } from './interp-format.js';
import { SimError, bitpos, dasliceRange, evalE, indexError, isStr, locFrame, nullSlice, psliceLo } from './interp.js';

// ---------------- assignment targets ----------------
// Resolve an L-target to a list of writes { sig | loc (in the frame fr), elem, lo, w, t }
const TWO = { two: true };   // (a write to a 2-state variable, #8805: applyWrite's)
export function resolveTarget(L, ctx, out) {
  switch (L.k) {
    case 'sig': out.push({ sig: L.sig, elem: null, lo: 0, w: L.t.w, whole: true, ...(L.t.two ? TWO : {}) }); return;
    case 'loc': out.push({ loc: L.i, fr: locFrame(L, ctx), elem: null, lo: 0, w: L.t.w, whole: true, ...(L.t.two ? TWO : {}) }); return;
    case 'cat': for (const p of L.parts) resolveTarget(p, ctx, out); return;
    case 'svc': svClasses(SimError).svcTarget(L, ctx, out); return;   // (a class's property, #8804)
    case 'elem': {
      const base = [];
      resolveTarget(L.base, ctx, base);
      const b = base[0];
      const i = evalE(L.index, ctx);
      if (i.x) { out.push({ ...b, invalid: true, w: L.t.w }); return; }
      const wr = { ...b, elem: V.toNum(i) - L.base.t.lo, lo: 0, w: L.t.w, whole: false, ...(L.t.two ? TWO : {}) };
      if (L.chk && (wr.elem < 0 || wr.elem >= L.base.t.len)) throw indexError(V.toNum(i), L.base.t);
      // element of an element (arrays of arrays, records): the outer indices form a path
      if (b.elem != null) wr.path = [...(b.path || []), b.elem];
      wr.sub = L.t.kind === 'array';   // the element is itself an array / record
      out.push(wr);
      return;
    }
    case 'aslice': case 'daslice': {   // a slice of an array (#11): one write per element
      const base = [];
      resolveTarget(L.base, ctx, base);
      const b = base[0];
      const rg = L.k === 'aslice' ? { off: L.off, len: L.t.len } : dasliceRange(L, ctx);
      if (!rg) { out.push({ ...b, invalid: true, w: L.t.elem.w }); return; }
      for (let j = 0; j < rg.len; j++) {
        const elem = rg.off + j;
        if (elem < 0 || elem >= L.base.t.len) { out.push({ ...b, invalid: true, w: L.t.elem.w }); continue; }
        const wr = { ...b, elem, lo: 0, w: L.t.elem.w, whole: false, sub: L.t.elem.kind === 'array', ...(L.t.elem.two ? TWO : {}) };
        if (b.elem != null) wr.path = [...(b.path || []), b.elem];
        out.push(wr);
      }
      return;
    }
    case 'chr': {
      const base = [];
      resolveTarget(L.base, ctx, base);
      const i = evalE(L.index, ctx);
      out.push({ ...base[0], chr: i.x ? -1 : V.toNum(i) - 1, whole: false });
      return;
    }
    case 'bit': case 'slice': case 'dslice': case 'pslice': {
      const base = [];
      resolveTarget(L.base, ctx, base);
      const b = base[0];
      let lo, w = L.t.w;
      if (L.k === 'slice') lo = L.lo;
      else if (L.k === 'bit') {
        const i = evalE(L.index, ctx);
        if (i.x) { out.push({ ...b, invalid: true, w }); return; }
        lo = bitpos(L.base.t, V.toNum(i));
        if (L.chk && (lo < 0 || lo >= L.base.t.w)) throw indexError(V.toNum(i), L.base.t);
      } else if (L.k === 'pslice') {
        const st = evalE(L.start, ctx);
        if (st.x) { out.push({ ...b, invalid: true, w }); return; }
        lo = psliceLo(L.base.t, V.toNum(st), w, L.dir);
      } else {
        const l = evalE(L.left, ctx), r = evalE(L.right, ctx);
        if (L.dir && !l.x && !r.x && nullSlice(L.dir, V.toNum(l), V.toNum(r))) return;   // (a VHDL null slice: nothing written)
        const p1 = bitpos(L.base.t, V.toNum(l)), p2 = bitpos(L.base.t, V.toNum(r));
        lo = Math.min(p1, p2); w = Math.abs(p1 - p2) + 1;
      }
      out.push({ ...b, lo: b.lo + lo, w, whole: false, sub: false, bitsOf: b.whole ? null : b });
      return;
    }
  }
  throw new SimError(`invalid assignment target ${L.k}`);
}

// New value of one array element after applying write wr (wr.elem) with value val.
export function applyElem(old, wr, val) {
  if (wr.two) val = V.twoState(val);   // (#8805)
  if (wr.sub || Array.isArray(old) || isStr(old) || V.isObj(old)) return Array.isArray(val) ? val.slice() : val;   // (a class handle, #8804)   // (a string element: SystemVerilog's, #8782)
  return wr.lo === 0 && wr.w === old.w ? { ...V.resize(val, old.w), s: old.s } : V.setBits(old, wr.lo, wr.w, V.resize(val, wr.w));
}

// Compute the new full value of a container after applying write wr with value val.
// Arrays: every container owns its array (a whole assignment stores a copy), so an element
// write may update it in place (inPlace) instead of copying the whole memory.
export function applyWrite(cur, wr, val, inPlace = false) {
  if (wr.two) val = V.twoState(val);   // (a 2-state variable's bits: an x or a z 0, #8805)
  if (wr.chr != null) {   // s(i) := c
    const str = toStr(cur);
    if (wr.chr < 0 || wr.chr >= str.length) throw new SimError(`index ${wr.chr + 1} out of range for a string of length ${str.length}`);
    return { str: str.slice(0, wr.chr) + String.fromCharCode(Number(val.v & 255n)) + str.slice(wr.chr + 1) };
  }
  if (wr.path) {   // nested element: copy the containers along the path (they may be shared)
    const [k, ...rest] = wr.path;
    if (!Array.isArray(cur) || k < 0 || k >= cur.length) return cur;
    const arr = inPlace ? cur : cur.slice();
    arr[k] = applyWrite(arr[k], { ...wr, path: rest.length ? rest : null }, val, false);
    return arr;
  }
  if (wr.elem != null) {
    if (!Array.isArray(cur) || wr.elem < 0 || wr.elem >= cur.length) return cur;
    const arr = inPlace ? cur : cur.slice();
    arr[wr.elem] = applyElem(arr[wr.elem], wr, val);
    return arr;
  }
  // (a value of the container's width and sign is stored as it is: values are never changed in place, and a
  // netlist primitive's 0 / 1 stays the shared constant its inputs are compared with, #695)
  if (wr.whole) return Array.isArray(val) ? val.slice() : isStr(val) || val instanceof Map || V.isObj(val) || val.real !== undefined || cur?.real !== undefined ? val : V.resize(val, cur.w, cur.s);
  return V.setBits(cur, wr.lo, wr.w, V.resize(val, wr.w));
}

// Evaluate an assignment: the value split over the resolved writes, and the delay (ps).
function prepAssign(s, ctx) {
  const val = evalE(s.value, ctx);
  const writes = [];
  resolveTarget(s.target, ctx, writes);
  // Split the value for concatenation targets (MSB part first).
  let parts;
  if (s.target.k === 'aslice' || s.target.k === 'daslice') parts = writes.map((_, k) => (Array.isArray(val) ? val[k] : val));   // element by element
  else if (writes.length === 1) parts = [val];
  else {
    const total = writes.reduce((a, w) => a + w.w, 0);
    const v = V.resize(val, total);
    let off = total;
    parts = writes.map(w => { off -= w.w; return V.getBits(v, off, w.w); });
  }
  let delay = 0;
  if (s.delay) {
    const d = evalE(s.delay, ctx);
    delay = (d.real ?? V.toNum(d)) * (s.delayUnit || 1);
    if (s.prec) delay = Math.round(delay / s.prec) * s.prec;
  }
  return { writes, parts, delay };
}

export function doAssign(s, ctx) {
  const { writes, parts, delay } = prepAssign(s, ctx);
  if (s.rng) {   // VHDL integer subtype: the value must be in its range
    const v = parts[0], x = v.x ? null : Number(V.toBig(v));
    if (x !== null && (x < s.rng[0] || x > s.rng[1])) throw new SimError(`value ${x} out of range ${s.rng[0]} to ${s.rng[1]}`);
  }
  let mech = null;
  if (s.inertial) mech = { mech: 'inertial', cont: false, reject: null };
  if (s.vh) {
    mech = { mech: s.mech, cont: s.cont, reject: null };
    if (s.reject) { const r = evalE(s.reject, ctx); mech.reject = (r.real ?? V.toNum(r)) * (s.delayUnit || 1); }
  }
  writes.forEach((wr, k) => {
    if (wr.invalid) return; // X index: no effect
    if (wr.loc != null) { locAssign(wr, parts[k], ctx.sim, s.nbl); return; }
    if (!ctx.sim) throw new SimError(`cannot assign signal '${wr.sig.name}' in a constant expression`);
    // a queued array value must not change if the source container is updated in place later
    const v = Array.isArray(parts[k]) ? parts[k].slice() : parts[k];
    if (delay > 0) ctx.sim.after(wr, v, delay, s.nb, mech);
    else if (s.nb) { if (mech) ctx.sim.preempt(wr, v, ctx.sim.now, mech, null); ctx.sim.nba(wr, v); }
    else ctx.sim.write(wr, v);
  });
}

// Verilog blocking assignment with an intra-assignment delay (`a = #5 b;`): sample the value,
// suspend the process for the delay, then assign.
export function* doAssignIntra(s, ctx) {
  const { writes, parts, delay } = prepAssign(s, ctx);
  yield { delay };
  writes.forEach((wr, k) => {
    if (wr.invalid) return;
    if (wr.loc != null) { locWrite(wr, parts[k], ctx.sim); return; }
    if (!ctx.sim) throw new SimError(`cannot assign signal '${wr.sig.name}' in a constant expression`);
    ctx.sim.write(wr, parts[k]);
  });
}
