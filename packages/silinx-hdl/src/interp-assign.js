// Silinx - the interpreter's assignments (#405: out of interp.js, #9110): an assignment's target resolved to its writes
// ({ sig | loc (in the frame fr), elem, lo, w, t }), a container's new value after a write, and the assignments (blocking,
// non-blocking, with a delay, a VHDL signal's with its delay mechanism; a Verilog intra-assignment delay). interp.js
// re-exports what its importers read.
import * as V from './values.js';
import { svClasses } from './verilog/sv-interfaces-lazy.js';
import { locAssign, locWrite } from './interp-locals.js';
import { toStr } from './interp-format.js';
import { strAgainst, strAt, strPart } from './vhdl-strings.js';
import { SimError, bitpos, checkSlice, checkWithin, dasliceRange, evalE, indexError, isStr, locFrame, nullSlice, psliceLo } from './interp.js';

// ---------------- assignment targets ----------------
// Resolve an L-target to a list of writes { sig | loc (in the frame fr), elem, lo, w, t }
const TWO = { two: true };   // (a write to a 2-state variable, #8805: applyWrite's)
export function resolveTarget(L, ctx, out) {
  const first = out.length;
  resolve(L, ctx, out);
  // (a part's bits past the part it is of, a struct's member, change nothing, none of the next member's, IEEE 1800-2017
  // 11.5.1, #10400: those above it, those in it and those below, a write each, as a concatenation's)
  for (let k = first; k < out.length; k++) {
    const wr = out[k];
    if (!wr.within || wr.invalid || (wr.lo >= wr.within[0] && wr.lo + wr.w <= wr.within[1])) continue;
    const end = wr.lo + wr.w, lo = Math.min(Math.max(wr.lo, wr.within[0]), end), hi = Math.max(Math.min(end, wr.within[1]), lo);
    const parts = [[hi, end, true], [lo, hi, false], [wr.lo, lo, true]].filter(([from, to]) => to > from).map(([from, to, invalid]) => ({ ...wr, lo: from, w: to - from, invalid }));
    out.splice(k, 1, ...parts);
    k += parts.length - 1;
  }
}
function resolve(L, ctx, out) {
  switch (L.k) {
    case 'sig': out.push({ sig: L.sig, elem: null, lo: 0, w: L.t.w, whole: true, ...(L.t.two ? TWO : {}) }); return;
    case 'loc': out.push({ loc: L.i, fr: locFrame(L, ctx), elem: null, lo: 0, w: L.t.w, whole: true, ...(L.t.two ? TWO : {}) }); return;
    case 'cat': for (const p of L.parts) resolve(p, ctx, out); return;
    case 'svc': svClasses(SimError).svcTarget(L, ctx, out); return;   // (a class's property, #8804)
    case 'elem': {
      const base = [];
      resolve(L.base, ctx, base);
      const b = base[0];
      const i = evalE(L.index, ctx);
      const at = L.base.t.kind === 'assoc' ? svClasses(SimError).assocAt(L, i) : i.x ? null : V.toNum(i) - L.base.t.lo;   // (its key, #10467)
      if (at === null) { out.push({ ...b, invalid: true, w: L.t.w }); return; }
      const wr = { ...b, elem: at, grow: L.base.t.kind === 'queue' && !L.base.t.dyn ? L.base.t : null, lo: 0, w: L.t.w, whole: false, ...(L.t.two ? TWO : {}) };
      if (L.chk && (wr.elem < 0 || wr.elem >= L.base.t.len)) throw indexError(V.toNum(i), L.base.t);
      // element of an element (arrays of arrays, records): the outer indices form a path
      if (b.elem != null) wr.path = [...(b.path || []), b.elem];
      wr.sub = L.t.kind === 'array';   // the element is itself an array / record
      out.push(wr);
      return;
    }
    case 'aslice': case 'daslice': {   // a slice of an array (#11): one write per element
      const base = [];
      resolve(L.base, ctx, base);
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
      resolve(L.base, ctx, base);
      const i = evalE(L.index, ctx);
      const at = i.x ? -1 : strAt(L.base.t, V.toNum(i), L.base.t.open && evalE(L.base, ctx)), of = base[0].chrs;   // (of a slice's: an alias of one)
      if (of != null && at >= of) throw new SimError(`index ${V.toNum(i)} out of range for a string of length ${of}`);
      out.push({ ...base[0], chr: at < 0 ? at : (base[0].chr ?? 0) + at, chrs: null, said: V.toNum(i), whole: false });
      return;
    }
    case 'strslice': {   // s(l to r) := "…" (#12087): the characters from chr, as many as chrs; null: nothing written
      const base = [];
      resolve(L.base, ctx, base);
      const l = evalE(L.left, ctx), r = evalE(L.right, ctx);
      if (l.x || r.x) throw new SimError('a string slice with an unknown bound');
      const a = V.toNum(l), b = V.toNum(r);
      if (L.dir && nullSlice(L.dir, a, b)) return;
      const own = L.base.t.open && evalE(L.base, ctx), against = strAgainst(L.base, L.dir, a, b, base[0].chrs, own);
      if (against) throw new SimError(against);
      const part = strPart(L.base.t, L.base.t.sdesc ? 'downto' : 'to', a, b, own);
      if (!part) return;
      if (base[0].chrs != null && (part.from < 0 || part.to >= base[0].chrs)) throw new SimError(`slice ${a} to ${b} out of range for a string of length ${base[0].chrs}`);
      out.push({ ...base[0], chr: (base[0].chr ?? 0) + part.from, chrs: part.to - part.from + 1, said: [a, b], whole: false });
      return;
    }
    case 'bit': case 'slice': case 'dslice': case 'pslice': {
      if (L.inRange) checkWithin(L.inRange, ctx);
      const base = [];
      resolve(L.base, ctx, base);
      const b = base[0];
      let lo, w = L.t.w;
      if (L.against) throw new SimError(L.against);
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
        if (!l.x && !r.x) checkSlice(L, V.toNum(l), V.toNum(r), ctx);
        const p1 = bitpos(L.base.t, V.toNum(l)), p2 = bitpos(L.base.t, V.toNum(r));
        lo = Math.min(p1, p2); w = Math.abs(p1 - p2) + 1;
      }
      // (within: the bits of the part it is of, and of the parts that one is of)
      const [from, to] = b.within ?? [-Infinity, Infinity], within = b.part && [Math.max(from, b.lo), Math.min(to, b.lo + b.w)];
      out.push({ ...b, lo: b.lo + lo, w, whole: false, sub: false, bitsOf: b.whole ? null : b, part: true, ...(L.t.two ? TWO : {}), ...(within && { within }) });
      return;
    }
  }
  throw new SimError(`invalid assignment target ${L.k}`);
}

