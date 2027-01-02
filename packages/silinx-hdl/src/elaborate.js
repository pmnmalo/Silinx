// Elaboration: builds the instance hierarchy from parsed units, evaluates parameters/generics,
// unrolls generate blocks, resolves names and binds IR expressions/statements into executable
// nodes (see interp.js). Works for Verilog, VHDL and mixed designs.
//
// Bound expression nodes:  { k, t, ... }
//   c(val) sig(sig) loc(i) bit(base,index) elem(base,index) slice(base,lo) dslice(base,left,right)
//   pslice(base,start,dir) un(o,a) bin(o,a,b) cond(c,a,b) cat(parts) repl(count,a) conv(a,ext)
//   call(fn,args) sys(name,args) edge(sig,pos) event(sig) str(value) image(a) strcat(parts) arr(elems) now
// Bound statements: blk asg if case for forrange while repeat forever exit next ret null delay event wait task sys report assert
import * as V from './values.js';
import { walk } from './bound-walk.js';
import { MAX_BITS, MAX_ELEMENTS, constMessage, walkItems, widthMessage } from './util.js';
import { evalE, newBudget, runSync, exec, strToVal } from './interp.js';
import { addArchitecture, configurationErrors, usedArchitectures } from './architectures.js';
import { purityErrors } from './vhdl/purity.js';
import { declaredNames, interfaceNames, labelErrors, declarationErrors } from './vhdl/labels.js';
import {
  BUILTIN_SUBPROGRAMS, bindExpr, defSubAlias, fieldNode, hierResolve, lookupScoped, notDeclared, ofPrefix, packedElem, partNode, positional, sliceNode, pickOverload } from './elab-expr.js';
import { atEntry, bindBlock, cI, stringChar, writeTarget } from './elab-stmt.js';
import { svClasses } from './verilog/sv-interfaces-lazy.js';
import { aliasBounds, MEM_STYLES, addProc, attrText, elabInstance, portStarts, settleDefparams, newSignal, refuseSpecparam, setPadAttr, setSigAttr } from './elab-instance.js';
import { PAD_ATTRS } from './pad-attrs.js';
import { arrayOf, constrain, elementsFit, noBounds, partly, recordOf, settled, withBounds } from './elab-bounds.js';
import { outsideErrors, valueWithin } from './elab-turns.js';
import { boundType, defLiterals, enumOf, indexOf, literalsUse, markType, usedBoth, wholeType } from './elab-literal.js';
export { bindBlock, cI } from './elab-stmt.js';
export { newSignal } from './elab-instance.js';
export { architectureOf, instanceModule, usedArchitectures } from './architectures.js';
// (bindExpr, exported by elaborate.js before #405, still exported from here)
export { bindExpr };

export const INT = { kind: 'int', w: 32, s: true, left: 31, right: 0, desc: true };
export const BOOL = { kind: 'bool', w: 1, s: false, left: 0, right: 0, desc: true, scalar: true };
export const BIT = { kind: 'logic', w: 1, s: false, left: 0, right: 0, desc: true, scalar: true };
export const TIME = { kind: 'time', w: 64, s: true, left: 63, right: 0, desc: true };
export const REAL = { kind: 'real', w: 64, s: true, left: 63, right: 0, desc: true };
export const STR = { kind: 'str', w: 0, s: false };
// VHDL CHARACTER: an enumeration of the 256 ISO 8859-1 characters (values: the character codes)
export const CHAR = { kind: 'enum', name: 'character', char: true, names: Array.from({ length: 256 }, (_, i) => String.fromCharCode(i)), w: 8, s: false, left: 7, right: 0, desc: true };
export const charConst = ch => ({ k: 'c', val: V.fromInt(ch.charCodeAt(0) & 255, 8, false), t: CHAR });
// a character literal of a user enumeration type (type abc is ('A', 'B', 'C'))
export function enumChar(t, ch) {
  const i = t.names.indexOf(`'${ch}'`);
  return i < 0 ? null : { k: 'c', val: V.fromInt(i, t.w, false), t };
}
// (an expression's result past MAX_BITS, a concatenation's, a replication's: an error of the file, #3555)
export const vecT = (w, s = false) => {
  if (w > MAX_BITS) throw new ElabError(widthMessage('the expression', w));
  return { kind: 'logic', w, s, left: w - 1, right: 0, desc: true };
};

export const PHYS = { __proto__: null, fs: 0.001, ps: 1, ns: 1e3, us: 1e6, ms: 1e9, sec: 1e12, s: 1e12 };

export class ElabError extends Error {
  constructor(msg, loc) { super(msg); this.loc = loc; }
}

// VHDL subprograms of one name from several regions (a package's own and one a use clause makes
// visible: light8080's hstr(unsigned) and txt_util's hstr(std_logic_vector)) are overloads of each
// other; the inner ones come first, so one of the same signature hides the outer one
const vhdlFunc = e => e?.kind === 'func' && e.E?.lang === 'vhdl';
function mergeFuncs(a, b) {
  const alts = [...new Set([...(a.alts || [a]), ...(b.alts || [b])])];
  return alts.length === (a.alts || [a]).length ? a : { ...a, alts };
}

export class Scope {
  constructor(parent = null) { this.map = new Map(); this.parent = parent; }
  def(name, entry) { this.map.set(name, entry); return entry; }
  get(name) { return this.map.get(name); }
  lookup(name) {
    let found = null;
    for (let s = this; s; s = s.parent) {
      const e = s.get(name);
      if (!e) continue;
      if (!found) { if (!vhdlFunc(e)) return e; found = e; continue; }
      if (!vhdlFunc(e)) break;
      found = mergeFuncs(found, e);
    }
    return found ?? (name.includes('::') ? Scope.scoped?.(this, name) ?? null : null);   // (T::x of a class: sv-class.js, #8665)
  }
  local(name) { return this.get(name) || null; }
}

// SystemVerilog: the scope of the packages a module (or package) imports and of every package's
// scoped names (p::name), looked up in the package scopes when used (packages that import each
// other are complete by then; a copy made while one was being elaborated would miss its names)
class ImportScope extends Scope {
  constructor(parent, imports, scoped) { super(parent); this.imports = imports; this.scoped = scoped; }
  get(name) {
    const own = this.map.get(name);
    if (own) return own;
    const i = name.indexOf('::');
    if (i > 0 && this.scoped.has(name.slice(0, i))) return this.scoped.get(name.slice(0, i))?.map.get(name.slice(i + 2));   // (else C::x of an imported class, #8804)
    for (const ps of this.imports) { const e = ps.map.get(name); if (e) return e; }
    return undefined;
  }
}

// The slots of a process's or a subprogram's variables. A subprogram declared in a process or in
// another subprogram reads and writes the variables of the enclosing ones in their frames (#182):
// level is the depth of the frame (a process's, or a subprogram's declared outside processes: 0),
// parent the enclosing one.
export class FrameBuilder {
  constructor(parent = null) { this.inits = []; this.types = []; this.names = []; this.parent = parent; this.level = parent ? parent.level + 1 : 0; }
  // (name: the variable's, a debugger's stop shows its value, #6650)
  alloc(t, init, name = null) { this.inits.push(init); this.types.push(t); this.names.push(name); return this.inits.length - 1; }
  makeInit() {
    const inits = this.inits;
    return () => inits.map(v => (Array.isArray(v) ? v.slice() : v));
  }
  probe() { return this.inits.map(v => (Array.isArray(v) ? v.slice() : v)); }
}

// A context to evaluate an expression at elaboration: the variables (loop variables, those of the
// enclosing frames) at their initial values, no run-time checks
export function probeCtx(E) {
  const outer = [];
  for (let f = E.fb?.parent; f; f = f.parent) outer.unshift(f.probe());
  return { frame: E.fb ? E.fb.probe() : [], outer, sim: null, depth: 0, probe: true, budget: newBudget() };
}

// A variable: a slot of its frame; one of an enclosing process or subprogram (a procedure declared
// in a process using the process's variables, #182) names that frame's level (up)
// (loop: a for loop's variable, whose first value an elaboration probe knows, #4358)
export const locNode = (E, entry, name) => ({ k: 'loc', i: entry.i, t: entry.t, name, ...(entry.fk ? { fk: entry.fk } : E.fb && entry.lvl != null && entry.lvl !== E.fb.level ? { up: entry.lvl } : {}), ...(entry.loop ? { loop: true } : {}) });

