// Silinx elaboration - instances (#405: out of core/elaborate.js): a module's instance elaborated (its parameters,
// ports and their connections, items, processes, tasks, children, generate loops and conditions).
import { elementsFit, settled, withBounds } from './elab-bounds.js';
import { loopValue } from './elab-position.js';
import { stdPosition } from './interp-weak.js';
import { boundType, formalType, loopType } from './elab-literal.js';
import { SimError, isStr, strToVal, turnVal } from './interp.js';
import * as V from './values.js';
import { wholeAlias } from './elab-bounds.js';
import { bindBlock, bindTrigger, vhdlMech } from './elab-stmt.js';
import { resolveDisables } from './elab-disable.js';
import { bindExpr, hierResolve } from './elab-expr.js';
import { partTriggers, triggersOfComb, triggersOfStar, walk } from './bound-walk.js';
import { rootsOf } from './sim-vhdl-drivers.js';
import { turnTo } from './elab-call.js';
import { nativePrimitive } from './native.js';
import { isUnisimPrimitive } from './unisim-names.js';
import { architecturesText, instanceModule } from './architectures.js';
import { componentOf, unmapped } from './vhdl-components.js';
import { countInstance } from './instance-count.js';
import { PAD_ATTRS, padAttrs } from './pad-attrs.js';
import { svClasses } from './verilog/sv-interfaces-lazy.js';
import { actualProblem } from './vhdl/actual.js';
export { settleDefparams } from './elab-defparam.js';
export { portStarts } from './sim-vhdl-drivers.js';
import {
  BIT, BOOL, ElabError, FrameBuilder, INT, STR, Scope, bindDecl, bindLvalue, checkAssignable, collectRW, constOf, ctxSize,
  defaultValue, diag, elabType, evalRange, exprText, findModule, fitAny, fitVal, fold, isConstNode, isLvalueExpr, packageScope, rangeCheck,
  readsOf, signedOnly, strVec, triggersOfReads, usesScope, vecT, vsize, writesOfL
} from './elaborate.js';

const lc = s => String(s ?? '').toLowerCase();

// ---------------------------------------------------------------- instances
// Whether the type t of a Verilog parameter gives its value a width: an expression is as wide as it, a carry kept (#11137, IEEE 1800-2017 10.8, 11.6.1)
const sizes = t => !!t && ['logic', 'int', 'enum'].includes(t.kind) && !t.unconstrained && !t.signedOnly;
// A Verilog instance's value for a parameter, the expression e in the scope E, as wide as the parameter's type
const sizedValue = (E, e, loc) => ({ E, loc, at: t => { const n = strVec(E, bindExpr(E, e, null, loc)); ctxSize(n, t.w); return constOf(E, n, loc); } });

/** What the instance gives (ov) the parameter `name` of the module mod, of the type t, wider than the expression: computed as wide as t.
 *  Where the expression's own width gives another value, which ISE builds, a warning at the override (#11137), once a parameter and line,
 *  in the design of ctx (a defparam by a path has the scope of the elaboration before, #11210). */
function overSized(ov, t, name, mod, ctx) {
  const { loc, at } = ov.sized, E = { ...ov.sized.E, ctx }, val = at(t), here = v => fitVal(turnVal(v, ov.t, t), t), a = here(val), b = here(ov.val);
  if (!V.same(a, b)) {
    const said = d => d.line === loc?.line && d.file === (loc?.file || E.file) && d.message.startsWith(`parameter '${name}' of '${mod.name}' is `);
    if (!E.ctx.design.diags.some(said)) {
      diag(E, `parameter '${name}' of '${mod.name}' is ${V.toDec(a, t.s)}, its value computed at the parameter's ${t.w} bits; ISE builds ${V.toDec(b, t.s)}, computed at the ${ov.t.w} bits of the expression`, loc, 'warning');
    }
  }
  return { ...ov, val };
}

/** The default of a module's parameter p, of the type ptype (null: none declared), in the module's scope E. */
function ownDefault(E, p, ptype) {
  let n = strVec(E, bindExpr(E, p.default, ptype));
  if (ptype?.partial) ptype = settled(ptype, n.t, `the generic '${p.name}'`, p.loc);
  if (ptype?.signedOnly) n = signedOnly(n); else if (E.lang === 'verilog' && sizes(ptype)) ctxSize(n, ptype.w);
  const val = constOf(E, n, p.loc);
  // (of a type with no range: the length and the bounds of its default, #11339)
  if (E.lang === 'vhdl' && ptype?.unconstrained && ptype.kind === 'logic' && n.t.kind === 'logic') return { kind: 'const', val, t: { ...withBounds(n, p.default).t, s: ptype.s } };
  return { kind: 'const', val: ptype && ptype.kind !== 'str' && !ptype.signedOnly ? fitVal(val, ptype) : val, t: ptype && !ptype.signedOnly ? ptype : n.t };
}
const sameValue = (a, { val: b }) => (a?.str ?? null) === (b?.str ?? null) && a?.v === b?.v && a?.x === b?.x;

// The localparams, types and functions among decls, which a Verilog parameter written after them may use (#11166): declared for it
// with nothing said; they are bound again with the module's other declarations, which tells their errors.
function declareBefore(E, decls, shapes) {
  const { diags } = E.ctx.design, n0 = diags.length;
  for (const d of decls) if (['const', 'type', 'function'].includes(d.kind)) { shapes.of = d; try { bindDecl(E, d); } catch (e) { if (!(e instanceof ElabError || e instanceof SimError)) throw e; } }
  diags.length = n0;
}