// New value of one array element after applying write wr (wr.elem) with value val.
export function applyElem(old, wr, val) {
  if (wr.chr != null) return applyWrite(old, { ...wr, path: null, elem: null }, val);   // (a record's string: some of its characters, #12087)
  if (wr.two) val = V.twoState(val);   // (#8805)
  if (wr.sub || Array.isArray(old) || isStr(old) || V.isObj(old)) return Array.isArray(val) ? val.slice() : val;   // (a class handle, #8804)   // (a string element: SystemVerilog's, #8782)
  return wr.lo === 0 && wr.w === old.w ? { ...V.resize(val, old.w), s: old.s } : V.setBits(old, wr.lo, wr.w, V.resize(val, wr.w));
}

// Compute the new full value of a container after applying write wr with value val.
// Arrays: every container owns its array (a whole assignment stores a copy), so an element
// write may update it in place (inPlace) instead of copying the whole memory.
export function applyWrite(cur, wr, val, inPlace = false) {
  if (wr.two) val = V.twoState(val);   // (a 2-state variable's bits: an x or a z 0, #8805)
  if (wr.chr != null && !wr.path && wr.elem == null) {   // s(i) := c
    const str = toStr(cur), left = cur?.left !== undefined && { left: cur.left };   // (its own bound kept, #12182)
    if (wr.chrs != null) {
      const s = toStr(val), end = wr.chr + wr.chrs;
      if (wr.chr < 0 || end > str.length) throw new SimError(`slice ${wr.said[0]} to ${wr.said[1]} out of range for a string of length ${str.length}`);
      if (s.length !== wr.chrs) throw new SimError(`a string of length ${s.length} given to a slice of ${wr.chrs}`);
      return { str: str.slice(0, wr.chr) + s + str.slice(end), ...left };
    }
    if (wr.chr < 0 || wr.chr >= str.length) throw new SimError(`index ${wr.said ?? wr.chr + 1} out of range for a string of length ${str.length}`);
    return { str: str.slice(0, wr.chr) + String.fromCharCode(Number(val.v & 255n)) + str.slice(wr.chr + 1), ...left };
  }
  // (an associative array's element, or a part of one: the array with it, one it has not made from the default, #10467)
  if (cur instanceof Map && (wr.path || wr.elem != null)) {
    const [k, ...rest] = wr.path ?? [wr.elem];
    return svClasses(SimError).assocWith(cur, k, old => (wr.path ? applyWrite(old, { ...wr, path: rest.length ? rest : null }, val) : applyElem(old, wr, val)));
  }
  if (wr.path) {   // nested element: copy the containers along the path (they may be shared)
    const [k, ...rest] = wr.path;
    if (!Array.isArray(cur) || k < 0 || k >= cur.length) return cur;
    const arr = inPlace ? cur : cur.slice();
    arr[k] = applyWrite(arr[k], { ...wr, path: rest.length ? rest : null }, val, false);
    return arr;
  }
  if (wr.elem != null) {
    // (a queue's element after its last one, q[$+1] = v: appended, IEEE 1800-2017 7.10.1, #10527)
    if (wr.grow && !wr.part && Array.isArray(cur) && wr.elem === cur.length) return svClasses(SimError).queueAppend(cur, val, wr.grow);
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

// The value of each of the writes of a target given val: its bits, the first write's the highest.
function splitOver(writes, val) {
  if (writes.length === 1) return [val];
  const total = writes.reduce((a, w) => a + w.w, 0), v = V.resize(val, total);
  let off = total;
  return writes.map(w => { off -= w.w; return V.getBits(v, off, w.w); });
}
/** The target L given val at once (a system task's variable: $sformat's, $random's seed). */
export function writeNow(L, val, ctx) {
  const writes = [];
  resolveTarget(L, ctx, writes);
  splitOver(writes, val).forEach((v, k) => {
    const wr = writes[k];
    if (wr.invalid) return;
    if (wr.loc != null) locWrite(wr, v, ctx.sim); else ctx.sim?.write(wr, v);
  });
}

// Evaluate an assignment: the value split over the resolved writes, and the delay (ps).
/** The value v with an x for each z. */
export const noZ = v => (v.x && v.x & v.v ? V.mk(v.w, v.v & ~v.x, v.x, v.s) : v);

// The value v of a Verilog assignment, driven strongly whatever it copies (IEEE 1800-2017 10.3.4, #11202): a weak bit, a pull's, is a 0 or a 1.
// A connection of ports is no assignment: the two nets are one, the pull with it.
export const strongOf = v => (v.h ? V.weak(v, 0n, v.d) : Array.isArray(v) ? v.map(strongOf) : v);

// a Verilog gate's value (#11117): a z on an input is an x (IEEE 1364-2005 7.2 to 7.4), so its output is z only when it is a
// tri-state gate's, disabled: s.gate then is the side of its condition that says so ('a' or 'b')
function gateValue(s, ctx) {
  const n = s.value;
  if (s.gate === true || n.k !== 'cond') return noZ(evalE(n, ctx));
  const c = evalE(n.c, ctx);
  return !c.x && (c.v ? 'a' : 'b') === s.gate ? evalE(n, ctx) : noZ(evalE(n, ctx));
}

// The delay in time units of a Verilog gate or continuous assignment to the value val (#11153, IEEE 1800-2017 28.16): s.delays,
// its rise, fall and turn-off ones: to 1, to 0, to z; the smallest to x, and to z with two. A vector's (10.3.3): to a value
// all 0, all z, and the rise for any other.
function changeDelay(s, val, ctx) {
  const real = e => { const d = evalE(e, ctx); return d.real ?? V.toNum(d); };
  if (!s.delays) return real(s.delay);
  const all = s.delays.map(real), least = Math.min(...all), ones = V.mask(val.w), z = val.x & val.v;
  if (!val.x) return val.v ? all[0] : all[1];
  if (z === ones) return all[2] ?? least;
  return val.w === 1 ? least : all[0];
}

function prepAssign(s, ctx) {
  const read = s.gate ? gateValue(s, ctx) : evalE(s.value, ctx), val = s.strong ? strongOf(read) : read;
  const writes = [];
  resolveTarget(s.target, ctx, writes);
  // Split the value for concatenation targets (MSB part first).
  let parts;
  if (s.target.k === 'aslice' || s.target.k === 'daslice') parts = writes.map((_, k) => (Array.isArray(val) ? val[k] : val));   // element by element
  else parts = splitOver(writes, val);
  let delay = 0;
  if (s.delay) {
    delay = changeDelay(s, val, ctx) * (s.delayUnit || 1);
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
    mech = { mech: s.mech, cont: s.cont, reject: null, vhdl: true };
    if (s.reject) { const r = evalE(s.reject, ctx); mech.reject = (r.real ?? V.toNum(r)) * (s.delayUnit || 1); }
  }
  writes.forEach((wr, k) => {
    if (wr.invalid) return; // X index: no effect
    if (wr.loc != null) { locAssign(wr, parts[k], ctx.sim, s.nbl); return; }
    if (!ctx.sim) throw new SimError(`cannot assign signal '${wr.sig.name}' in a constant expression`);
    // a queued array value must not change if the source container is updated in place later
    const v = Array.isArray(parts[k]) ? parts[k].slice() : parts[k];
    if (delay > 0) ctx.sim.after(wr, v, delay, s.nb, mech);
    else if (s.nb) { if (mech) ctx.sim.preempt(wr, v, ctx.sim.now, mech, null); ctx.sim.nba(wr, v, !!s.vh); }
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