// ---------------------------------------------------------------- library
export function buildLibrary(parsedFiles) {
  const lib = { modules: new Map(), packages: new Map(), errors: [], files: new Map() };
  const archs = [];
  for (const pf of parsedFiles) {
    lib.errors.push(...(pf.errors || []));
    for (const u of pf.units) {
      if (u.kind === 'module') {
        if (lib.modules.has(u.name) && !lib.modules.get(u.name).entityOnly)
          lib.errors.push({ file: u.file, line: u.loc?.line || 1, col: 1, severity: 'warning', message: `module '${u.name}' redefined (previous in ${lib.modules.get(u.name).file})` });
        lib.modules.set(u.name, u);
      } else if (u.kind === 'package') lib.packages.set(u.name, u);
      else if (u.kind === 'architecture') archs.push(u);
    }
  }
  // pure functions (#185) using what another file declares: a package's signals and impure
  // functions, the ports of an entity (each file's parse reported what it declares itself; this
  // one, with all the files, replaces it: the first thing a function uses may be of another file)
  const at = e => `${e.file}:${e.line}:${e.check}`;
  for (const pf of parsedFiles) {
    if (pf.lang !== 'vhdl' || (pf.errors || []).some(e => e.severity === 'error')) continue;
    for (const e of purityErrors(pf.units, { file: pf.file, text: pf.text, packages: n => lib.packages.get(n), entityOf: a => findModule(lib, a.entity) })) {
      const k = lib.errors.findIndex(x => at(x) === at(e));
      if (k >= 0) lib.errors[k] = e; else lib.errors.push(e);
    }
  }
  for (const a of archs) {
    const ent = findModule(lib, a.entity);
    if (!ent) { lib.errors.push({ file: a.file, line: a.loc?.line || 1, col: 1, severity: 'error', message: `architecture '${a.name}' of unknown entity '${a.entity}'` }); continue; }
    // the labels of an architecture of an entity of another file: not the names of its ports,
    // generics, declarations (#192; those of the architecture itself were checked by the parser)
    const names = [...interfaceNames(ent), ...declaredNames((ent.entityPart || ent).decls)].map(n => ({ ...n, file: ent.file }));
    if (a.labels) lib.errors.push(...labelErrors(a.labels, names, a.file, { labels: false }));
    // (and its declarations: an entity and its architecture are one region, #5360)
    lib.errors.push(...declarationErrors(a.decls.slice(0, a.ownDecls ?? a.decls.length), names, a.file));
    addArchitecture(ent, a);
  }
  for (const pf of parsedFiles) if (pf.configurations) lib.errors.push(...configurationErrors(pf.configurations, pf.file, n => findModule(lib, n)));
  return lib;
}

export function findModule(lib, name) {
  if (lib.modules.has(name)) return lib.modules.get(name);
  const ln = name.toLowerCase();
  for (const [k, m] of lib.modules) if (k.toLowerCase() === ln) return m;
  return null;
}

// The names (lower case) of the modules that `modules` instantiate, in the architectures the design takes (#10264); an
// entity's architecture that instantiates another of its own does not make it one of them.
function instantiated(lib, modules) {
  const used = new Set();
  for (const m of usedArchitectures(modules, n => findModule(lib, n))) {
    walkItems(m.items, it => { if (it.kind === 'instance' && !(it.arch && it.arch !== m.arch && it.module.toLowerCase() === m.name.toLowerCase())) used.add(it.module.toLowerCase()); });
  }
  return used;
}

// Modules that are never instantiated by another module (top-level candidates).
export function topCandidates(lib) {
  const used = instantiated(lib, [...lib.modules.values()]);
  return [...lib.modules.values()].filter(m => !used.has(m.name.toLowerCase())).map(m => m.name);
}

// The roots of the Implementation view's hierarchy (#2877), as ISE's: the top module first, always a root (its
// sub-tree under it) even when another module instantiates it, then the `visible` modules no visible module
// instantiates (a module instantiated only from a test bench is a root too; the top's former parent one of them).
export function implRoots(lib, { top = '', visible = () => true } = {}) {
  const used = instantiated(lib, [...lib.modules.values()].filter(m => visible(m.name)));
  const topMod = top ? findModule(lib, top) : null;
  const first = topMod && visible(topMod.name) ? [topMod.name] : [];
  return first.concat([...lib.modules.values()].filter(m => m !== topMod && visible(m.name) && !used.has(m.name.toLowerCase())).map(m => m.name));
}

// ---------------------------------------------------------------- elaboration entry
export function elaborate(lib, topName, opts = {}) {
  const design = {
    top: null, signals: [], procs: [], diags: [], lib,
    maxDepth: opts.maxDepth || 64,
  };
  const top = findModule(lib, topName);
  if (!top) {
    design.diags.push({ file: '', line: 1, col: 1, severity: 'error', message: `top module '${topName}' not found` });
    return design;
  }
  const ctx = { design, lib, pkgScopes: new Map(), defparams: opts.defparams };
  try {
    // opts.generics: { NAME: integer | boolean } overrides the top module's generics / parameters (a boolean: a VHDL
    // boolean generic's, a test bench's levels given its top, #8122)
    const ov = new Map(Object.entries(opts.generics || {}).flatMap(([k, v]) => { const e = typeof v === 'boolean' ? { val: v ? V.ONE : V.ZERO, t: BOOL } : { val: V.fromInt(v, 32, true), t: INT }; return [[k, e], [k.toLowerCase(), e]]; }));
    design.top = elabInstance(ctx, top, top.name, top.name, new Map([...opts.defparams?.get(top.name) || [], ...ov]), new Map(), null, 0);
  } catch (e) {
    if (!(e instanceof ElabError)) throw e;
    design.diags.push({ file: top.file, line: e.loc?.line || 1, col: e.loc?.col || 1, severity: 'error', message: e.message });
  }
  return settleDefparams(outsideErrors(portStarts(design)), opts, o => elaborate(lib, topName, o));   // (#11210, #11179)
}

export function diag(E, msg, loc, sev = 'error', tool) {
  // (a location of another file: a call nested too deep in a function of a package, #3508)
  const file = loc?.file || E.file;
  // (an expression without a location, as a call in a declaration's range: the declaration's, #16)
  if (!loc?.line) loc = E.at || loc;
  E.ctx.design.diags.push({ file, line: loc?.line || 1, col: loc?.col || 1, severity: sev, message: msg, ...(tool ? { tool } : {}) });
}

// ---------------------------------------------------------------- scopes for packages
const BUILTIN_VHDL = new Scope();
BUILTIN_VHDL.def('true', { kind: 'const', val: V.ONE, t: BOOL });
BUILTIN_VHDL.def('false', { kind: 'const', val: V.ZERO, t: BOOL });
for (const [n, sev] of [['note', 0], ['warning', 1], ['error', 2], ['failure', 3]]) BUILTIN_VHDL.def(n, { kind: 'const', val: V.fromInt(sev, 2, false), t: INT });
const BUILTIN_VLOG = new Scope();