// The types of the ports and signals of a Verilog module mod, for what is bound before they are, a parameter or a localparam: $bits(r),
// $size(r)… of those declared before it (#11252), nothing of their values. of: what is being bound (a declaration, a parameter);
// within(IE, arg): IE with the names of the expression arg that are such a port or signal
function shapesOf(E, mod) {
  const outer = E.sc.parent, known = new Map();
  for (const x of [...mod.ports, ...mod.decls.filter(d => d.kind === 'signal')]) if (x.type && !known.has(x.name)) known.set(x.name, x);
  const place = x => (x.loc?.line ?? 0) * 1e6 + (x.loc?.col ?? 0), shapes = { of: null };
  // (the declarations in their order; a port by its place in the file)
  const before = x => {
    const of = shapes.of, i = mod.decls.indexOf(x), j = mod.decls.indexOf(of);
    return i < 0 || (j < 0 && !mod.params.includes(of)) ? place(x) < place(of) : i < (j < 0 ? of.after ?? 0 : j);
  };
  shapes.within = (IE, arg) => {
    let sc = null;
    if (!shapes.of) return IE;   // (all are declared: a name still not known had an error of its own)
    walk(arg, e => {
      const x = e.op === 'ref' ? known.get(e.name) ?? known.get(e.name.split(/[.[]/)[0]) : null, has = x && IE.sc.lookup(x.name);   // (s.h: a member)
      if (!x || sc?.get(x.name) || (has && has !== outer?.lookup(x.name)) || !before(x)) return;
      const was = shapes.of;
      shapes.of = x;
      try { const t = elabType(E, x.type); (sc ??= new Scope(IE.sc)).def(x.name, { kind: 'sig', sig: { name: x.name, path: x.name, t, inst: E.inst }, t }); } finally { shapes.of = was; }
    }, NOT_LOC);
    return sc ? { ...IE, sc } : IE;
  };
  return shapes;
}

// The specparams that the value of a Verilog parameter or localparam names, each an error (#11232, IEEE 1800-2017 6.20.5: a
// specparam may take a parameter's value, not the other way). The value is still computed: what uses the parameter says nothing more.
const NOT_LOC = new Set(['loc']);
export function refuseSpecparam(E, value, loc) {
  if (!E.ctx.specparams || E.lang !== 'verilog') return;
  const said = new Set(), members = new Set();   // (members: the names a pattern '{a: …} gives its values by, a struct's members)
  walk(value, e => {
    if (e.op === 'pattern') for (const { key } of e.items) if (key?.op === 'ref') members.add(key);
    if (e.op !== 'ref' || members.has(e) || said.has(e.name)) return;
    const entry = E.sc.lookup(e.name) ?? (e.path || e.name.includes('.') ? hierResolve(E, e.name, e.path, e.loc || loc)?.entry : null);
    if (!entry?.specparam) return;
    said.add(e.name);
    diag(E, `'${e.name}' is a specparam: the value of a parameter or a localparam cannot use it`, e.loc || loc);
  }, NOT_LOC);
}

export function elabInstance(ctx, mod, name, path, paramOverrides, portConns, parentInst, depth, site = null) {
  // (said once: the instances left are not elaborated, two at each level would double the work 64 times, #10244)
  if (depth > ctx.design.maxDepth) { ctx.tooDeep = true; throw new ElabError(tooDeepError(mod, path, parentInst, ctx.design.maxDepth)); }
  const tooMany = countInstance(ctx, site?.it, path);
  if (tooMany) throw new ElabError(tooMany);
  const inst = {
    name, path, module: mod.name, lang: mod.lang, file: mod.archFile || mod.file, loc: mod.loc,
    params: [], ports: [], signals: [], children: [], procs: [], parent: parentInst, mod,
    site,   // (where it is instantiated: { it, file, generated }, recursionError)
  };
  const E = {
    ctx, lang: mod.lang, sc: new Scope(usesScope(ctx, mod, mod.lang)), inst,
    file: inst.file, timeUnit: mod.timescale?.unit ?? (mod.lang === 'vhdl' ? 1 : 1000), fb: null, prefix: '', depth,
    timePrec: mod.lang === 'verilog' ? mod.timescale?.precision : undefined,   // delays round to the precision
    slvArith: mod.slvArith,   // VHDL: std_logic_vector arithmetic of std_logic_unsigned / std_logic_signed
    arith: mod.arith,   // VHDL: its unsigned and signed are std_logic_arith's, not numeric_std's (#11109)
    deferred: [],             // items naming a generate block elaborated later (hierResolve), retried at the end
  };
  // (the unit of %t until $timeformat: the smallest precision of the design's modules, 1 ns for one with no `timescale, #11111)
  if (mod.lang === 'verilog') ctx.design.precision = Math.min(ctx.design.precision ?? Infinity, mod.timescale?.precision ?? 1000);
  (ctx.scopes ??= new Map()).set(inst, E.sc);   // (its constants by hierarchical name, u1.H: hierLookup, #11317)
  if (mod.pathDelay) (ctx.design.pathDelays ??= new Set()).add(mod);
  E.modSc = E.sc;             // the module's scope (hierarchical names that start with the module's name)
  // Verilog: the typedefs the parameters' types may name (bound again with the other declarations,
  // once the parameters are known; one that needs a parameter fails here, silently)
  if (mod.lang === 'verilog' && mod.params.some(p => p.type?.kind === 'named')) {
    const diags = ctx.design.diags, n0 = diags.length;
    for (const d of mod.decls) if (d.kind === 'type') { try { bindDecl(E, d); } catch { /* needs a parameter */ } }
    diags.length = n0;
  }
  // parameters / generics
  const shapes = shapesOf(E, mod);
  if (mod.lang === 'verilog') E.shapes = shapes;
  let declared = 0;
  for (const p of mod.params) {
    if (p.after > declared) { declareBefore(E, mod.decls.slice(declared, p.after), shapes); declared = p.after; }
    shapes.of = p;
    // given: set by the instance (generic map / #(…)), or by its component's default (then the expression, byDefault), not the default
    let entry, given = false;
    E.at = p.loc?.line ? p.loc : undefined;   // (for diagnostics without a location, #16)
    try {
      let ov = paramOverrides.get(p.name) ?? paramOverrides.get(p.name.toLowerCase());
      // (an unconstrained array type: the actual gives the range, as light8080's OBJ_CODE : obj_code_t)
      let ptype = p.type ? elabType(E, p.type, true) : null;
      refuseSpecparam(E, p.default, p.loc);
      if (ov && !p.local) {
        given = true;
        if (ov.sized && sizes(ptype) && sizes(ov.t) && ptype.w > ov.t.w) ov = overSized(ov, ptype, p.name, mod, ctx);
        entry = { kind: 'const', val: ov.val, t: ptype?.kind === 'str' && ptype.slen !== undefined && ov.t?.kind === 'str' ? ptype : ov.t };   // (string(1 to 3): its own bounds, #12140)
        if (ptype?.partial) ptype = settled(ptype, ov.open ?? ov.t, `the generic '${p.name}'`, p.loc);   // (#11966)
        // a VHDL boolean generic set from Verilog: "TRUE" / "FALSE", as Xilinx writes boolean attributes
        if (ptype?.kind === 'bool' && /^(true|false)$/i.test(ov.val?.str ?? '')) entry = { kind: 'const', val: V.fromBool(/^true$/i.test(ov.val.str)), t: ptype };
        // an unconstrained generic (INIT : std_logic_vector) takes the actual's width
        else if (ptype && ptype.unconstrained && ov.t && ov.t.kind === ptype.kind) entry = { kind: 'const', val: ov.val, t: { ...(ov.open ?? ov.t), s: ptype.s } };
        else if (ptype?.signedOnly) { const n = signedOnly({ k: 'c', val: ov.val, t: ov.t }); entry = { kind: 'const', val: constOf(E, n, mod.loc), t: n.t }; }
        else if (ptype && ptype.kind !== 'str') entry = { kind: 'const', val: fitVal(ov.val?.str !== undefined && E.lang === 'verilog' ? strToVal(ov.val.str) : turnVal(ov.val, ov.t, ptype), ptype), t: ptype };
        else if (ptype && ov.text !== undefined) entry = { kind: 'const', val: { str: ov.text }, t: STR };   // NAME => "u1"
        // (a component's default that is the entity's too: not one the instance gives, #10893)
        if (ov.byDefault && p.default && sameValue(entry.val, ownDefault(E, p, ptype))) given = false;
      } else if (p.default) entry = ownDefault(E, p, ptype);
      else throw new ElabError(`generic '${p.name}' has no value`, mod.loc);
    } catch (e) {
      if (!(e instanceof ElabError)) throw e;
      diag(E, e.message, e.loc || mod.loc);
      entry = { kind: 'const', val: V.fromInt(0), t: INT };
    }
    E.at = undefined;
    E.sc.def(p.name, entry);
    const { byDefault } = (given && paramOverrides.get(p.name)) || {};
    inst.params.push({ name: p.name, value: entry.val, t: entry.t, given, ...(byDefault ? { byDefault } : {}) });
  }
  // declarations: Verilog's types & constants first (they may size ports), then ports, then the rest
  // Functions are only registered here (bodies bind at call time), so constants may call them.
  const funcs = mod.decls.filter(d => d.kind === 'function' || d.kind === 'task');
  // (a typedef of one of its classes, typedef C #(int) t;, or of such a typedef: bound in its place among the classes,
  // after the class it names, #9107)
  const ofClass = classTypedefs(mod.decls);
  const early = mod.decls.filter(d => (d.kind === 'type' && !ofClass.has(d)) || d.kind === 'const');
  const late = mod.decls.filter(d => !['type', 'const', 'function', 'task'].includes(d.kind) || ofClass.has(d));
  // (VHDL: a port comes before every declaration of its entity and architecture, none of which can size it, and they
  // may read it, constant N : integer := x'length: the ports first, #10259)
  const ports = () => { for (const p of mod.ports) safe(E, p.loc, () => elabPort(E, p, portConns.get(p.name))); };
  if (mod.lang === 'vhdl') ports();
  for (const d of funcs) safe(E, d.loc, () => bindDecl(E, d));
  for (const d of early) { shapes.of = d; safe(E, d.loc, () => bindDecl(E, d)); }
  if (mod.lang !== 'vhdl') ports();
  // Silinx's own netlist primitives (core/unisim.js) run as native processes (core/native.js)
  if (String(mod.file || '').startsWith('<silinx>/')) {
    const nat = nativePrimitive(mod.name, inst.params, inst.ports, { lib: mod.file });
    if (nat) {
      // (an output connected to a whole Verilog net is that net: it starts at the primitive's
      // INIT, not at the x of a driven net)
      for (const [sig, v] of nat.init) { sig.init = v; sig.val = v; sig.netZ = false; }
      const proc = addProc(E, { name: mod.name.toUpperCase(), kind: 'native', mode: 'native', native: nat.fn, nativeReset: nat.reset, nativeInit: nat.init, body: { k: 'null' },
        triggers: nat.inputs.map((sig) => ({ sig, edge: 'any' })), lang: 'vhdl', loc: mod.loc, file: inst.file, inst });
      proc.writes = new Set(nat.outputs);
      // it reads every input pin, not only the ones that trigger it (a flip-flop's D, CE, R: sampled
      // at the clock edge): the design checks see them used (no 'Input <d> is never used.')
      proc.reads = new Set([...nat.inputs, ...inst.ports.filter(pt => pt.dir !== 'out').map(pt => pt.sig)].filter(Boolean));
      return inst;
    }
  }
  // (with the clocking blocks in their places: after their signals, before the initializers that name them, #8836)
  const at = x => (x.loc?.line ?? 0) * 1e6 + (x.loc?.col ?? 0);
  const cbs = (mod.items || []).filter(it => it.kind === 'clocking');
  for (const d of cbs.length ? [...late, ...cbs].sort((a, b) => at(a) - at(b)) : late) safe(E, d.loc, () => (d.kind === 'clocking' ? declareClockings(E, [d]) : bindDecl(E, d)));
  // (a SystemVerilog class's methods bound once its module's classes are all declared, its errors said: #8804)
  const classes = mod.decls.filter(d => d.kind === 'class' || d.kind === 'classfwd');
  if (classes.length) safe(E, mod.loc, () => svClasses(ElabError, mod.loc).checkClasses(E, classes));
  // Verilog defparam: overrides for the parameters of instances below this one (path, value)
  E.defparams = [...(paramOverrides.defparams || [])];
  const passed = E.defparams.length;
  addDefparams(E, mod.items);
  elabItems(E, mod.items, true);
  // items with a hierarchical name into a generate block that comes after them (a forward
  // reference): elaborated again, now that every generate block exists
  const deferred = E.deferred;
  E.deferred.done = true;
  for (const [GE, it] of deferred) elabItems(GE, [it]);
  if (!parentInst) resolveDisables(ctx);
  // (a defparam of this module, or of its generate blocks, that named no instance below it: of another part of the design, or none, elab-defparam.js)
  if (!ctx.tooDeep) for (const dp of E.defparams.slice(passed)) if (!dp.used.yes) (ctx.design.openDefparams ??= []).push(dp);
  return inst;
}

// the typedefs of `decls` that name one of its classes, or another such typedef (its element's type for an array's)
function classTypedefs(decls) {
  const names = new Set(decls.filter(d => d.kind === 'class' || d.kind === 'classfwd').map(d => d.name)), out = new Set();
  if (!names.size) return out;
  const named = t => (t?.kind === 'named' ? t.name : t?.elem ? named(t.elem) : null);
  for (let more = true; more;) {
    more = false;
    for (const d of decls) if (d.kind === 'type' && !out.has(d) && names.has(named(d.type))) { out.add(d); names.add(d.name); more = true; }
  }
  return out;
}

function safe(E, loc, fn) {
  const at = E.at;
  if (loc?.line) E.at = loc;   // the location of what is being bound, for diagnostics without one
  try { return fn(); }
  catch (e) {
    if (e instanceof ElabError || e instanceof SimError) { diag(E, e.message, e.loc || loc); return null; }
    throw e;
  } finally { E.at = at; }
}

// the synthesis attributes a signal carries to the netlist (#7065): a memory's rom_style and ram_style (XST's "block",
// "distributed", Yosys's "logic", "registers"…), from a VHDL attribute specification (its value a constant: a generic's) or
// a Verilog attribute instance, written on the memory's declaration of the synthesis input (synth-module.js), which Yosys's
// memory mapping reads; the other attributes not analysed
/** The attributes kept: a memory's implementation. */
export const MEM_STYLES = ['rom_style', 'ram_style'];

/** A constant's value as an attribute's text (a VHDL string's characters, a Verilog string, a number), or null. */
export function attrText(v) {
  if (isStr(v)) return v.str;
  if (Array.isArray(v)) return v.every(c => c && !c.x && typeof c.v !== 'undefined') ? v.map(c => String.fromCharCode(Number(c.v))).join('') : null;
  if (v && typeof v === 'object' && 'v' in v) return v.x ? null : V.toDec(v);
  return v == null ? null : String(v);
}

/** The attribute `name` = `value` on a signal (sig.attrs), when it is one kept; lower-cased, as the tools compare it. */
export function setSigAttr(sig, name, value) {
  const k = String(name).toLowerCase();
  if (!MEM_STYLES.includes(k) || value == null || value === '') return;
  (sig.attrs ||= {})[k] = String(value).trim().toLowerCase();
}

/** The attribute specification `d` (its value v) of a pad's setting (#10901): on a port of the top, or on the labels of instances, which
 *  elabInstanceItem reads. */
export function setPadAttr(E, d, v) {
  if (v == null || !PAD_ATTRS.includes(d.name)) return;
  if (d.cls === 'label') { E.labelPads = new Map(E.labelPads); for (const x of d.targets) E.labelPads.set(x, padAttrs({ [d.name]: v }, E.labelPads.get(x))); return; }
  for (const x of d.targets) { const p = E.inst.ports.find(q => q.name === x); if (p) p.pad = padAttrs({ [d.name]: v }, p.pad); }
}

export function newSignal(E, name, t, init, kind, loc) {
  const d = E.ctx.design;
  const sig = {
    id: d.signals.length, name, path: `${E.inst.path}.${name}`, t, inst: E.inst, kind,
    init, val: init, prev: null, evStamp: -1, lastT: undefined, waiters: null, wave: null, loc, file: E.file,
  };
  d.signals.push(sig);
  E.inst.signals.push(sig);
  return sig;
}

// The type of a VHDL port of an unconstrained array type (x : in std_logic_vector): its actual's bounds, or its default's
// when it is open (IEEE 1076-1993, index constraints, #10263), an expression's as elab-bounds.js has them.
function actualBounds(E, p, t, conn) {
  const n = conn ? !conn.arr && !conn.parts && (conn.node ?? conn.lnode) : bindExpr(E, p.default, t, p.loc);
  if (!n || n.t.kind !== t.kind || n.t.unconstrained) {
    diag(E, `port '${p.name}' of '${E.inst.name}' has no bounds of its own, and its actual gives none: connect it to a signal or a slice`, conn ? { ...conn.loc, file: conn.E.file } : p.loc);
    return t;
  }
  return { ...withBounds(n, conn ? conn.expr : p.default).t, s: t.s, ...(t.mark ? { mark: t.mark } : {}), ...(t.name ? { name: t.name } : {}) };
}

// An array port and its actual, their elements left to right (IEEE 1076, 1800-2017 on unpacked array ports): one of the opposite direction
// is no other name of its actual (a value is kept from its lowest index), its elements are connected one by one (#10268).
const against = (t, n) => t.kind === 'array' && n?.t.kind === 'array' && t.len > 1 && t.desc !== undefined && n.t.desc !== undefined && !!t.desc !== !!n.t.desc;
function portGlue(target, value, loc) {
  const asg = (a, b) => ({ k: 'asg', target: a, value: b, nb: false, delay: null, loc });
  if (!against(target.t, value)) return asg(target, turnTo(value, target.t));
  // (a slice's elements are its object's, of the same indices)
  const whole = n => (n.k === 'aslice' ? whole(n.base) : n);
  if (whole(target).k === 'sig') whole(target).sig.turned = true;   // (Yosys's warning on it says nothing: synth-module.js)
  const at = (base, k) => ({ k: 'elem', base: whole(base), index: { k: 'c', val: V.fromInt(base.t.left + (base.t.desc ? -k : k)), t: INT }, t: base.t.elem });
  return { k: 'blk', stmts: Array.from({ length: target.t.len }, (_, k) => asg(at(target, k), turnTo(at(value, k), target.t.elem))), loc };
}

/** A port's settings of a pad (#10901; used on the top's ports), with its line. */
const padOf = p => { const pad = p.attrs ? padAttrs(p.attrs) : null; return { loc: p.loc, ...(pad ? { pad } : {}) }; };

// (a Verilog variable, not a net: a port's or a declaration's)
const variableOf = (E, p) => (E.lang === 'verilog' && p.dir !== 'in' && !p.floats && !p.wired && ['reg', 'logic', 'var'].includes(p.net) ? { variable: true } : null);

function elabPort(E, p, conn) {
  let t = elabType(E, p.type, E.lang === 'vhdl' && !!conn);
  if (t.partial) t = settled(t, actualBounds(E, p, t, conn), `the port '${p.name}'`, conn?.loc ?? p.loc);   // (#11966)
  else if (t.unconstrained && (conn || p.default)) t = actualBounds(E, p, t, conn);
  if (conn?.arr) conn = arrayConn(E, conn, t.w, p.name);
  if (conn?.aggregate && !conn.node) conn.node = bindExpr(conn.E, conn.aggregate, t, conn.loc);
  if (E.lang === 'vhdl' && conn?.node) elementsFit(t, conn.node.t, `the port '${p.name}'`, conn.loc);   // (#11966)
  const turned = against(t, conn?.node ?? conn?.lnode);
  if (turned && p.dir === 'inout') throw new ElabError(`inout port '${p.name}' of '${E.inst.name}' goes against the direction of its actual: not supported for an array of vectors`, { ...conn.loc, file: conn.E.file });
  let init = defaultValue(t, E.lang);
  // an output variable's initializer that is not constant (output integer q = off + 1;): evaluated
  // once at time 0, as a module variable's (IEEE 1800-2017 10.5)
  let lateInit = null;
  if (p.default) {
    const n = bindExpr(E, p.default, t, p.loc);
    if (E.lang === 'verilog' && p.dir !== 'in' && !isConstNode(n)) { ctxSize(n, t.w); lateInit = n; }
    else init = V.written(fitAny(constOf(E, n, p.loc), t));
  }
  const initOnce = sig => {
    const proc = addProc(E, { name: `${E.prefix}${p.name}_init`, kind: 'process', mode: 'initial', init: true, body: { k: 'asg', target: { k: 'sig', sig, t, name: p.name }, value: lateInit, nb: false, loc: p.loc },
      triggers: [], lang: E.lang, loc: p.loc, file: E.file });
    proc.declInit = true;
  };
  if (conn && conn.node && conn.node.k === 'sig' && !turned && conn.node.t.w === t.w && (t.kind === 'array') === (conn.node.t.kind === 'array') && p.dir !== undefined) {
    const sig = conn.node.sig;
    // (what the signal's drivers start from: those inside the port at its default, the others at the signal's own, sim-vhdl-drivers.js, #11179)
    if (E.lang === 'vhdl' && conn.E.lang === 'vhdl' && p.dir !== 'in') { sig.starts ??= { own: sig.init, at: new Map() }; sig.starts.at.set(E.inst, init); sig.starts.open = init; }
    // the driver of an out port starts at the port's default; with the port aliased to its actual that is the actual's
    // initial value; Verilog: the initializer of an output variable (output logic [3:0] q = 1)
    if (lateInit) initOnce(sig);
    // (VHDL: the port is the signal's source, whose value replaces the signal's own at the start, 'U' with no default: IEEE
    // 1076-1993 12.6.4, #11113; the innermost port's, the process's that drives it)
    else if (E.lang === 'vhdl' && conn.E.lang === 'vhdl' && p.dir === 'out') { sig.init = sig.val = init; sig.portInitSet = true; }
    else if (p.default && p.dir !== 'in' && !sig.portInitSet && !sig.hasInit) {
      sig.init = init; sig.val = init; sig.portInitSet = true;
      if (E.lang === 'verilog') { sig.hasInit = true; sig.netZ = false; }
    }
    if (p.wired && !sig.wired) { sig.wired = p.wired; sig.netZ = false; }   // (input wor x: the net resolves as wired-or)
    E.sc.def(p.name, { kind: 'sig', sig, t, ...variableOf(E, p) });
    E.inst.ports.push({ name: p.name, dir: p.dir, sig, t, alias: true, conn: conn.text, ...padOf(p), ...(conn.fromArr ? { connNode: conn.node, connLnode: conn.lnode } : {}) });
    return;
  }
  const sig = newSignal(E, p.name, t, init, 'port', p.loc);
  sig.portDir = p.dir;
  if (p.wired) {
    sig.wired = p.wired;
    // (tri0 / tri1: pulled to 0 / 1 while nothing drives it)
    if (!p.default && (p.wired === 'tri0' || p.wired === 'tri1')) sig.init = sig.val = p.wired === 'tri0' ? V.zero(t.w) : V.mk(t.w, V.mask(t.w));
  }
  // (its bits that nothing drives at z, #10896; an input's when it is connected to nothing, #11112)
  if (E.lang === 'verilog' && p.floats && !p.wired && t.kind === 'logic' && (p.dir !== 'in' || (!conn && !t.two && !t.members))) { sig.netZ = true; sig.init = sig.val = V.allZ(t.w, t.s); }
  if (p.default && E.lang === 'verilog' && !lateInit) sig.hasInit = true;   // (input [3:0] d = 10, output logic q = 1)
  if (lateInit) initOnce(sig);
  E.sc.def(p.name, { kind: 'sig', sig, t, ...variableOf(E, p) });
  E.inst.ports.push({ name: p.name, dir: p.dir, sig, t, alias: false, conn: conn?.text ?? null, ...padOf(p), ...(conn?.fromArr ? { connNode: conn.node, connLnode: conn.lnode } : {}) });
  if (!conn) return;
  const pE = conn.E;
  if (conn.parts) {
    // sub-element associations: one connection per formal part (formal bound in this instance)
    for (const part of conn.parts) {
      const loc = conn.loc;
      // (an inout's: both ways, #10881)
      if (p.dir === 'inout' && part.lnode && glueBothWays(E, p, sig, conn, bindLvalue(E, part.formal, loc), bindExpr(E, part.formal, null, loc), part.lnode, part.node)) continue;
      if (p.dir === 'in' || (p.dir === 'inout' && !part.lnode)) {
        if (!part.node) continue;
        const target = bindLvalue(E, part.formal, loc);
        const value = part.node;
        if (pE.lang === 'verilog') ctxSize(value, target.t.w);
        const body = { k: 'asg', target, value, nb: false, delay: null, loc };
        addProc(E, { name: `${exprText(part.formal)}<=`, kind: 'glue', mode: 'comb', body, triggers: triggersOfReads(body), lang: 'verilog', loc, file: pE.file, inst: E.inst, glueOf: p.name });
      } else if (part.lnode) {
        const value = bindExpr(E, part.formal, null, loc);
        const body = { k: 'asg', target: part.lnode, value, nb: false, delay: null, loc };
        addProc(pE, { name: `${exprText(part.formal)}=>`, kind: 'glue', mode: 'comb', body, triggers: [{ sig, edge: 'any', pos: null }], lang: 'verilog', loc, file: pE.file, inst: pE.inst, glueOf: `${E.inst.name}.${p.name}` });
      }
    }
    return;
  }
  if (p.dir === 'in' || (p.dir === 'inout' && !conn.lnode)) {
    if (!conn.node) return;
    if (p.dir === 'inout') diag(E, `inout port '${p.name}' connected to an expression is treated as input`, p.loc, 'warning');
    let value = conn.node;
    if (pE.lang === 'verilog') ctxSize(value, t.w);
    const body = portGlue({ k: 'sig', sig, t }, value, conn.loc);
    addProc(E, { name: `${p.name}<=`, kind: 'glue', mode: 'comb', body, triggers: triggersOfReads(body), lang: 'verilog', loc: conn.loc, file: pE.file, inst: E.inst, glueOf: p.name });
  } else if (conn.lnode && p.dir === 'inout' && bidirGlue(E, p, sig, t, conn)) {
    // (an inout connected to a part of a signal: both ways, #4360)
  } else if (conn.lnode) {
    const body = portGlue(conn.lnode, { k: 'sig', sig, t }, conn.loc);
    addProc(pE, { name: `${p.name}=>`, kind: 'glue', mode: 'comb', body, triggers: [{ sig, edge: 'any' }], lang: 'verilog', loc: conn.loc, file: pE.file, inst: pE.inst, glueOf: `${E.inst.name}.${p.name}` });
  } else if (conn.node) {
    diag(pE, `output port '${p.name}' of '${E.inst.name}' is connected to a non-assignable expression`, conn.loc, 'warning');
  }
}

// An inout port connected to a part of a signal (`.p(a[1])`, a bit-select of an input port, #4360): two glues, the
// actual's value into the port (`<=`) and the port's out to the actual (`=>`), each the other side's drivers resolved
// without its own (a 'resx' node), so that neither reads back what it drives; both signals keep one value per driver.
// A concatenation (`.p({a[3], b})`, #10881): one pair for each of its parts, on the part's own bits of the port.
// The actual a part of a signal (a bit, a slice, its rvalue the same part) or a concatenation of parts and signals: else
// false, and the port drives it only.
function bidirGlue(E, p, sig, t, conn) {
  const port = { k: 'sig', sig, t }, L = conn.lnode, R = cutCat(conn.node);
  if (L.k !== 'cat') return L.k !== 'sig' && glueBothWays(E, p, sig, conn, port, port, L, R);
  const parts = catParts(L, R);
  if (!parts || !parts.every(([l, r]) => sameRoot(l, r))) return false;
  let lo = 0;
  for (const [l, r] of parts.reverse()) {   // (the last part first: the port's bit 0)
    const w = Math.min(l.t.w, t.w - lo);
    if (w <= 0) break;   // (the port narrower than the concatenation)
    const bits = { k: 'slice', base: port, lo, t: vecT(w) };
    glueBothWays(E, p, sig, conn, bits, bits, sliceL(l, 0, w), sliceL(r, 0, w));
    lo += w;
  }
  return true;
}
// an array of instances' share of a concatenation: its bits cut out of it, as the lvalue's are (arrayConn)
const cutCat = n => (n?.k === 'slice' && n.base.k === 'cat' ? sliceL(n.base, n.lo, n.t.w) : n);
// a concatenation's parts, the nested ones' too: [lvalue, rvalue] each; or null
function catParts(L, R) {
  if (L.k !== 'cat') return [[L, R]];
  if (R?.k !== 'cat' || R.parts.length !== L.parts.length) return null;
  const out = L.parts.map((l, k) => catParts(l, R.parts[k]));
  return out.every(Boolean) ? out.flat() : null;
}
const isBits = n => ['bit', 'slice', 'dslice', 'pslice'].includes(n?.k);
const partRoot = n => (n?.k === 'sig' ? n : isBits(n) || n?.k === 'elem' ? partRoot(n.base) : null);
// the element of a record or an array that a part is of (its place a constant), its path from the signal; null for a signal's own bits
const elementOf = n => (isBits(n) ? elementOf(n.base) : n.k !== 'elem' ? null : n);
const pathTo = n => (n.k === 'sig' ? [] : n.k !== 'elem' || n.index.k !== 'c' ? [NaN] : [...pathTo(n.base), V.toNum(n.index.val) - n.base.t.lo]);
const sameRoot = (l, r) => {
  const a = partRoot(l), b = partRoot(r);
  if (!a || !b || a.sig !== b.sig) return false;
  const e = elementOf(l), f = elementOf(r);
  return e || f ? !!e && !!f && !pathTo(e).includes(NaN) && String(pathTo(e)) === String(pathTo(f)) : a.t.kind === 'logic' || l.k === 'sig';
};
// the two glues between bits of the port (fl, its rvalue fr) and a part of a signal or a signal (al, ar): false, none made, for another actual
function glueBothWays(E, p, sig, conn, fl, fr, al, ar) {
  if (!sameRoot(al, ar) || !sameRoot(fl, fr)) return false;
  const pE = conn.E, outer = partRoot(al).sig, el = elementOf(ar);
  if (el && pE.lang !== 'vhdl') return false;   // (a Verilog array's element: the port drives it only)
  const seen = (n, x) => (n.k === 'sig' || n === el ? x : { ...n, base: seen(n.base, x) });
  const resx = (s, e) => ({ k: 'resx', sig: s, path: e ? pathTo(e) : null, except: null, t: e ? e.t : s.t });   // (an element's, #11176)
  const around = resx(outer, el), back = resx(sig, null);
  const asg = (target, value) => ({ k: 'asg', target, value, nb: false, delay: null, loc: conn.loc });
  const pin = addProc(E, { name: `${p.name}<=`, kind: 'glue', mode: 'comb', body: asg(fl, seen(ar, around)), triggers: [{ sig: outer, edge: 'any' }], lang: 'verilog', loc: conn.loc, file: pE.file, inst: E.inst, glueOf: p.name, part: { of: outer, way: 'in' } });
  const pout = addProc(pE, { name: `${p.name}=>`, kind: 'glue', mode: 'comb', body: asg(al, seen(fr, back)), triggers: [{ sig, edge: 'any' }], lang: 'verilog', loc: conn.loc, file: pE.file, inst: pE.inst, glueOf: `${E.inst.name}.${p.name}`, part: { of: outer, way: 'out', port: fl } });
  around.except = pout.id; back.except = pin.id;
  outer.bidir = true; sig.bidir = true;
  return true;
}

export function addProc(E, proc) {
  proc.inst ||= E.inst;
  proc.id = E.ctx.design.procs.length;
  proc.timeUnit ??= E.timeUnit;
  const rw = collectRW(proc.body);
  proc.reads = rw.reads; proc.writes = rw.writes;
  E.ctx.design.procs.push(proc);
  proc.inst.procs.push(proc);
  return proc;
}

// The defparams among a module's or a generate block's items (its instances named from the module, by the block's prefix), for the
// instances elaborated after them: { path (its names, an index in its own, b[1]), val, t, it, used }
function addDefparams(E, items) {
  for (const it of items || []) {
    if (it.kind !== 'defparam') continue;
    safe(E, it.loc, () => {
      const n = bindExpr(E, it.value, null, it.loc);
      // (an index that is an expression, b[N] or c[g]: its value here, #11138)
      const names = it.segs ? it.segs.map(s => (s.index ? `${s.name}[${V.toDec(constOf(E, bindExpr(E, s.index, null, it.loc), it.loc), true)}]` : s.name)) : it.path.split('.');
      const own = ownPath(E, items, names);
      E.defparams.push({ names, inst: E.inst, prefix: E.prefix, file: E.file, path: own || [...E.prefix.split('.').slice(0, -1), ...names], val: constOf(E, n, it.loc), t: n.t, sized: sizedValue(E, it.value, it.loc), it, used: {} });
    });
  }
}

// A defparam's path from the top module (t.u.P) or from its own module's name (IEEE 1364-2005 12.5): what is left of it inside this module,
// null when it is not one (an instance here of that name comes first). #11210
function ownPath(E, items, names) {
  if (names.length < 2 || items.some(x => x.kind === 'instance' && x.name === names[0])) return null;
  const at = E.inst.path.split('.');
  if (names.length > at.length + 1 && at.every((s, i) => s === names[i])) return names.slice(at.length);
  return names[0] === E.inst.mod?.name ? names.slice(1) : null;
}

// (the clocking blocks first: the processes and initializers before them name them too, #8836)
const declareClockings = (E, items) => { for (const it of items) if (it.kind === 'clocking') safe(E, it.loc, () => svClasses(ElabError, it.loc).declareClocking(E, it)); };
function elabItems(E, items, declared = false) {
  if (!declared) { declareClockings(E, items); addDefparams(E, items); }
  for (const it of items) {
    try {
      switch (it.kind) {
        case 'assign': elabAssignItem(E, it); break;
        case 'process': elabProcess(E, it); break;
        case 'instance': elabChild(E, it); break;
        case 'generate_for': elabGenFor(E, it); break;
        case 'generate_if': elabGenIf(E, it); break;
        case 'decl': bindDecl(E, it.decl); break;
        case 'defparam': break;   // (applied when the instance it names is elaborated)
        case 'elabtask': elabTask(E, it); break;
        case 'clocking': break;   // (above)
        default: diag(E, `unsupported item '${it.kind}'`, it.loc, 'warning');
      }
    } catch (e) {
      if (e instanceof ElabError && e.hier && E.deferred && !E.deferred.done) { E.deferred.push([E, it]); continue; }
      if (e instanceof ElabError || e instanceof SimError) { diag(E, e.message, e.loc || it.loc); continue; }
      throw e;
    }
  }
}

// SystemVerilog elaboration system tasks in a generate scope: $info / $warning / $error / $fatal
// (IEEE 1800-2017 20.11), the message formatted like $display's
function elabTask(E, it) {
  const sev = { $info: 'info', $warning: 'warning', $error: 'error', $fatal: 'error' }[it.name];
  const args = it.name === '$fatal' ? it.args.slice(1) : it.args;
  let msg = '';
  if (args.length) {
    const nodes = args.map(a => (a.op === 'str' ? { k: 'str', value: a.value, t: STR } : bindExpr(E, a, null, it.loc)));
    const vals = nodes.map(n => (n.k === 'str' ? { str: n.value } : constOf(E, n, it.loc)));
    let k = 1;
    msg = vals[0].str !== undefined
      ? vals[0].str.replace(/%(0?\d*)([dDbBhHsS%])/g, (m, w, f) => {
        if (f === '%') return '%';
        const v = vals[k++];
        if (!v) return m;
        if (v.str !== undefined) return v.str;
        return f === 'b' || f === 'B' ? V.toBin(v) : f === 'h' || f === 'H' ? V.toHex(v) : V.toDec(v, !!v.s);
      }) + vals.slice(k).map(v => (v.str !== undefined ? v.str : V.toDec(v, !!v.s))).join('')
      : vals.map(v => (v.str !== undefined ? v.str : V.toDec(v, !!v.s))).join('');
  }
  diag(E, `${it.name}${msg ? `: ${msg}` : ''}`, it.loc, sev);
}

// the names that a target is made of
const namesOf = e => (e?.parts ? e.parts.flatMap(namesOf) : e?.base ? namesOf(e.base) : e?.op === 'ref' ? [e.name] : []);

// Verilog's pullup and pulldown (#11221): a weak 1 or 0, always there, on a net of one bit, or on each of a vector's with an array of as many
function elabPull(E, it, target) {
  const { g, strong, array } = it.pull, w = target.t.w, M = V.mask(w), v = V.mk(w, g === 'pullup' ? M : 0n);
  const r = array && evalRange(E, array), n = r ? Math.abs(r.left - r.right) + 1 : 1;
  const variable = namesOf(it.target).find(name => E.sc.lookup(name)?.variable);
  if (variable) return diag(E, `${g}: '${variable}' is a variable, and only a net can be pulled`, it.loc);
  if (strong === 'supply' && rootsOf(target).some(sig => sig.t.kind !== 'logic')) return diag(E, `${g}: a supply strength is not supported on an array's element`, it.loc);
  if (w !== 1 && w !== n) return diag(E, array ? `${g}: an array of ${n}, and this net has ${w}` : `${g}: its terminal is one bit, and this net has ${w}`, it.loc);
  const body = { k: 'asg', target, value: { k: 'c', val: strong ? v : V.weak(v, M), t: target.t }, nb: false, delay: null, delayUnit: E.timeUnit, prec: E.timePrec, loc: it.loc };
  addProc(E, { name: `${g}_${it.loc?.line ?? ''}`, kind: 'assign', mode: 'comb', body, triggers: [], lang: E.lang, loc: it.loc, file: E.file, item: it, pull: g, ...(strong === 'supply' ? { supply: true } : {}) });
}

function elabAssignItem(E, it) {
  // Verilog: an undeclared target of a continuous assignment is an implicit scalar net
  const target = bindLvalue(E.lang === 'verilog' ? { ...E, implicitNets: true } : E, it.target, it.loc);
  // (and so is an undeclared input of a gate primitive: and g(o, a, undeclared))
  const value = bindExpr(it.gate && E.lang === 'verilog' ? { ...E, implicitNets: true } : E, it.value, target.t, it.loc);
  if (E.lang === 'verilog') ctxSize(value, target.t.w);
  checkAssignable(E, target, value, it.loc);
  if (it.pull) return elabPull(E, it, target);
  const body = { k: 'asg', target, value, nb: E.lang === 'vhdl', delay: it.delay ? vsize(E, bindExpr(E, it.delay)) : null, delayUnit: E.lang === 'vhdl' ? 1 : E.timeUnit, prec: E.timePrec, loc: it.loc };
  // (a gate's: no z but a disabled one's, #11117; an operator's result, that of and, or, xor and not, has none)
  if (it.gate && !['bin', 'un'].includes(value.k)) body.gate = it.gate;
  if (E.lang === 'vhdl') { Object.assign(body, vhdlMech(E, it)); rangeCheck(body); }
  else body.strong = true;   // (#11202)
  if (E.lang === 'verilog' && body.delay) body.inertial = true;   // Verilog: a change before the delay elapses replaces the pending one
  if (it.delays) body.delays = [body.delay, ...it.delays.slice(1).map(d => vsize(E, bindExpr(E, d)))];
  addProc(E, {
    name: `assign_${it.loc?.line ?? ''}`, kind: 'assign', mode: 'comb', body, triggers: triggersOfReads(body),
    lang: E.lang, loc: it.loc, file: E.file, item: it,
  });
}

function elabProcess(E, it) {
  const fb = new FrameBuilder();
  // procRef: the process, once added (its named blocks' variables are read from its frame by
  // hierarchical names: dut.blk.v, #12)
  const PE = { ...E, sc: new Scope(E.sc), fb, inProcess: true, procRef: {}, blockPath: [] };
  for (const d of it.decls || []) bindDecl(PE, d);
  let body = bindBlock(PE, it.body, it.loc);
  let mode, triggers = [];
  if (it.sens === null) mode = it.initial ? 'initial' : 'loop';
  else if (it.sens === 'all') {
    mode = 'comb';
    triggers = E.lang === 'vhdl' ? triggersOfReads(body, { calls: true }) : it.comb ? triggersOfComb(body) : triggersOfStar(body);
    // (a concurrent assertion and a concurrent procedure call: for the parts that they name, #11318)
    if (E.lang === 'vhdl' && it.body.length === 1 && ['assert', 'call'].includes(it.body[0].kind)) triggers = partTriggers(triggers, body);
  }
  else {
    triggers = it.sens.flatMap(s => bindTrigger(PE, s.expr, s.edge, it.loc));
    const edged = triggers.some(t => t.edge !== 'any');
    // (signals alone run once at the start, for their change from X; a named event has none, so a list with one waits,
    // its signals too, as an event control does: IEEE 1800-2017 9.4.2, 15.5.2, #9609)
    const named = triggers.some(t => t.sig?.t?.event);
    mode = E.lang === 'vhdl' ? 'sens' : (edged || named ? 'wait-first' : 'comb');
  }
  // (an event control on a virtual interface's signal, #8836: a loop that waits on the one it has each time)
  if (triggers.some(t => t.dyn)) { body = { k: 'event', triggers, dyn: true, stmt: body, loc: it.loc }; triggers = []; mode = 'loop'; }
  const label = it.label || (it.initial ? `initial_${it.loc?.line}` : `${E.lang === 'vhdl' ? 'process' : 'always'}_${it.loc?.line}`);
  const proc = addProc(E, {
    name: E.prefix + label, kind: 'process', mode, body, triggers, lang: E.lang, loc: it.loc, file: E.file,
    frameInit: fb.makeInit(), varNames: fb.names, varTypes: fb.types, item: it, sens: it.sens, ...(it.comb && { comb: true }),
  });
  // (not enumerable: the expression walkers do not go from a reference into the whole process)
  Object.defineProperty(PE.procRef, 'proc', { value: proc, enumerable: false });
}

// ---------------------------------------------------------------- a module that contains itself (#10244)
// One inside a generate may end (a tree of adders, its width halved at each level): it is elaborated, up to the depth's
// limit. One with no generate on its way never ends, whatever its parameters: refused at its first instance.

/** The error of an instance of `mod` at `site` ({ it, file, generated }) in the instance `inst`, when `mod` contains itself
 *  there with no generate on the way: { message, loc, cycle: its modules, to say it once }; null when it does not. The same
 *  one wherever its cycle is entered. */
function recursionError(inst, mod, site) {
  // the cycle's instances, outermost first: [{ mod: the module it is in, site }]
  const cycle = [];
  for (let i = inst, s = site; ; s = i.site, i = i.parent) {
    if (!i || s.generated) return null;
    cycle.unshift({ mod: i.mod, site: s });
    if (i.mod === mod) break;
  }
  // the module it is said of: one named as a primitive, else the first by name
  const rank = m => (isUnisimPrimitive(m.name) ? '0' : '1') + m.name.toLowerCase();
  const n = cycle.reduce((best, c, k) => (rank(c.mod) < rank(cycle[best].mod) ? k : best), 0);
  const [first, ...rest] = [...cycle.slice(n), ...cycle.slice(0, n)];
  const name = first.mod.name, through = rest.map(c => `'${c.mod.name}'`).join(', ');
  const last = rest.at(-1) || first;   // (its instance is the module itself)
  const primitive = isUnisimPrimitive(name) ? `: instance '${last.site.it.name}' is this module, not the primitive ${name.toUpperCase()} (rename the module)` : '';
  const at = primitive ? last : first;
  return {
    cycle: `${name},${through}`,
    message: `module '${name}' contains itself${through ? `, through ${through}` : ''}${primitive || ` (instance '${at.site.it.name}')`}`,
    loc: { ...at.site.it.loc, file: at.site.file },
  };
}

/** The error of an instance of `mod` past the depth's limit, `max`: the module named when it contains itself. */
function tooDeepError(mod, path, parent, max) {
  for (let i = parent; i; i = i.parent) if (i.mod === mod) return `module '${mod.name}' contains itself more than ${max} levels deep: no generate ends it`;
  return `instance hierarchy too deep at ${path}`;
}

function elabChild(E, it) {
  if (E.ctx.tooDeep) return;
  const { mod, unknown } = instanceModule(n => findModule(E.ctx.lib, n), it);
  if (unknown) diag(E, `entity '${mod.name}' has no architecture '${it.arch}'${architecturesText(mod)}`, it.loc);   // (#10264)
  // a module that contains itself whatever its parameters are: refused here, before its ports are looked at (#10244)
  const site = { it, file: E.file, generated: !!E.generated }, rec = mod && recursionError(E.inst, mod, site);
  if (rec) {
    const said = (E.ctx.recursions ||= new Set());
    if (!said.has(rec.cycle)) { said.add(rec.cycle); diag(E, rec.message, rec.loc); }
    return;
  }
  const name = E.prefix + it.name;
  // bind connection expressions in the parent scope
  const conns = [];
  const childPorts = mod ? mod.ports : [];
  const ci = !mod || mod.lang === 'vhdl' || E.lang === 'vhdl';
  it.conns.forEach((c, k) => {
    if (c.port === '*') {
      for (const p of childPorts) {
        if (conns.some(x => x.port === p.name)) continue;
        if (E.sc.lookup(p.name)) conns.push({ port: p.name, expr: { op: 'ref', name: p.name } });
      }
      return;
    }
    let pname = c.port;
    if (pname == null) {
      if (!mod) pname = `p${k}`;
      else if (k >= childPorts.length) { diag(E, `too many port connections for '${it.module}'`, it.loc); return; }
      else pname = childPorts[k].name;
    } else if (mod) {
      const p = childPorts.find(p => p.name === pname) || (ci && childPorts.find(p => p.name.toLowerCase() === pname.toLowerCase()));
      if (!p) { diag(E, `module '${mod.name}' has no port '${pname}'`, it.loc); return; }
      pname = p.name;
    }
    conns.push({ port: pname, expr: c.expr, formal: c.formal || null });
  });
  const portConns = new Map();
  // (the ports connected to nothing on purpose: Verilog `.P()`, VHDL `P => open`)
  const openPorts = new Set(conns.filter(c => !c.expr).map(c => c.port));
  for (const c of conns) {
    if (!c.expr) continue;
    const pdecl = childPorts.find(p => p.name === c.port);
    let node = null, lnode = null;
    try {
      // VHDL `P => (others => '0')`: an aggregate takes the type of the port, known once the instance's
      // generics are (bound in elabPort)
      if (E.lang === 'vhdl' && c.expr.op === 'aggregate' && !c.formal && pdecl && pdecl.dir === 'in' && (c.expr.items.some(i => i.choices) || !ofBits(E, mod, pdecl))) {
        portConns.set(c.port, { node: null, aggregate: c.expr, E, loc: it.loc, text: exprText(c.expr) });
        continue;
      }
      node = bindExpr({ ...E, implicitNets: true }, c.expr, formalType(E, mod, pdecl, c.expr), it.loc);
      if (E.lang === 'vhdl') vhdlActual(E, c, it);
      if (pdecl && pdecl.dir !== 'in' && isLvalueExpr(c.expr)) lnode = bindLvalue({ ...E, implicitNets: true }, c.expr, it.loc);
    } catch (e) {
      if (!(e instanceof ElabError)) throw e;
      diag(E, e.message, e.loc || it.loc);
      continue;
    }
    if (c.formal) {
      // VHDL `P(3) => a, P(2) => b` / `P(7 downto 4) => x`: each sub-element formal connects its own bits
      let pc = portConns.get(c.port);
      if (!pc || !pc.parts) { pc = { parts: [], node: null, lnode: null, E, loc: it.loc, text: '' }; portConns.set(c.port, pc); }
      pc.parts.push({ formal: c.formal, node, lnode, text: exprText(c.expr) });
      pc.text = pc.parts.map(x => `${exprText(x.formal)} => ${x.text}`).join(', ');
      continue;
    }
    portConns.set(c.port, { node, lnode, E, loc: it.loc, text: exprText(c.expr), expr: c.expr });
  }
  if (!mod) {
    diag(E, `module/entity '${it.module}' not found (instance '${it.name}')`, it.loc);
    const bb = { name, path: `${E.inst.path}.${name}`, module: it.module, lang: null, blackbox: true, ports: [], signals: [], children: [], procs: [], params: [], parent: E.inst, loc: it.loc, file: E.file };
    bb.connInfo = [...portConns].map(([port, c]) => ({ port, dir: 'inout', node: c.node, text: c.text, reads: readsOf(c.node) }));
    E.inst.children.push(bb);
    return;
  }
  // parameter overrides
  const ov = new Map();
  it.params.forEach((p, k) => {
    if (!p.value) return;
    let pname = p.name;
    if (pname == null) {
      const nonLocal = mod.params.filter(x => !x.local);
      if (k >= nonLocal.length) { diag(E, `too many parameter overrides for '${mod.name}'`, it.loc); return; }
      pname = nonLocal[k].name;
    } else {
      const decl = mod.params.find(x => x.name === pname || (ci && x.name.toLowerCase() === pname.toLowerCase()));
      if (!decl) {
        // Silinx's own primitive models (UNISIM / SIMPRIM) ignore attributes they do not model
        const prim = String(mod.file || '').startsWith('<silinx>/');
        diag(E, prim ? `primitive '${mod.name}': generic '${pname}' is not modelled, ignored` : `module '${mod.name}' has no parameter '${pname}'`, it.loc, prim ? 'warning' : undefined);
        return;
      }
      pname = decl.name;
    }
    // VHDL `G => (others => '0')`: an aggregate takes the generic's declared type (when it does not
    // depend on the instance's other generics)
    const pd = mod?.params.find(x => x.name === pname);
    let expect = formalType(E, mod, pd, p.value);
    if (E.lang === 'vhdl' && p.value.op === 'aggregate') {
      try { if (pd?.type) expect = elabType(E, pd.type, true); } catch (e) { if (!(e instanceof ElabError)) throw e; }
    }
    const n = bindExpr(E, p.value, expect, it.loc);
    ov.set(pname, { val: constOf(E, n, it.loc), t: n.t, open: withBounds(n, p.value).t, text: n.strText, ...(E.lang === 'verilog' && { sized: sizedValue(E, p.value, p.loc ?? it.loc) }) });
  });
  const component = componentDefaults(E, it, mod, ov);
  componentInputs(component, it, mod, ov, portConns);
  // an array of instances (u [3:0] (…), IEEE 1364-2005 12.1.2): one instance per index, u[3] … u[0];
  // an actual as wide as the port goes to every instance, one n times as wide is split, its most
  // significant part to the leftmost index (arrayConn, when the port's width is known)
  let idxs = [null];
  if (it.array) {
    const r = evalRange(E, it.array);
    idxs = [];
    for (let k = r.left; ; k += r.left > r.right ? -1 : 1) { idxs.push(k); if (k === r.right) break; }
  }
  idxs.forEach((idx, j) => {
    const iname = idx === null ? name : `${name}[${idx}]`;
    let pc = portConns;
    if (idx !== null) pc = new Map([...portConns].map(([k, c]) => [k, c.parts ? c : { ...c, arr: { n: idxs.length, j } }]));
    const child = elabInstance(E.ctx, mod, iname, `${E.inst.path}.${iname}`, withDefparams(E, it, mod, iname, ov, ci), pc, E.inst, (E.depth || 0) + 1, site);
    child.loc = it.loc; child.instFile = E.file;
    if (it.attrs || E.labelPads) child.pad = padAttrs(it.attrs, E.labelPads?.get(it.name));
    child.connInfo = mod.ports.map(p => {
      const c = pc.get(p.name);
      const port = child.ports.find(x => x.name === p.name);
      const parts = c?.parts || [];
      const node = port?.connNode ?? c?.node ?? null, lnode = port?.connLnode ?? c?.lnode;
      return {
        port: p.name, dir: p.dir, t: port?.t, text: c?.text ?? null, node,
        reads: node ? readsOf(node) : new Set(parts.flatMap(x => (x.node ? [...readsOf(x.node)] : []))),
        writes: lnode ? writesOfL(lnode) : new Set(parts.flatMap(x => (x.lnode ? [...writesOfL(x.lnode)] : []))),
      };
    });
    for (const p of mod.ports) {
      // (a primitive's input left open on purpose in Verilog, `.B()` of a cascaded MULT18X18SIO: as XST, no warning, #893)
      if (E.lang === 'verilog' && String(mod.file || '').startsWith('<silinx>/') && openPorts.has(p.name)) continue;
      if (p.dir === 'in' && !portConns.has(p.name) && (!p.default || component?.ports.some(c => lc(c.name) === lc(p.name))))
        diag(E, `input port '${p.name}' of '${iname}' is not connected`, it.loc, 'warning');
    }
    E.inst.children.push(child);
  });
}

// The overrides ov of the instance named iname (one of an array of instances: b[1], #11138) with the defparams that name it:
// its own parameters, and the ones further down (passed on). An instance in generate blocks is named by them: foo.mod_a, bar[0].mod_b
function withDefparams(E, it, mod, iname, ov, ci) {
  const segs = iname.split('.'), own = (E.defparams || []).filter(dp => dp.path.length > segs.length && segs.every((s, i) => s === dp.path[i]));
  const given = E.ctx.defparams?.get(`${E.inst.path}.${iname}`);   // (by a path from elsewhere, or its own module's: #11210)
  if (!own.length && !given) return ov;
  const out = Object.assign(new Map([...ov, ...given || []]), { defparams: [] });
  for (const dp of own) {
    const rest = dp.path.slice(segs.length);
    if (rest.length > 1) { out.defparams.push({ ...dp, path: rest }); continue; }
    dp.used.yes = true;
    const decl = mod.params.find(x => x.name === rest[0] || (ci && x.name.toLowerCase() === rest[0].toLowerCase()));
    if (!decl) { diag(E, `defparam: module '${mod.name}' has no parameter '${rest[0]}'`, it.loc); continue; }
    out.set(decl.name, { val: dp.val, t: dp.t, sized: dp.sized });
  }
  return out;
}

// The generics the instance `it` does not map, of the values its component declares (#10893), added to the map `ov`; a default
// that is not a constant here, or a generic the module has not, leaves the module's own; one with no default is refused.
function componentDefaults(E, it, mod, ov) {
  if (E.lang !== 'vhdl') return null;
  const packages = E.ctx.lib.packages;
  const of = componentOf(E.inst.mod, it, n => packages.get(n) || packages.get(String(n).toLowerCase()));
  if (!of) return null;
  const CE = of.pkg ? { ...E, sc: packageScope(E.ctx, of.pkg.name, of.pkg.file), slvArith: of.pkg.slvArith, arith: of.pkg.arith } : E;
  for (const g of unmapped(of.component, it)) {
    const p = mod.params.find(x => !x.local && x.name.toLowerCase() === g.name.toLowerCase());
    if (!p || ov.has(p.name)) continue;
    if (!g.default) throw new ElabError(`generic '${g.name}' of component '${of.component.name}' has no value: the component gives it no default, so the instance maps it`, it.loc);
    try {
      const n = bindExpr(CE, g.default, elabType(CE, g.type, true), it.loc);
      ov.set(p.name, { val: constOf(CE, n, it.loc), t: n.t, open: withBounds(n, g.default).t, text: n.strText, byDefault: g.default });
    } catch (e) { if (!(e instanceof ElabError)) throw e; }
  }
  return { E: CE, ports: of.component.ports, generics: of.component.generics };
}

// The inputs that an instance of a component leaves open, or does not name: connected to the component's default, not left to the entity's
// (#11698, IEEE 1076-1993, 5.2.2, as in GHDL), with the generics that the instance has.
function componentInputs(component, it, mod, ov, portConns) {
  if (!component?.ports.some(p => p.dir === 'in' && p.default)) return;
  const CE = { ...component.E, sc: new Scope(component.E.sc) };
  for (const g of component.generics) {
    const value = ov.get(mod.params.find(x => !x.local && lc(x.name) === lc(g.name))?.name);
    if (value) CE.sc.def(g.name, { kind: 'const', val: value.val, t: value.t });
  }
  for (const c of component.ports) {
    const p = mod.ports.find(x => lc(x.name) === lc(c.name));
    if (c.dir !== 'in' || !c.default || p?.dir !== 'in' || portConns.has(p.name)) continue;
    portConns.set(p.name, { node: bindExpr(CE, c.default, elabType(CE, c.type, true), it.loc), lnode: null, E: CE, loc: it.loc, text: exprText(c.default), expr: c.default });
  }
}

// Whether a VHDL port's type is a vector or a scalar: an aggregate for another one is its elements' values (#12026; its range
// left out: it may be of the instance's generics)
function ofBits(E, mod, p) {
  try { return elabType({ ...E, sc: new Scope(usesScope(E.ctx, mod, 'vhdl')), file: mod.file }, { ...p.type, range: null, con: null }, true).kind === 'logic'; } catch (e) { if (!(e instanceof ElabError)) throw e; return true; }
}

// VHDL-93's actual of a port (#2565): an operator on a signal, or a signal's index, is an error (as in XST)
function vhdlActual(E, c, it) {
  const reads = (e) => { try { return readsOf(bindExpr(E, e, null, it.loc)).size > 0; } catch { return false; } };
  const bad = actualProblem(c.expr, reads);
  if (!bad) return;
  const what = bad.kind === 'operator' ? 'the result of an operator on a signal' : 'indexed by a signal';
  diag(E, `port '${c.port}' of '${it.name}': the actual is ${what}, not a static signal name`, it.loc);
}

// The bits of lvalue L from bit lo, w bits (a concatenation: the parts these bits fall in)
function sliceL(L, lo, w) {
  if (lo === 0 && w === L.t.w) return L;
  if (L.k !== 'cat') return { k: 'slice', base: L, lo, t: vecT(w) };
  const pieces = [];
  let off = 0;
  for (let k = L.parts.length - 1; k >= 0; k--) {
    const P = L.parts[k], pw = P.t.w;
    const a = Math.max(lo, off), b = Math.min(lo + w, off + pw);
    if (a < b) pieces.unshift(sliceL(P, a - off, b - a));
    off += pw;
  }
  return pieces.length === 1 ? pieces[0] : { k: 'cat', parts: pieces, t: vecT(w) };
}

// The connection of one instance of an array of instances to a port of w bits
function arrayConn(E, conn, w, pname) {
  const { n, j } = conn.arr;
  const c = { ...conn };
  delete c.arr;
  const aw = (conn.node || conn.lnode)?.t?.w;
  if (aw === undefined || aw === w) return c;
  if (aw !== n * w) {
    diag(conn.E, `port '${pname}': the actual has ${aw} bits, neither ${w} nor ${n} x ${w}`, conn.loc, 'warning');
    return c;
  }
  const lo = (n - 1 - j) * w;
  c.fromArr = true;
  if (c.node) c.node = { k: 'slice', base: c.node, lo, t: vecT(w) };
  if (c.lnode) c.lnode = sliceL(c.lnode, lo, w);
  return c;
}

// Generate blocks are scopes of their own: a named one (or an unnamed one, genblk<n>) is entered
// in the enclosing scope as { kind: 'gen', sc }, a generate loop as { kind: 'genarr', elems: index ->
// { kind: 'gen', sc } }, so that hierarchical names reach into them (hierResolve).
function elabGenFor(E, it) {
  const genScope = new Scope(E.sc);
  const GE0 = { ...E, sc: genScope, generated: true };
  const ix = boundType(E, it.init, it.cond?.b, null, it.loc), first = bindExpr(GE0, it.init, ix), t = loopType(E, first.t, INT);
  let i = constOf(GE0, first, it.loc);
  let guard = 0;
  // (over bit or std_logic: counted by positions, its parameter the value there, #12070)
  const cond = ix?.of ? { ...it.cond, b: { op: 'int', value: String(V.toNum(constOf(GE0, bindExpr(GE0, it.cond.b, ix), it.loc))) } } : it.cond;
  const arr = { kind: 'genarr', elems: new Map() };
  if (it.label) E.sc.def(it.label, arr);
  for (;;) {
    const sc = new Scope(E.sc);
    sc.def(it.var, { kind: 'const', val: V.resize(V.withSign(i, true), 32), t, turn: true });
    const GE = { ...E, sc, generated: true };
    if (!V.isTrue(constOf(GE, bindExpr(GE, cond), it.loc))) break;
    if (++guard > 4096) throw new ElabError('generate loop does not terminate', it.loc);
    const idx = V.toDec(i, true);
    GE.prefix = `${E.prefix}${it.label}[${idx}].`;
    arr.elems.set(Number(idx), { kind: 'gen', sc });
    const next = constOf(GE, bindExpr(GE, it.step), it.loc);
    if (ix?.of) sc.def(it.var, { kind: 'alias', rv: { ...loopValue(ix.of, { k: 'c', val: i, t: INT }, false, { BIT, BOOL, INT, fold }), k: 'c', val: stdPosition({ last: ix.of.bit ? 1 : 8 }, i) }, lv: null, t: ix.of });
    for (const d of it.decls || []) safe(GE, d.loc, () => bindDecl(GE, d));
    elabItems(GE, it.items);
    i = next;
  }
}

function elabGenIf(E, it) {
  // else if / the next case alternative: the same construct, in the same scope; the chain walked in a loop (#3500)
  let c;
  for (;;) {
    c = V.isTrue(constOf(E, bindExpr(E, it.cond), it.loc));
    if (c || !it.elseChain) break;
    it = it.else[0];
  }
  if (!c && !it.else?.length && !it.elseDecls?.length) return;
  const label = c ? it.label : it.elseLabel ?? it.label;
  const sc = new Scope(E.sc);
  const GE = { ...E, sc, generated: !it.block || E.generated, prefix: label ? `${E.prefix}${label}.` : E.prefix };
  if (c && it.block) (E.ctx.design.blocks ??= new Set()).add(`${E.inst.path}.${E.prefix}${label}`);
  else if (label && E.lang === 'vhdl') (E.ctx.design.conditions ??= new Set()).add(`${E.inst.path}.${E.prefix}${label}`);
  if (label && !(it.block && E.sc.get(label))) E.sc.def(label, { kind: 'gen', sc });   // (a block's label that is a declaration's too: said by the parser)
  for (const d of (c ? it.decls : it.elseDecls) || []) safe(GE, d.loc, () => bindDecl(GE, d));
  elabItems(GE, (c ? it.then : it.else) || []);
}

// ---------------------------------------------------------------- aliases
// the same of a string (#12140)
function ofString(d, n, t, proc) {
  if (n.t.slen !== undefined && n.t.slen !== t.slen) {
    throw new ElabError(proc ? `parameter '${d.name}' of '${proc}' has ${t.slen} elements, and its actual has ${n.t.slen}`
      : `alias '${d.name}' has ${t.slen} elements, and the object it names has ${n.t.slen}`, d.loc);
  }
  return { ...n, t };
}

// An alias's object `n` with the bounds and the direction of the alias's own subtype, when it gives some (alias z :
// std_logic_vector(3 downto 0) is x;, #10265): its leftmost element is the object's. (An array of vectors: in
// its object's direction only, a value being kept from its lowest index, #10271.)
export function aliasBounds(E, d, n, proc = null) {
  const whole = d.type && wholeAlias(E, d, n), t = d.type && !whole ? elabType(E, d.type, true) : null, o = n.t;
  if (whole || (t?.kind === 'str' && o.kind === 'str' && t.slen !== undefined)) return whole || ofString(d, n, t, proc);
  if (!t || t.unconstrained || t.partial || t.kind !== o.kind || (t.kind !== 'logic' && t.kind !== 'array') || t.scalar || o.scalar) return n;
  const len = x => (x.kind === 'array' ? x.len : x.w), range = x => `${x.left} ${x.desc ? 'downto' : 'to'} ${x.right}`;
  if (len(t) !== len(o)) {
    throw new ElabError(proc ? `parameter '${d.name}' of '${proc}' has ${len(t)} elements, and its actual has ${len(o)}`
      : `alias '${d.name}' has ${len(t)} elements, and the object it names has ${len(o)}`, d.loc);
  }
  if (t.left === o.left && t.right === o.right) return n;
  if (against(t, n)) {
    throw new ElabError(proc ? `parameter '${d.name}' of '${proc}': an array of vectors against its actual's direction (${range(t)}, its actual's ${range(o)}) is not supported`
      : `alias '${d.name}': an array of vectors against its object's direction (${range(t)}, its object's ${range(o)}) is not supported`, d.loc);
  }
  return { ...n, t: { ...o, left: t.left, right: t.right, desc: t.desc, ...(t.kind === 'array' ? { lo: t.lo } : {}) } };
}