export function packageScope(ctx, name, file, loc, diagE) {
  if (ctx.pkgScopes.has(name)) return ctx.pkgScopes.get(name);
  const pkg = ctx.lib.packages.get(name) || [...ctx.lib.packages.values()].find(p => p.name.toLowerCase() === name.toLowerCase());
  if (!pkg) {
    if (diagE) diag(diagE, `package '${name}' not found`, loc);
    return null;
  }
  const lang = pkg.lang || 'vhdl';
  // (cached before its parent scope is made: packages that refer to each other)
  const sc = new Scope(null);
  ctx.pkgScopes.set(name, sc);
  sc.parent = usesScope(ctx, pkg, lang);
  // package-level signals (e.g. SIMPRIM's GSR / GTS) belong to the package: one per design
  const pinst = { name: pkg.name, path: pkg.name, signals: [], procs: [], children: [], params: [], ports: [] };
  const E = { ctx, lang, sc, inst: pinst, file: pkg.file, timeUnit: lang === 'verilog' ? (pkg.timescale?.unit ?? 1000) : 1, fb: null, prefix: '', slvArith: pkg.slvArith, arith: pkg.arith, library: !!pkg.library, waits: [], inPackage: true };
  const ext = d => (d.kind === 'function' || d.kind === 'task') && String(d.name).includes('::');   // (extern bodies first, #8665)
  // (a typedef or a class that uses a class declared later by typedef class: bound again at the end, while that binds
  // more of them; then said, #8665)
  const bind = d => { try { bindDecl(E, d); } catch (e) { if (!(e instanceof ElabError)) throw e; if (e.waitFor && E.waits) E.waits.push(d); else diag(E, e.message, e.loc || d.loc); } };
  const classes = pkg.decls.filter(d => d.kind === 'class' || d.kind === 'classfwd');
  const SC = classes.length ? svClasses(ElabError, pkg.loc) : null;
  SC?.hold();   // (its classes' static initializers and checks at its end, #8665)
  let done = false;
  try {
    for (const d of [...pkg.decls.filter(ext), ...pkg.decls.filter(d => !ext(d))]) bind(d);
    for (let n = Infinity; E.waits?.length;) {
      const waits = E.waits.splice(0);
      if (waits.length >= n) E.waits = null;
      n = waits.length;
      waits.forEach(bind);
    }
    done = true;
  } finally { if (!done) SC?.release(() => true); }
  SC?.release(e => e instanceof ElabError && (diag(E, e.message, e.loc || pkg.loc), true));
  if (SC) SC.checkClasses(E, classes);   // (#8804)
  return sc;
}

export function usesScope(ctx, mod, lang) {
  const base = lang === 'vhdl' ? BUILTIN_VHDL : BUILTIN_VLOG;
  // SystemVerilog: every package's names by their scoped names (p::W, p::w_t, p::f(x))
  const vpkgs = lang === 'verilog' ? [...ctx.lib.packages.values()].filter(p => p.lang === 'verilog' && p !== mod) : [];
  if ((!mod.uses || !mod.uses.length) && !vpkgs.length) return base;
  if (lang === 'verilog') {
    // (the other packages' p::x: each one's scope made when first read, not here, so a package that imports another
    // never binds before that one has, as when that one's scope, being made, made it, #9088)
    const names = new Set(vpkgs.map(p => p.name)), made = new Map(), imports = [];
    const scoped = { has: n => names.has(n), get: n => { if (!made.has(n)) made.set(n, packageScope(ctx, n, mod.file, mod.loc, null)); return made.get(n); } };
    // (a module's: every package made now, as before, its errors said even when none is used)
    if (ctx.lib.packages.get(mod.name) !== mod) for (const n of names) scoped.get(n);
    for (const u of mod.uses || []) { const ps = packageScope(ctx, u, mod.file, mod.loc, { ctx, file: mod.file }); if (ps) imports.push(ps); }
    return new ImportScope(base, imports, scoped);
  }
  const sc = new Scope(base);
  for (const u of mod.uses || []) {
    const ps = packageScope(ctx, u, mod.file, mod.loc, { ctx, file: mod.file });
    if (ps) for (const [k, v] of ps.map) { const prev = sc.local(k); sc.def(k, vhdlFunc(prev) && vhdlFunc(v) ? mergeFuncs(prev, v) : usedBoth(ctx, prev, v)); }
  }
  return sc;
}

// ---------------------------------------------------------------- declarations
export function bindDecl(E, d) {
  switch (d.kind) {
    case 'class': case 'classfwd': return svClasses(ElabError, d.loc).declareClass(E, d);   // (SystemVerilog's, #8804)
    case 'type': {
      if (d.type.kind === 'enum') {
        const n = d.type.values.length;
        const w = Math.max(1, Math.ceil(Math.log2(n)));
        const t = { kind: 'enum', name: d.name, names: d.type.values, w, s: false, left: w - 1, right: 0, desc: true };
        E.sc.def(d.name, { kind: 'type', t });
        return void defLiterals(E, t);
      }
      if (d.type.kind === 'array' && !d.type.range) {
        E.sc.def(d.name, { kind: 'type', t: null, unconstrained: d.type, name: d.name });
        return;
      }
      const prev = E.lang === 'verilog' ? E.sc.local?.(d.name) : null;   // (a typedef class's class, #8665)
      const fwd = prev?.kind === 'type' && prev.t?.kind === 'class' && prev.t.cls.pending ? prev.t : null;
      // (C #(…) of a class declared later by typedef class: bound at the package's end, uvm_event_pool, #8665)
      const t = { ...(fwd ? svClasses(ElabError, d.loc).typedefClass(E, fwd, d.type) : elabType(E, d.type, E.lang === 'vhdl')), name: d.name };
      E.sc.def(d.name, { kind: 'type', t });
      return;
    }
    case 'const': {
      let t = d.type ? elabType(E, d.type, true) : null;
      if (d.specparam) E.ctx.specparams = true; else refuseSpecparam(E, d.value, d.loc);   // (#11232)
      let n = bindExpr(E, d.value, t, d.loc);
      if (t?.partial) t = settled(t, n.t, `the constant '${d.name}'`, d.loc);   // (#11966)
      if (E.entry && !isConstNode(n)) { atEntry(E, d, t && !t.unconstrained && !t.signedOnly ? t : n.t, true); return; }
      if (t?.signedOnly) n = signedOnly(n);
      else if (E.lang === 'verilog' && t && t.kind !== 'str') { n = strVec(E, n); ctxSize(n, t.w); }   // (a string's: its text)
      let val = valueWithin(E, n, constOf(E, n, d.loc));
      let ft = t;
      // (an unconstrained type: the value's bounds, #2548, elab-bounds.js's)
      if (!t || (t.kind === 'logic' && t.unconstrained) || t.signedOnly) ft = n.t;
      else if (t.kind === 'array' && t.unconstrained && !n.t.unconstrained) ft = n.t;
      else val = fitAny(val, t);
      if (t?.kind === 'logic' && t.unconstrained && E.lang === 'vhdl') ft = withBounds({ ...n, t: ft }, d.value).t;
      return void E.sc.def(d.name, { kind: 'const', val, t: ft, ...(d.specparam && { specparam: true }) });
    }
    case 'signal': {
      const t = elabType(E, d.type);
      let init = defaultValue(t, E.lang, d.net);
      let lateInit = null;
      if (d.init) {
        const n = bindExpr(E, d.init, t, d.loc);
        if (E.entry && !isConstNode(n)) { atEntry(E, d, t); return; }
        if (E.lang === 'verilog') ctxSize(n, t.w); if (t.kind === 'vif' || n.t.kind === 'vif') svClasses(ElabError, d.loc).checkHandle(t, n.t, d.loc);   // (virtual bus_if v = bus, #8836)
        // a module variable's initializer that is not constant (integer b = a + 1;, IEEE 1800-2017
        // 10.5): evaluated once at time 0, before the initial and always procedures start
        // (a library's block's or subprogram's static one too, a variable of the design of its own: UVM's `static proxy
        // p = new("proxy");` in a method, #8665; a design's refused, as Yosys does)
        if (E.lang === 'verilog' && (!E.fb || E.library) && !isConstNode(n)) lateInit = n;
        else if (E.lang === 'verilog' && E.fb && !isConstNode(n)) {
          // (an automatic one's initializer is an assignment at each entry: the parser made it so)
          throw new ElabError(`'${d.name}': a static variable of a block or a subprogram is initialized once, before time 0: its initializer must be constant; declare it automatic to initialize it at each entry (IEEE 1800-2017 6.21)`, d.loc);
        } else init = V.written(fitAny(valueWithin(E, n, constOf(E, n, d.loc)), t));
      }
      // (a static variable of an automatic subprogram, a class's method's static this_type m_inst;: kept from one call to
      // the next, as a class's static property is, one per run; UVM's registries' singletons, IEEE 1800-2017 6.21, #9093)
      if (E.autoStatics && d.lifetime === 'static' && !lateInit) {
        const ent = E.autoStatics.get(d.name) ?? { kind: 'sprop', cell: { init }, t, owner: null, qual: {}, name: d.name };
        E.autoStatics.set(d.name, ent);
        E.sc.def(d.name, ent);
        return;
      }
      if (E.fb && (d.net === 'variable' || E.inProcess) && !lateInit) {
        const i = E.fb.alloc(t, init, d.name);
        E.sc.def(d.name, { kind: 'loc', i, t, lvl: E.fb.level });
        return;
      }
      if (E.sc.local(d.name) && E.sc.local(d.name).kind === 'sig') { diag(E, `'${d.name}' redeclared`, d.loc, 'warning'); return; }
      // Verilog: a net without drivers is z (tri0 / tri1: pulled to 0 / 1)
      if (E.lang === 'verilog' && d.net === 'wire' && !d.init && t.kind === 'logic') init = d.wired === 'tri0' ? V.zero(t.w) : d.wired === 'tri1' ? V.mk(t.w, V.mask(t.w)) : V.mk(t.w, V.mask(t.w), V.mask(t.w), t.s);
      const sig = newSignal(E, `${E.prefix}${E.fb && E.subName ? `${E.subName}.` : ''}${d.name}`, t, init, d.net === 'variable' ? 'var' : 'signal', d.loc);
      if (d.init && !lateInit) sig.hasInit = true;
      if (lateInit) {
        const proc = addProc(E, { name: `${E.prefix}${d.name}_init`, kind: 'process', mode: 'initial', init: true, body: { k: 'asg', target: { k: 'sig', sig, t, name: d.name }, value: lateInit, nb: false, loc: d.loc },
          triggers: [], lang: E.lang, loc: d.loc, file: E.file });
        proc.declInit = true;   // (runs before the procedures: the simulator starts it first)
      }
      if (d.net === 'reg') sig.net = 'reg';   // (Verilog reg: a variable in VCD files)
      if (d.wired) sig.wired = d.wired;
      for (const [k, v] of Object.entries(d.attrs || {})) setSigAttr(sig, k, v);   // (Verilog's (* ram_style = … *), #7065)
      if (E.lang === 'verilog' && d.net === 'wire' && !d.init && t.kind === 'logic' && !d.wired) sig.netZ = true;   // (x once it has drivers)
      E.sc.def(d.name, { kind: 'sig', sig, t, ...(E.lang === 'verilog' && d.net === 'reg' ? { variable: true } : {}) });
      return;
    }
    case 'function': case 'task': {
      // (outerFb: the frame of the process or subprogram it is declared in, whose variables it uses)
      const ent = { kind: 'func', decl: d, E: { ...E, fb: null, outerFb: E.fb, inProcess: false }, cache: new Map() };
      // VHDL overloading: subprograms of one name in one region (chosen per call: pickOverload)
      const prev = E.lang === 'vhdl' ? E.sc.local(d.name) : null;
      if (prev && prev.kind === 'func') ent.alts = [...(prev.alts || [prev]), ent];
      E.sc.def(d.name, ent);
      return;
    }
    // a VHDL file object: a name (procedures take it as a file parameter; textio writes are ignored)
    // (its value: the external file's name, with its open mode, for textio's readline / writeline)
    case 'file': E.sc.def(d.name, { kind: 'const', val: { str: d.ext ?? d.name, mode: d.mode || 'read_mode' }, t: STR, file: true }); return;
    case 'subalias': defSubAlias(E, d.name, d.target, d.result); return;
    case 'alias': {   // VHDL object alias: reads and writes go to the aliased object (or slice)
      // `alias f is g;` without a signature: an alias of subprogram g when g is one
      if (d.target.op === 'ref' && !d.type) {
        const te = E.sc.lookup(d.target.name);
        if (te ? te.kind === 'func' || te.kind === 'subalias' : BUILTIN_SUBPROGRAMS.has(d.target.name)) { defSubAlias(E, d.name, d.target.name); return; }
      }
      const own = n => aliasBounds(E, d, n);
      const rv = own(bindExpr(E, d.target, null, d.loc));
      const lv = isLvalueExpr(d.target) && rv.k !== 'c' ? own(bindLvalue(E, d.target, d.loc)) : null;
      if (rv.k === 'c') { E.sc.def(d.name, { kind: 'const', val: rv.val, t: rv.t }); return; }
      E.sc.def(d.name, { kind: 'alias', rv, lv, t: rv.t });
      return;
    }
    case 'attrspec': {   // (a signal's rom_style / ram_style, for synthesis, #7065, a pad's settings, #10901; the other attributes not analysed)
      if (!(d.cls === 'signal' && MEM_STYLES.includes(d.name)) && !PAD_ATTRS.includes(d.name)) return;
      let v = null;
      try { v = attrText(constOf(E, bindExpr(E, d.value, null, d.loc), d.loc)); } catch { return; }
      for (const x of d.targets) { const s = E.sc.local(x); if (s?.kind === 'sig') setSigAttr(s.sig, d.name, v); }
      return setPadAttr(E, d, v);
    }
    default:
      return;
  }
}

// A packed array of elements of type elem (SystemVerilog logic [0:3][7:0], my_t [3:0]): a vector
// [n * w - 1 : 0] whose packed.left / right / desc are the declared range of its elements
function packedOf(E, range, elem, signed = false) {
  const { left, right, desc } = evalRange(E, range);
  const n = Math.abs(left - right) + 1, w = n * elem.w;
  return { kind: 'logic', w, s: !!signed, left: w - 1, right: 0, desc: true, packed: { left, right, desc, n, elem }, ...(elem.two ? { two: true } : {}) };
}

// The bits of a value of type t, and its elements (an array of arrays': those of each level, #3555; a record's fields)
const bitsOf = t => (t.fields ? t.fields.reduce((a, f) => a + bitsOf(f.t), 0) : t.kind === 'array' ? (t.len || 0) * bitsOf(t.elem)
  : t.kind === 'str' ? 8 * (t.slen || 0) : t.w || 0);
const elementsOf = t => (t.kind !== 'array' ? 0 : t.fields ? t.fields.reduce((a, f) => a + 1 + elementsOf(f.t), 0) : (t.len || 0) * (1 + elementsOf(t.elem)));

/** The type that ts describes; a type larger than MAX_BITS or MAX_ELEMENTS is an error, before any value of it is made. */
export function elabType(E, ts, allowUnconstrained = false) {
  const t = typeOf(E, ts);
  if (t.kind === 'array') { const n = elementsOf(t); if (n > MAX_ELEMENTS) throw new ElabError(`array too large (${n} elements)`); }
  const w = bitsOf(t);
  if (w > MAX_BITS) throw new ElabError(widthMessage('the type', w));
  if (!allowUnconstrained && E.lang === 'vhdl' && (t.partial || (t.kind === 'array' && t.unconstrained))) throw noBounds(t);
  return t;
}

function typeOf(E, ts) {
  if (ts.con && ts.kind !== 'named') return constrain(E, elabType(E, { ...ts, con: null, range: null, unconstrained: ts.kind === 'logic' && !!(ts.range || ts.unconstrained) }, true), ts.con);
  // SystemVerilog packed dimensions after the first one (logic [0:3][7:0]): the outer dimensions
  // are arrays of the inner ones
  if (ts.kind === 'logic' && ts.inner?.length) {
    const elem = elabType(E, { ...ts, range: ts.inner[0], inner: ts.inner.slice(1), signed: false });
    return packedOf(E, ts.range, elem, ts.signed);
  }
  if ((ts.kind === 'named' || ts.kind === 'struct' || ts.kind === 'svenum') && ts.dims?.length) {
    const elem = elabType(E, { ...ts, dims: ts.dims.slice(1) });
    return packedOf(E, ts.dims[0], elem);
  }
  switch (ts.kind) {
    case 'struct': {
      // packed structure: the first member is the most significant
      const fields = ts.fields.map(f => ({ name: f.name, t: elabType(E, f.type) }));
      // (an unpacked one with a string, a real, a handle, a queue… among its members: a record, its values its members'
      // as they are, VHDL's form, #9060)
      if (!ts.union && fields.some(f => !['logic', 'int', 'integer'].includes(f.t.kind) || f.t.event)) {
        const n = fields.length;
        return { kind: 'array', fields, left: 0, right: n - 1, desc: false, lo: 0, len: n, elem: fields[0].t, w: fields.reduce((a, f) => a + (f.t.w || 0), 0) };
      }
      // (a packed union: every member from bit 0, the union as wide as its widest member)
      if (ts.union) {
        const w = Math.max(0, ...fields.map(f => f.t.w));
        return { kind: 'logic', w, s: !!ts.signed, left: w - 1, right: 0, desc: true, members: fields.map(f => ({ name: f.name, t: f.t, lo: 0 })), ...V.twoOf(fields) };
      }
      let lo = fields.reduce((a, f) => a + f.t.w, 0);
      const w = lo;
      const members = fields.map(f => { lo -= f.t.w; return { name: f.name, t: f.t, lo }; });
      return { kind: 'logic', w, s: !!ts.signed, left: w - 1, right: 0, desc: true, members, ...V.twoOf(fields), ...(ts.packed ? {} : { loose: true }) };
    }
    case 'svenum': {
      // the names are constants of the base type (int by default): each one more than the one
      // before it, unless it is given a value (IEEE 1800-2017 6.19)
      // (int: 2-state, its variables 0 before any write, #9063)
      const base = ts.base ? elabType(E, ts.base) : { ...INT, two: true }, items = [];
      let next = V.fromInt(0, base.w, !!base.s);
      for (const it of ts.items) {
        if (it.value) {
          const n = bindExpr(E, it.value, base, it.loc);
          ctxSize(n, base.w);
          next = fitAny(constOf(E, n, it.loc), base);
        }
        E.sc.def(it.name, { kind: 'const', val: next, t: base });
        items.push({ name: it.name, val: next });
        next = V.withSign(V.add(next, V.fromInt(1, base.w, false), base.w, !!base.s), !!base.s);
      }
      return { ...base, enum: items };   // (its names, for its methods: first(), next(), name()…, elab-call.js, #8665)
    }
    case 'logic': {
      // mark: std_logic_vector / bit_vector (not the numeric_std unsigned / signed types)
      // (two: SystemVerilog's 2-state types, #8805; atom: byte, shortint, longint's keyword, $typename's, #8665)
      const mk = ts.mark ? { mark: ts.mark } : null, two = ts.two ? { two: true, ...(ts.atom ? { atom: ts.atom } : {}) } : null;
      // a Verilog parameter declared `signed` without a range: the range of its value (signedOnly)
      if (!ts.range && ts.signedOnly) return { ...BIT, s: true, signedOnly: true };
      if (!ts.range) {
        if (ts.unconstrained) return { ...vecT(1, ts.signed), unconstrained: true, ...mk };
        return { ...BIT, s: !!ts.signed, ...(ts.event ? { event: true } : {}), ...(ts.bit ? { bit: true } : {}), ...(ts.sub ? { sub: ts.sub } : {}), ...two };   // (a named event's, its .triggered, #8814; VHDL's bit, #10775, #11438)
      }
      const r = evalRange(E, ts.range), { left, right, desc } = r;
      const w = rangeLen(r);
      return { kind: 'logic', w, s: !!ts.signed, left, right, desc, ...mk, ...two };
    }
    case 'integer': {
      const t = { ...INT, ...(ts.two ? { two: true } : {}) };   // (int, SystemVerilog's 2-state integer, #8805)
      if (ts.range) {
        const r = evalRange(E, ts.range);
        t.rlo = Math.min(r.left, r.right); t.rhi = Math.max(r.left, r.right);
        // its bounds and direction as written (#61): `range 10 downto 0` ('left is the high bound),
        // and a null range (`range 5 to 3`: no value, 'low = 'left) kept null
        t.rleft = r.left; t.rright = r.right;
        if (r.desc) t.rdown = true;
        if (r.isNull) t.rnull = true;
      }
      return t;
    }
    case 'boolean': return ts.range ? ranged(E, BOOL, ts.range) : BOOL;
    case 'time': return TIME;
    case 'real': return ts.range ? ranged(E, REAL, ts.range) : REAL;
    // string(1 to n): its length, for its default value (n times character'left: a variable that is then written character by character, neorv32's to_hexstring_f)
    case 'string': {
      if (!ts.range) return STR;
      const r = evalRange(E, ts.range);
      return { ...STR, slen: rangeLen(r) };
    }
    case 'character': return ts.range ? ranged(E, CHAR, ts.range) : CHAR;
    case 'vif': return svClasses(ElabError, ts.loc).vifType(E, ts);   // (a virtual interface, #8836)
    case 'array': {
      const elem = elabType(E, ts.elem, true);
      if (ts.range?.dyn) return svClasses(ElabError, ts.loc).queueType(E, ts.range, elem, ts.loc || E.inst?.loc);   // (a dynamic array, a queue: #8782)
      if (!ts.range) return { kind: 'array', unconstrained: true, elem, w: 0, ...indexStart(E, ts.index), ...partly(elem) };
      const r = evalRange(E, ts.range, ts.index ? indexStart(E, ts.index).ix : null);
      return arrayOf(elem, r, rangeLen(r));
    }
    case 'named': {
      // (p::t written as one name, in a class's method: its package's, when no scope names it so, #8665)
      const q = !ts.pkg && ts.name.includes('::') && !E.sc.lookup(ts.name) ? ts.name.split('::') : null;
      const e = ts.builtin ? { kind: 'type', t: { kind: 'classtpl', builtin: ts.builtin } } : ts.pkg || q?.length === 2 ? packageScope(E.ctx, ts.pkg ?? q[0], E.file, ts.loc || E.inst?.loc, E)?.lookup(q?.[1] ?? ts.name) : E.sc.lookup(ts.name);
      if (!e || e.kind !== 'type') {
        const std = stdTypeName(ts.name);
        if (std) return elabType(E, { ...std, range: ts.range || null });
        throw new ElabError(`unknown type '${ts.name}'`);
      }
      if (e.t?.kind === 'classtpl' || ts.params) return svClasses(ElabError, ts.loc).specialize(E, e.t, ts.params || [], ts.name, ts.loc);   // (#8804)
      const con = ts.con ?? (ts.range && (e.unconstrained || (e.t.kind === 'array' && e.t.unconstrained)) ? [ts.range] : null);
      const base = e.unconstrained ? { ...elabType(E, e.unconstrained, true), name: e.name } : e.t;
      if (con || e.unconstrained) return con ? constrain(E, base, con, ts.loc) : base;
      if (ts.range && e.t.kind === 'logic') return elabType(E, { kind: 'logic', range: ts.range, signed: e.t.s, mark: e.t.mark });
      // (a Verilog typedef: the type itself; a virtual interface's name is its interface's, kept: C #(T) with T a virtual
      // interface the same specialization as C #(virtual bus_if), #9092)
      if (E.lang === 'verilog' && e.t?.name && e.t.kind !== 'vif') { const { name, ...t } = e.t; return t; }
      return ts.range ? ranged(E, e.t, ts.range) : e.t;
    }
    case 'enum': throw new ElabError('anonymous enum types are not supported');
    case 'record': {
      // a record is an array of its fields (values: JS arrays), with one type per field
      return recordOf(ts.fields.map(f => ({ name: f.name, t: elabType(E, f.type, true) })));
    }
  }
  throw new ElabError(`unsupported type '${ts.kind}'`);
}

// The left bound and the direction of an unconstrained array's index subtype (`natural range <>`: 0, ascending;
// `positive range <>`: 1): those of a positional aggregate of the type (IEEE 1076-2008 9.3.3.3, #2548)
function indexStart(E, name) {
  const std = name && !E.sc.lookup(name) && stdTypeName(name);
  const it = !name ? null : std ? elabType(E, std) : elabType(E, { kind: 'named', name });
  return it?.kind === 'int' ? { ileft: scalarBounds(it)[0], idesc: !!it.rdown } : { ileft: 0, idesc: false, ...((indexOf(it) ?? enumOf(it)) && { ix: indexOf(it) ?? it }) };
}

export function stdTypeName(n) {
  switch (n.toLowerCase()) {
    case 'std_logic': case 'std_ulogic': case 'bit': return { kind: 'logic', range: null, signed: false, ...(/^bit$/i.test(n) && { bit: true }) };
    case 'std_logic_vector': case 'std_ulogic_vector': return { kind: 'logic', range: null, signed: false, unconstrained: true, mark: 'std_logic_vector' };
    // std.textio's TEXT (a file of lines) and LINE: names only (reading / writing files is not
    // modelled: textio calls are ignored with a warning)
    case 'text': case 'line': return { kind: 'string' };
    case 'bit_vector': return { kind: 'logic', range: null, signed: false, unconstrained: true, mark: 'bit_vector' };
    case 'unsigned': return { kind: 'logic', range: null, signed: false, unconstrained: true };
    case 'signed': return { kind: 'logic', range: null, signed: true, unconstrained: true };
    case 'integer': return { kind: 'integer', range: null };
    case 'natural': case 'positive': {
      const lit = v => ({ op: 'int', value: String(v) });
      return { kind: 'integer', range: { left: lit(n.toLowerCase() === 'natural' ? 0 : 1), right: lit(2147483647), dir: 'to' } };
    }
    case 'boolean': return { kind: 'boolean' };
    case 'time': return { kind: 'time' };
    case 'real': return { kind: 'real' };
    case 'string': return { kind: 'string' };
    case 'character': return { kind: 'character' };
  }
  return null;
}

// (ix: the enumeration its bounds are of, where a design has literals of more than one, #11944; at: the one its place asks for)
export function evalRange(E, r, at = null) {
  const er = evalRange0(E, r, at);
  // VHDL null range (`-1 downto 0`, `0 to -1`, IEEE 1076-2008 5.2.1): no element (a Verilog range
  // takes its direction from its bounds, so it is never null)
  if (er.desc ? er.left < er.right : er.left > er.right) er.isNull = true;
  return er;
}

function evalRange0(E, r, at) {
  if (r.of && r.of.op === 'ref' && (E.sc.lookup(r.of.name)?.kind === 'type' || (!E.sc.lookup(r.of.name) && stdTypeName(r.of.name)))) {
    // the range of a (sub)type: integer subtypes, enumerations, constrained vectors
    const te = E.sc.lookup(r.of.name);
    const t = te ? te.t : elabType(E, stdTypeName(r.of.name));
    if (!t) throw new ElabError(`'${r.of.name}' has no range`, r.of.loc);
    const own = E.lang === 'vhdl' ? indexOf(t) : null;   // (bit's 0 to 1, std_ulogic's 0 to 8, #12070)
    if (own?.of) { const s = t.sub ? evalRange(E, t.sub, own) : { left: 0, right: t.bit ? 1 : 8, desc: false }; return { left: r.reverse ? s.right : s.left, right: r.reverse ? s.left : s.right, desc: s.desc !== !!r.reverse, ix: own }; }
    const scalar = ['int', 'enum', 'bool'].includes(t.kind), lr = scalar ? scalarBounds(t) : [t.left, t.right], desc = scalar ? !!t.rdown : t.desc, ix = enumOf(t) ?? t.ix;
    return r.reverse ? { left: lr[1], right: lr[0], desc: !desc, ix } : { left: lr[0], right: lr[1], desc, ix };
  }
  if (r.of) {
    const n = bindExpr(E, r.of, null);
    if (n.own) throw new ElabError('range is not constant', r.of.loc);   // (a parameter's of a run-time length, #10694)
    const t = n.t;
    // a string of a known length (a constant's, string(1 to n)): 1 to its length (#2548)
    const slen = t.kind !== 'str' ? null : t.slen ?? (n.k === 'c' && typeof n.val?.str === 'string' ? n.val.str.length : null);
    if (slen !== null) return r.reverse ? { left: slen, right: 1, desc: true } : { left: 1, right: slen, desc: false };
    if (t.kind === 'str') throw new ElabError("'range of a string is not supported (use std_logic_vector)", r.of.loc);
    return r.reverse ? { left: t.right, right: t.left, desc: !t.desc, ix: t.ix } : { left: t.left, right: t.right, desc: t.desc, ix: t.ix };
  }
  const ix = boundType(E, r.left, r.right, markType(E, r) ?? at, r.left.loc), bound = e => V.toNum(constOf(E, bindExpr(E, e, ix), e.loc));
  const left = bound(r.left), right = bound(r.right);
  const desc = r.dir ? r.dir === 'downto' : left >= right;
  return { left, right, desc, ix };
}

// The number of elements of an evaluated range (0 for a VHDL null range)
const rangeLen = r => (r.isNull ? 0 : Math.abs(r.left - r.right) + 1);

// a subtype of an enumeration or of boolean, t, with its range r kept (#10472); another type as it is
function ranged(E, t, r) {
  if (t.kind !== 'enum' && t.kind !== 'bool' && t.kind !== 'real') return t;
  const at = x => (t.kind === 'real' ? V.toReal : V.toNum)(constOf(E, bindExpr(E, x, t), x.loc)), b = r.of ? evalRange(E, r) : null;
  return { ...t, rleft: b ? b.left : at(r.left), rright: b ? b.right : at(r.right), rdown: b ? b.desc : r.dir === 'downto' };
}

// [left, right] of an integer, real, enumeration or boolean (sub)type, as declared (integer: -2**31 to 2**31 - 1)
export const scalarBounds = t => (t.rleft !== undefined ? [t.rleft, t.rright]
  : t.kind === 'real' ? [-Number.MAX_VALUE, Number.MAX_VALUE] : t.kind === 'enum' ? [0, t.names.length - 1] : t.kind === 'bool' ? [0, 1]
  : t.rlo !== undefined ? (t.rdown ? [t.rhi, t.rlo] : [t.rlo, t.rhi]) : [-2147483648, 2147483647]);

export function defaultValue(t, lang, net) {
  switch (t.kind) {
    case 'logic': return t.bit || t.mark === 'bit_vector' ? V.unwritten(t.w, t.s) : V.mk(t.w, 0n, t.loose ? V.startX(t) : t.two ? 0n : V.mask(t.w), t.s);   // (a 2-state type's: 0, IEEE 1800-2017 6.8, #8805; a VHDL bit's: '0', its first value, #10775)
    case 'int': {
      if (lang === 'verilog') return t.two ? V.fromInt(0, 32, true) : V.allX(32, true);
      return V.fromInt(scalarBounds(t)[0], 32, true);   // T'left
    }
    case 'bool': case 'enum': return V.mk(t.w ?? 1, lang === 'vhdl' ? BigInt(scalarBounds(t)[0]) : 0n);   // (its subtype's, #10472)
    case 'time': return V.fromInt(0, 64, true);
    case 'real': return lang === 'vhdl' ? V.real(scalarBounds(t)[0]) : V.fromInt(0, 64, true);   // (T'left, #11973)
    case 'str': return { str: t.slen ? '\u0000'.repeat(t.slen) : '' };
    case 'queue': return [];
    case 'assoc': return new Map();
    case 'class': case 'null': case 'vif': return V.NULL_H;
    case 'array':
      if (t.fields) return t.fields.map(f => defaultValue(f.t, lang, net));
      return t.unconstrained ? [] : Array.from({ length: t.len }, () => defaultValue(t.elem, lang, net));
  }
  return V.allX(t.w || 1);
}

// The dimensions of a type, { left, right } each: the unpacked ones (arrays), then the packed ones
export function dimsOf(t) {
  if (t.kind === 'array' && !t.fields) return [{ left: t.left, right: t.right }, ...dimsOf(t.elem)];
  if (t.packed) return [{ left: t.packed.left, right: t.packed.right }, ...dimsOf(t.packed.elem)];
  if (t.kind === 'logic' || t.kind === 'int' || t.kind === 'enum') return [{ left: t.left, right: t.right }];
  return [];
}

// A Verilog string used as a value: a vector of 8 bits per character (IEEE 1364-2005 3.6)
export function strVec(E, n) {
  if (E.lang !== 'verilog' || n.t.kind !== 'str') return n;
  const str = n.k === 'str' ? n.value : n.k === 'c' && n.val?.str !== undefined ? n.val.str : null;
  if (str === null) return n;
  const val = strToVal(str);
  return { k: 'c', val, t: vecT(val.w) };
}

// the value of a parameter declared `signed` without a range: its own width, signed; a real value
// converted to an integer
export function signedOnly(n) {
  if (n.t.kind === 'real') return fold({ k: 'conv', a: n, ext: true, rtoi: true, round: true, t: INT });
  if (n.t.kind === 'str') return n;
  return fold({ k: 'conv', a: n, ext: !!n.t.s, t: n.t.kind === 'int' ? INT : vecT(n.t.w, true) });
}

export function fitVal(v, t) {
  if (v.str !== undefined || Array.isArray(v) || v instanceof Map) return v;   // (an associative array's, '{…}: #8665)
  return V.withSign(V.resize(v, t.w), t.s);
}
export function fitAny(v, t) {
  if (t.kind === 'str') return v.str !== undefined ? v : { str: String(V.toDec(v)) };
  if (t.kind === 'array') {
    if (!Array.isArray(v)) throw new ElabError('array value expected');
    return v.map((e, k) => fitAny(e, t.fields ? t.fields[k].t : t.elem));
  }
  if (v.str !== undefined) return fitVal(strToVal(v.str), t);
  return t.two ? V.twoState(fitVal(v, t)) : fitVal(v, t);
}

// ---------------------------------------------------------------- constant evaluation
function constCtx() { return { frame: [], sim: null, depth: 0, budget: newBudget() }; }
// A constant's evaluation past its budget of iterations (#3525): the error at the loop, once (callNesting: passed up
// through the functions being bound, as a call nested too deep, #3508), not the constant's evaluation tried again
function budgetError(e, loc) {
  const x = new ElabError(e.message, e.loc ?? loc);   // (at the loop; a call's: at the expression)
  x.callNesting = true;
  return x;
}

export function constOf(E, n, loc) {
  // (Verilog: a folded expression nothing sized yet, by its own operands: 64'd8 + -1, 8'h13 & ~4'd0)
  if (n.src && E.lang === 'verilog' && n.val.w <= n.t.w) ctxSize(n, n.t.w);
  if (n.k === 'c') return n.val;
  if (!isConstNode(n)) throw new ElabError('expression is not constant', loc);
  try { return evalE(n, constCtx()); }
  catch (e) { throw e.budget ? budgetError(e, loc) : new ElabError(constMessage(e, n), loc); }
}

// (a node's own answer: true or false, or the nodes it depends on)
function constParts(n) {
  switch (n.k) {
    case 'c': case 'str': return true;
    case 'sig': case 'loc': case 'edge': case 'event': case 'sys': case 'now': case 'sigattr': case 'textio_eof': case 'svc': return false;
    case 'chr': return [n.base, n.index];
    case 'strlen': return [n.a];
    case 'call': return n.fn.impure ? false : n.args;
    default: {
      const parts = [];
      for (const key of ['a', 'b', 'c', 'base', 'index', 'left', 'right', 'start', 'count']) if (n[key] && typeof n[key] === 'object' && n[key].k) parts.push(n[key]);
      for (const key of ['parts', 'elems', 'args']) if (n[key]) for (const x of n[key]) parts.push(x);   // (an aggregate of a memory's words: too many for one call, #10356)
      return parts;
    }
  }
}

// Whether a bound expression is constant: every node in it. With a stack of its own and each node's answer kept, as
// fold asks it of every operator of a chain of thousands (a + b + c …, #3375).
const constness = new WeakMap();
export function isConstNode(n) {
  const stack = [n];
  while (stack.length) {
    const x = stack[stack.length - 1];
    if (constness.has(x)) { stack.pop(); continue; }
    const parts = constParts(x);
    if (parts === true || parts === false) { constness.set(x, parts); stack.pop(); continue; }
    if (parts.some(p => constness.get(p) === false)) { constness.set(x, false); stack.pop(); continue; }
    const open = parts.filter(p => !constness.has(p));
    if (open.length) { for (let i = open.length - 1; i >= 0; i--) stack.push(open[i]); continue; }
    constness.set(x, true);
    stack.pop();
  }
  return constness.get(n);
}

export function fold(n) {
  if (n.k !== 'c' && isConstNode(n) && n.k !== 'str') {
    try {
      const v = evalE(n, { ...constCtx(), fold: true });
      // src: the expression, re-evaluated if Verilog context sizing widens it (ctxSize)
      return { k: 'c', val: v, t: n.t, src: n };
    } catch (e) { if (e.budget) throw budgetError(e); return n; }
  }
  return n;
}

// Verilog context-determined sizing: propagate an evaluation width into the expression
// (self-determined operands are sized with their own width), and the signedness of the expression:
// the operands of a context-determined operator take the sign of the whole expression before they
// are extended (IEEE 1364-2005 5.5.4: in `u + (s1 + s2)` with an unsigned u, s1 and s2 are
// zero-extended). n.es is that evaluation sign (n.t.s stays the operator's own type).
// (With a stack of its own, in the same order as a recursive walk: a chain of thousands of operators nests as deep,
// #3375. A task is [node, width, sign], or [folded constant] to evaluate again once its expression is sized.)
export function ctxSize(n, w, s = n?.t?.s) {
  const tasks = [[n, w, s]];
  while (tasks.length) {
    const task = tasks.pop();
    if (task.length === 1) {
      try { task[0].val = evalE(task[0].src, constCtx()); } catch { /* keep the self-determined value */ }
      continue;
    }
    ctxSize1(...task, tasks);
  }
}

/** n, a bound expression in a self-determined place (an index, a part-select's bounds, a condition), sized by its own
 *  operands in Verilog: x[64'd8 + -1]'s -1 is 64 bits. */
export function vsize(E, n) {
  if (E.lang === 'verilog') ctxSize(n, n.t.w);
  return n;
}

// one node sized: what it sizes in it pushed onto tasks, the last one to size first
function ctxSize1(n, w, s, tasks) {
  if (!n || !n.t) return;
  const sub = [];
  const self = x => { if (x && x.t) sub.push([x, x.t.w, x.t.s]); };
  const size = (x, w, s) => sub.push([x, w, s]);
  s = !!s;
  switch (n.k) {
    case 'bin': {
      const o = n.o;
      if (['==', '!=', '===', '!==', '<', '<=', '>', '>='].includes(o)) {
        // the operands are sized (and signed) with each other, not with the context
        const m = Math.max(n.a.t.w, n.b.t.w), os = !!(n.a.t.s && n.b.t.s);
        n.cw = m; size(n.a, m, os); size(n.b, m, os);
        break;
      }
      if (o === '&&' || o === '||') { self(n.a); self(n.b); break; }
      n.ew = Math.max(n.t.w, w);
      n.es = s;
      size(n.a, n.ew, s);
      if (!['<<', '>>', '<<<', '>>>', '**', 'rol', 'ror'].includes(o)) size(n.b, n.ew, s);
      else self(n.b);
      break;
    }
    case 'un':
      if (n.o === '~' || n.o === '-') { n.ew = Math.max(n.t.w, w); n.es = s; size(n.a, n.ew, s); }
      else self(n.a);
      break;
    case 'cond':
      n.ew = Math.max(n.t.w, w); n.es = s; self(n.c); size(n.a, n.ew, s); size(n.b, n.ew, s);
      break;
    case 'cat': for (const p of n.parts) self(p); break;
    case 'repl': self(n.a); break;
    case 'conv': if (n.cast) size(n.a, Math.max(n.a.t.w, n.t.w), n.a.t.s); else self(n.a); break;   // (a cast's: as one assigned, #11165)
    case 'bit': case 'elem': self(n.index); break;
    case 'c':
      if (n.src) {
        // folded constant: size the original expression and evaluate it again
        size(n.src, w, s);
        sub.push([n]);
      } else if (n.neg !== undefined && w > n.val.w) {
        // a negated decimal literal: extended, then negated (IEEE 1364-2005 5.5.2), so -1 is all ones at any width
        n.val = V.mk(w, BigInt.asUintN(w, n.neg), 0n, true);
      } else if (n.fillBit && w > n.val.w) {
        n.val = V.fromBits(n.fillBit.repeat(w));
      } else if (n.xext && w > n.val.w) {
        // unsized 'bx / 'bz: the x / z fills the context width
        const ext = V.mask(w) ^ V.mask(n.val.w);
        n.val = V.mk(w, n.val.v | (n.xext === 'z' ? ext : 0n), n.val.x | ext, n.val.s);
      }
      break;
  }
  for (let i = sub.length - 1; i >= 0; i--) tasks.push(sub[i]);
}

// ---------------------------------------------------------------- lvalues
export function isLvalueExpr(e) {
  switch (e.op) {
    case 'ref': return true;
    case 'index': case 'slice': case 'pslice': case 'field': return isLvalueExpr(e.base);
    case 'apply': return e.args.length >= 1;
    case 'concat': return e.parts.every(isLvalueExpr);
  }
  return false;
}

export function bindLvalue(E, e, loc) {
  if (e.spec) return bindLvalue(...svClasses(ElabError, loc).specScope(E, e, loc), loc);   // (C #(T)::inst.q, #8665)
  switch (e.op) {
    case 'ref': {
      let entry = E.lang === 'verilog' ? lookupScoped(E, e.name, loc) : E.sc.lookup(e.name);   // (p::x, T::x, #8665)
      if (!entry && E.lang === 'verilog' && (e.path || e.name.includes('.'))) {
        const r = hierResolve(E, e.name, e.path, loc);
        if (r?.node) return writeTarget(r.node);
        entry = r?.entry || null;
      }
      if (!entry) {
        if (E.implicitNets) return bindExpr(E, e, null, loc);
        throw notDeclared(e.name, loc);
      }
      if (entry.kind === 'sig') return { k: 'sig', sig: entry.sig, t: entry.t || entry.sig.t, name: e.name };
      if (entry.kind === 'loc' && !entry.fixed) return locNode(E, entry, e.name);
      if (entry.kind === 'alias' && entry.lv) return entry.lv;
      if (entry.kind === 'prop' || entry.kind === 'sprop') return svClasses(ElabError, loc).propRef(E, entry, e.name, loc);   // (a class's property in a method, #8804)
      throw new ElabError(`cannot assign to '${e.name}'`, loc);
    }
    case 'index': {
      const base = bindLvalue(E, e.base, loc);
      if (base.t.kind === 'assoc') return writeTarget(svClasses(ElabError, loc).queueElem(E, base, e.index, loc));   // (m[k][3:0] = v, #10467)
      const index = vsize(E, bindExpr(base.t.kind === 'queue' ? { ...E, dollar: base } : E, e.index, base.t.ix, loc));   // ($: a queue's last, #8782)
      const chk = E.lang === 'vhdl' ? { chk: true } : {};
      if (base.t.packed) return packedElem(base, index);
      if (base.t.kind === 'array' || base.t.kind === 'queue') return { k: 'elem', base, index, t: base.t.elem, ...chk };
      if (base.t.kind === 'str') return E.lang === 'verilog' ? stringChar(E, e, base, index, loc) : { k: 'chr', base, index, t: CHAR };   // (#11140)
      return ofPrefix(base, b => ({ k: 'bit', base: b, index, t: BIT, ...chk }), index) ?? { k: 'bit', base, index, t: BIT, ...chk };
    }
    case 'slice': {
      const base = bindLvalue(E, e.base, loc);
      const n = sliceNode(E, base, e.left, e.right, loc, e.dir);
      return n;
    }
    case 'pslice': {
      const base = bindLvalue(E, e.base, loc);
      const w = V.toNum(constOf(E, bindExpr(E, e.width), loc));
      return partNode(E, base, vsize(E, bindExpr(E, e.start, null, loc)), e.dir, w, loc);
    }
    case 'field': { const b = bindLvalue(E, e.base, loc); return fieldNode(E, b.t.kind === 'class' || b.t.kind === 'vif' ? bindExpr(E, e.base, null, loc) : b, e.name, loc); }   // (a class's property: through its handle read, #8804)
    case 'apply': {
      let base = bindLvalue(E, { op: 'ref', name: e.name }, loc);
      const args = positional(e.args);
      // m(i, j) of a multi-dimensional array (an array of arrays): one index per dimension
      for (const a of args.slice(0, -1)) {
        if (base.t.kind !== 'array') throw new ElabError(`'${e.name}' indexed with ${args.length} indices`, loc);
        base = { k: 'elem', base, index: bindExpr(E, a, base.t.ix ?? wholeType(E, a), loc), t: base.t.elem };
      }
      const a = args[args.length - 1];
      if (a.op === 'slice' && a.base == null) return sliceNode(E, base, a.left, a.right, loc, a.dir);
      const index = bindExpr(E, a, base.t.ix ?? wholeType(E, a), loc);
      const chk = E.lang === 'vhdl' ? { chk: true } : {};
      if (base.t.kind === 'array') return { k: 'elem', base, index, t: base.t.elem, ...chk };
      if (base.t.kind === 'str') return { k: 'chr', base, index, t: CHAR };
      return { k: 'bit', base, index, t: BIT, ...chk };
    }
    case 'concat': {
      const parts = e.parts.map(p => bindLvalue(E, p, loc));
      return { k: 'cat', parts, t: vecT(parts.reduce((a, p) => a + p.t.w, 0)) };
    }
  }
  throw new ElabError('invalid assignment target', loc);
}

// VHDL: an assignment to an object of an integer or a real subtype checks the value against its range
export function rangeCheck(asg) {
  const { t } = asg.target; if (t && t.kind === 'int' && t.rlo !== undefined && (t.rlo > -2147483648 || t.rhi < 2147483647)) asg.rng = [t.rlo, t.rhi];
  if (t?.kind === 'real' && t.rleft !== undefined) asg.rng = t.rdown ? [t.rright, t.rleft] : [t.rleft, t.rright];
}

export function lroot(L) {
  while (L.base) L = L.base;
  return L;
}

export function checkAssignable(E, target, value, loc) {
  if (target.konst || target.t.kind === 'class' || value.t.kind === 'class' || value.t.kind === 'null' || target.t.kind === 'vif' || value.t.kind === 'vif') svClasses(ElabError, loc).checkHandle(target.t, value.t, loc, target, E);   // (#8804)
  if (E.lang !== 'vhdl') return;
  const tw = target.t.w, vw = value.t.w;
  if (target.t.kind === 'logic' && value.t.kind === 'logic' && tw !== vw && !value.t.scalar && !target.t.scalar && value.k !== 'c' && !target.t.moving && !value.t.moving)   // (moving: no length known here, #10628)
    diag(E, `width mismatch: target is ${tw} bits, value is ${vw} bits`, loc, 'warning');
  elementsFit(target.t, value.t, 'the target', loc);   // (#11966)
}

// ---------------------------------------------------------------- read/write analysis
export { walk };   // (core/bound-walk.js: with a stack of its own, #2577)
export { collectRW, readsOf, triggersOfReads, writesOfL } from './bound-walk.js';   // (moved there, #8665)

export function containsKind(n, kinds) {
  let found = false;
  walk(n, x => { if (kinds.includes(x.k)) found = true; return !found; });
  return found;
}

// ---------------------------------------------------------------- misc
export function exprText(e) {
  if (!e) return '';
  switch (e.op) {
    case 'lit': return e.scalar ? `'${e.bits}'` : (e.bits.length <= 8 ? `"${e.bits}"` : `0x${BigInt('0b' + e.bits.replace(/[xz]/g, '0')).toString(16)}`);
    case 'int': return e.value;
    case 'real': return String(e.value);
    case 'phys': return `${e.value} ${e.unit}`;
    case 'str': return JSON.stringify(e.value);
    case 'ref': return e.name;
    case 'index': return `${exprText(e.base)}[${exprText(e.index)}]`;
    case 'slice': return `${exprText(e.base)}[${exprText(e.left)}:${exprText(e.right)}]`;
    case 'pslice': return `${exprText(e.base)}[${exprText(e.start)}${e.dir}:${exprText(e.width)}]`;
    case 'apply': return `${e.name}(${e.args.map(a => exprText(a.named !== undefined ? a.value : a)).join(', ')})`;
    case 'call': return `${e.name}(${e.args.map(exprText).join(', ')})`;
    case 'concat': return `{${e.parts.map(exprText).join(', ')}}`;
    case 'repl': return `{${exprText(e.count)}{${exprText(e.value)}}}`;
    case 'unary': return `${e.o}${exprText(e.a)}`;
    case 'binary': return `${exprText(e.a)} ${e.o} ${exprText(e.b)}`;
    case 'cond': return `${exprText(e.cond)} ? ${exprText(e.then)} : ${exprText(e.else)}`;
    case 'attr': return `${exprText(e.prefix)}'${e.attr}`;
    case 'aggregate': return `(${e.items.map(i => (i.choices ? i.choices.map(c => (c === 'others' ? 'others' : c.range ? '..' : exprText(c))).join('|') + ' => ' : '') + exprText(i.value)).join(', ')})`;
    case 'qualified': return `${e.type}'(${exprText(e.expr)})`;
    case 'fill': return `'${e.bit}`;
  }
  return '?';
}
literalsUse({ ElabError, Scope, elabType, packageScope, usesScope, BOOL, INT, bindExpr: (...a) => bindExpr(...a), pickOverload: (...a) => pickOverload(...a) });
