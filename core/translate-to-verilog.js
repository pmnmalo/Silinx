// Silinx - a VHDL design unit (an entity and its architecture, as core/vhdl/parser.js reads it) written in Verilog
// (#2693), for the Design pane's read-only translation of a VHDL source in a Verilog project (core/translate.js).
// The synthesizable teaching subset: generics, ports, signals, constants, enumerated types (localparams), arrays
// (memories, a constant table filled by an initial block), processes (clocked, with an asynchronous reset,
// combinational, a test bench's with waits), if / case / for / while, concurrent assignments, instances, generates,
// functions with a result, the numeric_std conversions. What has no translation throws Untranslatable (records,
// packages' names, procedures, a wait in a process with a sensitivity list…). Isomorphic ES module.
import { at, atLine, cannot, intOf, intRangeBits, reservedInVerilog, walk, targetName, indent, ifGenerateBranches } from './translate-util.js';
import { asRange, boundsOf, down, readsBounds, sameBounds } from './translate-bounds.js';
import { liftBlocks, walkItems } from './util.js';
import { assignedInProcesses, holdInitial, signalsRead } from './translate-reads.js';
import { openInputs } from './translate-open-inputs.js';
import { driversOf } from './translate-drivers.js';
import { assignedFirst, loopInteger, startOf, writes } from './translate-starts.js';
import { renameShared } from './translate-blocks.js';
import { ATOM, PREC, UNARY, absOf, alone, binaryOf, bits, condOf, byInteger, convertOf, cutInteger, factorOf, givenTo, intLeaf, leaf, modOf, readAs, resizeOf, selfOf, signed, signedMore, sizedOf, unaryOf, wrap } from './translate-verilog-width.js';
import { arrayAssigns, arrayCompare, arrayNamed } from './translate-ver-arrays.js';
import { chosenOf, functionsOf } from './translate-vhdl-types.js';
import { componentOf, unmappedDefaults } from '../packages/silinx-hdl/src/vhdl-components.js';
import { exprText } from './elaborate.js';
import { vhdlTypes } from './vhdl-types-of.js';

const BUILTIN_TYPES = { natural: { k: 'int', bits: null, nn: true }, positive: { k: 'int', bits: null, nn: true, min: 1 }, integer: { k: 'int', bits: null },
  std_logic: { k: 'bit' }, std_ulogic: { k: 'bit' }, bit: { k: 'bit', two: true }, boolean: { k: 'bool' }, real: { k: 'real' }, time: { k: 'time' },
  string: { k: 'str' } };
// a node's lint suppression (#4414: on its line, or alone on the line above it) as a comment ending its Verilog's line
function pragmaOf(cx, node) {
  const line = node?.loc?.line;
  const p = line && (cx.pragmas.get(line) ?? cx.pragmas.get(line - 1));
  return p ? ` // silinx: ${p}` : '';
}
const stmtsOf = x => (!x ? [] : x.kind === 'block' ? x.stmts : [x]);

// the types of a design's expressions, worked out once for all its units (#9759)
const typesOfDesign = new WeakMap();
function typesOf(design) {
  if (!typesOfDesign.has(design)) typesOfDesign.set(design, vhdlTypes(design.sources));
  return typesOfDesign.get(design);
}

/** One VHDL module (a unit of kind 'module') in Verilog: { text, renamed: [[from, to]], timescale }. spell(name): the
 *  name as the source writes it (the IR has VHDL's names in lower case). design: { sources: [{ path, text }], files:
 *  Map(unit -> its path) }, what the types of its expressions are worked out from; lastArch(entity): the last of its
 *  architectures, its module's in Verilog (#10264; null: not known); moduleNamed(name): an entity's module, or none. */
export function moduleToVerilog(mod, { spell = n => n, packages = [], pragmas = new Map(), design = { sources: [], files: new Map() }, lastArch = () => null, moduleNamed = () => null, namesOf = () => null } = {}) {
  at.line = mod.loc?.line ?? null;
  renameShared(mod);
  Object.assign(mod, liftBlocks(mod));   // (a unit of this translation's own; a block left with a name that is another's too is refused)
  const types = typesOf(design), used = new Set((mod.uses || []).map(u => String(u).toLowerCase()));
  const typed = [mod, ...packages.filter(p => used.has(p.name))].map(unit => ({ unit, file: design.files.get(unit) }));
  const chosen = chosenOf(typed, types);
  const genvars = new Set();
  walk(mod.items, n => { if (n.kind === 'generate_for') genvars.add(n.var); });
  const cx = { mod, lastArch, moduleNamed, namesOf, packages, genvars, declared: new Set(), names: new Map(), types: new Map(), funcs: new Map(), spell, renamed: [], timescale: false, extraDecls: [], loops: new Map(), inits: [], pragmas, chosen, calls: functionsOf(typed, chosen, types), funcNames: new Map(),
    // (a unit's operators signed or not by its package: Synopsys's)
    byPackage: /\bstd_logic_(arith|signed)\b/i.test(design.sources.find(s => s.path === design.files.get(mod))?.text ?? '') };
  const pkg = packageDecls(cx, mod, packages);
  const sizes = new Set();
  walk([mod.ports, mod.decls], n => { if (n.dir && n.left && n.right) walk([n.left, n.right], x => { if (x.op === 'ref') sizes.add(x.name); }); });
  for (const g of mod.params || []) {
    const R = resolveType(cx, g.type || { kind: 'integer' });
    // (an integer that gives a vector its width is a positive one)
    declare(cx, g.name, 'generic', R.k === 'int' && !R.bits && sizes.has(g.name) ? BUILTIN_TYPES.positive : R, { given: R });
  }
  for (const p of mod.ports || []) { declare(cx, p.name, 'port', resolveType(cx, p.type), { dir: p.dir }); cx.declared.add(outName(cx, p.name)); }
  cx.drivers = driversOf(cx, typeBefore(cx), it => (componentIn(cx, it)?.component ?? moduleNamed(it.module))?.ports || []);
  const regs = assignedInProcesses(mod, cx.drivers);
  const idle = holdInitial(mod, [...design.files.keys()], cx.drivers.noStart, regs);
  // (the functions after the other declarations: an unconstrained parameter's width is its arguments', any signal's)
  const decls = (mod.decls || []).map(d => (d.kind === 'function' ? (cx.funcs.set(d, { k: 'vec' }), cx.funcs.set(d.name, { k: 'vec' }), null) : declV(cx, d, regs)));
  const body = (mod.decls || []).flatMap((d, i) => decls[i] || functionV(cx, d));
  const items = [];
  for (const it of mod.items || []) for (const l of [...(items.length ? [''] : []), ...itemV(cx, it, regs)]) items.push(l);
  const params = (mod.params || []).map(g => `parameter ${paramV(cx, g)}`);
  const ports = (mod.ports || []).map(p => portV(cx, p, regs));
  const head = [`module ${outName(cx, mod.name)}${params.length ? ` #(\n${indent(params.map((p, i) => p + (i < params.length - 1 ? ',' : ''))).join('\n')}\n)` : ''} (`,
    ...indent(ports.map((p, i) => p + (i < ports.length - 1 ? ',' : ''))), ');'];
  const lines = [...head, ...indent([...pkg, ...body, ...cx.extraDecls, ...initialV(cx.inits)]), '', ...indent([...items, ...idle.flatMap(p => ['', `assign ${outName(cx, p.name)} = ${givenV(cx, p.default, cx.names.get(p.name).type)};`])]), 'endmodule'];
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n'), renamed: cx.renamed, timescale: cx.timescale };
}

// ------------------------------------------------------------------ names and types
// a signal's type, before the declarations are written: the types they declare are read first
function typeBefore(cx) {
  let read = false;
  return t => {
    const types = decls => { for (const d of decls || []) if (d.kind === 'type' || d.kind === 'subtype') { atLine(d); cx.types.set(d.name, resolveType(cx, d.type)); } };
    if (!read) { read = true; types(cx.mod.decls); walkItems(cx.mod.items, it => { if (it.kind !== 'process') types(it.decls); }); }
    return resolveType(cx, t);
  };
}
function outName(cx, n) {
  const s = cx.spell(n);
  if (!reservedInVerilog(s)) return s;
  if (!cx.renamed.some(([a]) => a === s)) cx.renamed.push([s, `${s}_`]);
  return `${s}_`;
}
function declare(cx, name, kind, type, more = {}) { cx.names.set(name, { kind, type, ...more }); }

function resolveType(cx, t) {
  if (!t) return { k: 'bit' };
  switch (t.kind) {
    case 'logic': return t.range ? { k: 'vec', range: t.range, signed: !!t.signed, num: !t.mark || /^(un)?signed$/.test(t.mark), two: t.mark === 'bit_vector' }
      : t.unconstrained ? { k: 'vec', range: null, signed: !!t.signed } : { k: 'bit', two: !!t.bit };
    case 'integer': return { k: 'int', bits: t.range ? intRangeBits(t.range) : null, range: t.range };
    case 'boolean': return { k: 'bool' };
    case 'real': return { k: 'real' };
    case 'time': return { k: 'time' };
    case 'string': return { k: 'str' };
    case 'enum': return enumType(t.values);
    case 'array': {
      const elem = resolveType(cx, t.elem);
      if (elem.k === 'array') cannot('an array of arrays', t);
      return { k: 'array', range: t.range, elem };
    }
    case 'named': {
      const n = String(t.name).toLowerCase();
      // (an unconstrained array given its range: cases_t(0 to 11))
      if (cx.types.has(n)) return t.range && cx.types.get(n).k === 'array' ? { ...cx.types.get(n), range: t.range } : cx.types.get(n);
      if (BUILTIN_TYPES[n]) return BUILTIN_TYPES[n];
      return cannot(`the type '${t.name}' (not declared in this unit)`, t);
    }
    case 'record': return cannot('a record type', t);
  }
  return cannot(`a type of kind '${t.kind}'`, t);
}
function enumType(values) {
  const w = Math.max(1, Math.ceil(Math.log2(values.length)));
  return { k: 'enum', values, w };
}
const rangeV = (cx, r) => `[${exprV(cx, r.left).c}:${exprV(cx, r.right).c}]`;
// a type's Verilog declaration: its keyword ('reg', 'wire', 'integer'…), what goes before the name ('signed [7:0]')
// and after it (a memory's ' [0:15]')
function typeDecl(cx, R, reg) {
  const kw = reg ? 'reg' : 'wire';
  switch (R.k) {
    case 'bit': case 'bool': return { kw, pre: '' };
    case 'vec': return R.range ? { kw, pre: `${R.signed ? 'signed ' : ''}${rangeV(cx, R.range)}` } : cannot('an unconstrained vector here');
    case 'int': return R.bits ? { kw, pre: `${R.bits.signed ? 'signed ' : ''}[${R.bits.w - 1}:0]` } : reg ? { kw: 'integer', pre: '' } : { kw, pre: 'signed [31:0]' };
    case 'enum': return { kw, pre: `[${R.w - 1}:0]` };
    case 'array': { const e = typeDecl(cx, R.elem, reg); return { ...e, post: ` ${rangeV(cx, R.range)}` }; }
    case 'real': return { kw: 'real', pre: '' };
    case 'time': return { kw: 'time', pre: '' };
  }
  return cannot(`a signal or a variable of type ${{ str: 'string' }[R.k] || R.k}`);
}
const declText = (d, name) => `${d.kw}${d.pre ? ` ${d.pre}` : ''} ${name}${d.post || ''}`;
/** A type's width as Verilog text ('8', 'N', '(A)-(B)+1') and as a number when constant (else null). */
function widthOf(cx, R) {
  if (!R) return null;
  if (R.k === 'bit' || R.k === 'bool') return { c: '1', n: 1 };
  if (R.k === 'enum') return { c: String(R.w), n: R.w };
  if (R.k === 'int') return R.bits ? { c: String(R.bits.w), n: R.bits.w } : { c: '32', n: 32 };
  if (R.k !== 'vec' || !R.range) return null;
  const { left, right } = R.range;
  const l = intOf(left), r = intOf(right);
  if (l != null && r != null) return { c: String(Math.abs(l - r) + 1), n: Math.abs(l - r) + 1 };
  const hi = R.range.dir === 'to' ? right : left, lo = R.range.dir === 'to' ? left : right;
  if (intOf(lo) === 0 && hi.op === 'binary' && hi.o === '-' && intOf(hi.b) === 1) return { c: exprV(cx, hi.a).c, n: null };
  return { c: `(${exprV(cx, hi).c})-(${exprV(cx, lo).c})+1`, n: null };
}
// ------------------------------------------------------------------ declarations
// the declarations of the packages the unit uses (use work.p.all): Verilog has none, the ones it names are copied in
function packageDecls(cx, mod, packages) {
  const used = new Set();
  walk(mod, n => { if (n.op === 'ref' || n.op === 'apply' || n.kind === 'named') used.add(String(n.name).toLowerCase()); });
  const out = [];
  for (const u of mod.uses || []) {
    const p = packages.find(q => q.name === String(u).toLowerCase());
    if (!p) continue;
    const keep = p.decls.filter(d => d.kind === 'type' || d.kind === 'subtype' || used.has(d.name));
    walk(keep, n => { if (n.op === 'ref' || n.op === 'apply') used.add(n.name); });
    const lines = p.decls.filter(d => d.kind === 'type' || d.kind === 'subtype' || used.has(d.name)).flatMap(d => {
      const l = declV(cx, d, new Set());
      return d.kind === 'type' && !(d.type.values || []).some(v => used.has(v)) && !used.has(d.name) ? [] : l;
    });
    if (lines.length) for (const l of [`// from the package ${cx.spell(p.name)}`, ...lines, '']) out.push(l);
  }
  return out;
}
function paramV(cx, g) {
  const R = resolveType(cx, g.type || { kind: 'integer' });
  const pre = R.k === 'vec' && R.range ? `${R.signed ? 'signed ' : ''}${rangeV(cx, R.range)} ` : '';
  return `${pre}${outName(cx, g.name)} = ${g.default ? givenV(cx, g.default, R) : '0'}`;
}
function portV(cx, p, regs) {
  const R = cx.names.get(p.name).type;
  if (R.k === 'array') cannot(`the port '${cx.spell(p.name)}' of an array type`, p);
  const dir = p.dir === 'in' ? 'input' : p.dir === 'inout' ? 'inout' : 'output';
  const reg = dir === 'output' && regs.has(p.name);
  const d = typeDecl(cx, R, reg);
  return `${dir} ${d.kw === 'integer' ? 'reg signed [31:0]' : d.kw}${d.pre ? ` ${d.pre}` : ''} ${outName(cx, p.name)}${reg && p.default && R.k !== 'array' ? ` = ${givenV(cx, p.default, R)}` : ''}`;
}
function declV(cx, d, regs) {
  atLine(d);
  switch (d.kind) {
    case 'type': case 'subtype': {
      const R = resolveType(cx, d.type);
      cx.types.set(d.name, R);
      if (R.k !== 'enum') return [];
      R.values.forEach((v, i) => declare(cx, v, 'enumlit', R, { value: i }));
      return [`localparam [${R.w - 1}:0] ${R.values.map((v, i) => `${outName(cx, v)} = ${R.w}'d${i}`).join(', ')};`];
    }
    case 'signal': {
      const R = resolveType(cx, d.type);
      declare(cx, d.name, d.net === 'variable' ? 'var' : 'signal', R);
      cx.declared.add(outName(cx, d.name));
      const reg = regs.has(d.name) || d.net === 'variable';
      const first = cx.drivers?.noStart.has(d.name) ? null : d.init;   // (given by what drives it)
      if (R.k === 'array' && first) fillArray(cx, outName(cx, d.name), R, first, d);
      const init = reg && first && R.k !== 'array' ? ` = ${givenV(cx, first, R)}` : '';
      return [`${declText(typeDecl(cx, R, reg), outName(cx, d.name))}${init};`];
    }
    case 'const': {
      const R = resolveType(cx, d.type);
      declare(cx, d.name, 'const', R, { value: d.value });
      if (R.k === 'array') return tableV(cx, d, R);
      if (R.k === 'time') return [`localparam ${outName(cx, d.name)} = ${timeV(cx, d.value)};`];
      const pre = R.k === 'vec' && R.range ? `${R.signed ? 'signed ' : ''}${rangeV(cx, R.range)} ` : '';
      return [`localparam ${pre}${outName(cx, d.name)} = ${givenV(cx, d.value, R)};`];
    }
    case 'function': return functionV(cx, d);
    case 'component': case 'attribute': case 'attrspec': case 'use': return [];
  }
  return cannot(`a declaration of kind '${d.kind}'`, d);
}
// a constant array (a ROM table): a memory, filled by an initial block
function tableV(cx, d, R) {
  const name = outName(cx, d.name);
  fillArray(cx, name, R, d.value, d);
  return [`${declText(typeDecl(cx, R, true), name)};`];
}
// an array's initial value (an aggregate, another array): the initial block's assignments, or the first ones of the function `o`
function fillArray(cx, name, R, v, d, o = moduleOf(cx)) {
  if (!R.range) cannot(`the initial value of '${name}' (an array of a range not given)`, d);
  const lo = intOf(R.range.left), hi = intOf(R.range.right);
  if (lo == null || hi == null) cannot(`the initial value of '${name}' (its index range is not constant)`, d);
  const loop = body => {
    const { as: i } = loopInteger(cx, o, 'i_init', 'i_init');
    o.starts.push(`for (${i} = ${Math.min(lo, hi)}; ${i} <= ${Math.max(lo, hi)}; ${i} = ${i} + 1)`, `    ${name}[${i}] = ${body(i)};`);
  };
  if (v?.op === 'ref' && cx.names.get(v.name)?.type?.k === 'array') return loop(i => `${outName(cx, v.name)}[${i}]`);
  if (!v) return loop(() => startV(cx, R.elem));
  if (v?.op !== 'aggregate') cannot(`the initial value of '${name}' (an array not written as an aggregate)`, d);
  const step = R.range.dir === 'downto' ? -1 : 1;
  const others = v.items.find(it => it.choices?.[0] === 'others');
  if (others) loop(() => givenV(cx, others.value, R.elem));
  v.items.forEach((it, i) => {
    if (it === others) return;
    if (it.choices && !it.choices.every(c => intOf(c) != null)) cannot(`the initial value of '${name}' (an aggregate with choices that are not constant)`, d);
    for (const at of it.choices ? it.choices.map(intOf) : [lo + i * step]) o.starts.push(`${name}[${at}] = ${givenV(cx, it.value, R.elem)};`);
  });
}
const startV = (cx, R) => startOf(R, { expr: e => exprV(cx, e).c, width: T => widthOf(cx, T), first: T => givenV(cx, { op: 'ref', name: T.values[0] }, T) });
// where the module's loops' integers and its arrays' initial values go (a function has its own)
const moduleOf = cx => ({ starts: cx.inits, decls: cx.extraDecls, loops: cx.loops });
// a function's Verilog name: its own, or, of several of one name (VHDL's overloads, #9992), f_2, f_3… after the first
function funcName(cx, f) {
  if (!cx.funcNames.has(f)) {
    const taken = new Set(cx.funcNames.values()), own = outName(cx, f.name);
    let name = own;
    for (let i = 2; taken.has(name) || name !== own && (cx.declared.has(name) || cx.names.has(name.toLowerCase())); i++) name = `${own}_${i}`;
    cx.funcNames.set(f, name);
  }
  return cx.funcNames.get(f);
}
const setFunc = (cx, f, R) => { cx.funcs.set(f, R); cx.funcs.set(f.name, R); };
// the function a call is of: its declaration; its name alone when it is the only one
function funcOf(cx, e) {
  const d = cx.calls.call(e);
  if (!d && cx.calls.several(e.name)) cannot(`a call of '${cx.spell(e.name)}' (more than one function of that name, and which one this is of is not known)`, e);
  return d ?? e.name;
}
function functionV(cx, f) {
  if (!f.returnType) cannot(`the procedure '${cx.spell(f.name)}'`, f);
  let R = resolveType(cx, f.returnType);
  // (a Verilog function neither takes nor gives an array: its elements would be lost in silence, #9993)
  if (R.k === 'array') cannot(`the function '${cx.spell(f.name)}' (its result is an array)`, f);
  if (!tailReturns(f.body)) cannot(`the function '${cx.spell(f.name)}' (a return before its end)`, f);
  const name = funcName(cx, f);
  setFunc(cx, f, R);
  const saved = new Map(cx.names);
  const types = [];
  const args = (f.params || []).map(p => {
    let T = resolveType(cx, p.type);
    if (T.k === 'array') cannot(`the function '${cx.spell(f.name)}' (its parameter '${cx.spell(p.name)}' is an array)`, f);
    if (T.k === 'vec' && !T.range) T = { ...T, ...argRange(cx, f, p) };
    declare(cx, p.name, 'var', T);
    types.push(T);
    const d = typeDecl(cx, T, false);
    return `input ${d.kw === 'integer' || T.k === 'int' && !T.bits ? 'integer' : d.pre || ''} ${outName(cx, p.name)}`.replace(/ {2,}/g, ' ');
  });
  // (what it declares starts at its value in each call: its first statements, #11615)
  const o = { mode: 'func', func: name, starts: [], decls: [], loops: new Map() };
  for (const d of f.decls || []) {
    if (d.kind !== 'signal' && d.kind !== 'const') cannot(`a declaration of kind '${d.kind}' in a function`, d);
    const T = resolveType(cx, d.type);
    declare(cx, d.name, d.kind === 'const' ? 'const' : 'var', T, { value: d.value });
    const to = outName(cx, d.name), v = d.init ?? d.value;
    if (!v && assignedFirst(f, d.name)) { /* no start to write */ } else if (T.k === 'array') fillArray(cx, to, T, v, d, o); else o.starts.push(`${to} = ${v ? givenV(cx, v, T) : startV(cx, T)};`);
    o.decls.push(`${declText(typeDecl(cx, T, true), to)};`);
  }
  // (an unconstrained result: the width of what it returns)
  if (R.k === 'vec' && !R.range) {
    let w = null;
    const all = [];
    walk(f.body, n => { if (n.kind === 'return') { w ??= widthOfExpr(cx, n.value); all.push(boundsIn(cx, n.value, f.returnType.mark)); } });
    if (w == null) cannot(`the function '${cx.spell(f.name)}' (it returns an unconstrained vector of a width not known)`, f);
    R = { ...R, range: asRange(down(w)), bounds: sameBounds(all) };
    setFunc(cx, f, R);
  }
  R = { ...R, args: types };
  setFunc(cx, f, R);
  const body = stmtsV(cx, f.body, { ...o, ret: R });
  cx.names = saved;
  const rd = R.k === 'int' && !R.bits ? 'integer' : typeDecl(cx, R, false).pre;
  return [`function ${rd ? `${rd} ` : ''}${name}(${args.join(', ')});`, ...indent([...o.decls, 'begin', ...indent([...o.starts, ...body]), 'end']), 'endfunction'];
}
const boundsIn = (cx, e, mark) => boundsOf(e, mark, { typeOf: x => typeOfExpr(cx, x), widthOf: x => widthOfExpr(cx, x) });
// an unconstrained parameter: the bounds of what the unit gives it, where the function reads them (#11339), else the width of the widest one
function argRange(cx, f, p) {
  const at = f.params.indexOf(p);
  let w = null;
  const all = [];
  walk(cx.mod.items, n => {
    if (n.op !== 'apply' || n.name !== f.name || !n.args?.[at] || funcOf(cx, n) !== f) return;
    const a = widthOfExpr(cx, n.args[at]);
    w = a == null || w === -1 ? -1 : Math.max(w ?? 0, a);
    all.push(boundsIn(cx, n.args[at], p.type.mark));
  });
  if (w == null || w < 1) cannot(`the function '${cx.spell(f.name)}' (its parameter '${cx.spell(p.name)}' is unconstrained, of a width not known)`, f);
  const bounds = sameBounds(all), reads = readsBounds(f, p.name);
  if (bounds) return { bounds, range: asRange(reads ? bounds : down(w)) };
  if (!all.every(b => b?.dir === 'downto' && b.right === 0) && reads) cannot(`the function '${cx.spell(f.name)}' (it reads the bounds of its parameter '${cx.spell(p.name)}', which are not the same in all of its calls)`, f);
  return { range: asRange(down(w)) };
}
// every return the last statement of its branch, and that branch the end of the function
function tailReturns(stmts) {
  return stmts.every((s, i) => {
    let has = false;
    walk(s, n => { if (n.kind === 'return') has = true; });
    if (!has) return true;
    if (i !== stmts.length - 1) return false;
    if (s.kind === 'return') return true;
    if (s.kind === 'if') return tailReturns(stmtsOf(s.then)) && (!s.else || tailReturns(stmtsOf(s.else)));
    if (s.kind === 'case') return s.items.every(it => tailReturns(stmtsOf(it.body))) && (!s.default || tailReturns(stmtsOf(s.default)));
    if (s.kind === 'block') return tailReturns(s.stmts);
    return false;
  });
}

// ------------------------------------------------------------------ concurrent statements
function itemV(cx, it, regs) {
  atLine(it);
  switch (it.kind) {
    case 'assign': {
      // (its lint suppression ending its first line, as a process's, #4436)
      const out = it.delay ? delayedV(cx, it) : assignsV(cx, it, '=').map(l => `assign ${l}`);
      if (out.length) out[0] += pragmaOf(cx, it);
      return out;
    }
    case 'process': return processV(cx, it);
    case 'instance': return instanceV(cx, it);
    case 'generate_for': return generateForV(cx, it, regs);
    case 'generate_if': return generateIfV(cx, it, regs);
    case 'assert': return [];
  }
  return cannot(`a concurrent statement of kind '${it.kind}'`, it);
}
// a concurrent assignment with a delay (a test bench's clock): an always block on what it reads
function delayedV(cx, it) {
  const reads = [...signalsRead(cx, { kind: 'assign', target: it.target, value: it.value })].map(n => outName(cx, n));
  return [reads.length ? `always @(${reads.join(' or ')})` : 'initial', `    ${exprV(cx, it.target).c} <= #${timeV(cx, it.delay)} ${givenV(cx, it.value, typeOfTarget(cx, it.target))};`];
}
const componentIn = (cx, it) => componentOf(cx.mod, it, n => cx.packages.find(p => p.name === String(n).toLowerCase()));   // (Verilog has no components: a default of its own is given, #10893)
function instanceV(cx, it) {
  const last = it.arch && cx.lastArch(it.module);
  if (last && last !== it.arch) cannot(`the architecture '${cx.spell(it.arch)}' of '${cx.spell(it.module)}' (a module has one in Verilog: the last, '${cx.spell(last)}')`, it);
  const spell = cx.namesOf(it.module) ?? cx.spell;   // (the names are those of the unit it is of, #11676)
  const params = (it.params || []).map(p => `.${p.name ? spell(p.name) : cannot('a positional generic map', it)}(${selfV(cx, p.value)})`);
  const of = componentIn(cx, it), generics = cx.moduleNamed(it.module)?.params || [];
  for (const g of of ? unmappedDefaults(of.component, it) : []) {
    if (exprText(g.default) !== exprText(generics.find(x => x.name === g.name)?.default)) params.push(`.${spell(g.name)}(${selfV(cx, g.default)})`);
  }
  const open = openInputs(it, of?.component, cx.moduleNamed(it.module), { known: n => cx.names.has(n) || n === 'true' || n === 'false', write: (v, t) => { const R = resolveType(cx, t), n = R.k === 'int' && R.bits ? intOf(v) : null; return n >= 0 && n !== null ? `${R.bits.w}'d${n}` : givenV(cx, v, R); } });
  const conns = (it.conns || []).map(c => `.${c.port ? spell(c.port) : cannot('a positional port map', it)}(${c.expr ? selfV(cx, c.expr) : open.get(c.port.toLowerCase()) ?? ''})`);
  for (const [n, v] of open) if (!it.conns?.some(c => c.port.toLowerCase() === n)) conns.push(`.${spell(n)}(${v})`);   // (an input left open has its default: Verilog's floats, #11680)
  return [`${spell(it.module)} ${params.length ? `#(${params.join(', ')}) ` : ''}${outName(cx, it.name)} (`, ...indent(conns.map((c, i) => c + (i < conns.length - 1 ? ',' : ''))), ');'];
}
function generateForV(cx, g, regs) {
  const v = outName(cx, g.var);
  declare(cx, g.var, 'loop', { k: 'int', bits: null, nn: notNegative(cx, g.init, g.cond.b), range: { left: g.init, right: g.cond.b, dir: g.cond.o === '<=' ? 'to' : 'downto' } });
  const up = g.cond?.o === '<=';
  const end = boundV(cx, g.cond.b);
  const inner = generateRegion(cx, () => [...(g.decls || []).flatMap(d => declV(cx, d, regs)), ...(g.items || []).flatMap(i => itemV(cx, i, regs))]);
  cx.names.delete(g.var);
  return [`genvar ${v};`, ...region(cx, [`for (${v} = ${exprV(cx, g.init).c}; ${v} ${up ? '<=' : '>='} ${end}; ${v} = ${v} ${up ? '+' : '-'} 1) begin : ${outName(cx, g.label || `gen_${g.var}`)}`,
    ...indent(inner), 'end'])];
}
// a generate construct's contents, made inside a generate region, with its processes' variables and its arrays' initial values, one of each turn
// (#11693); the region's keywords around the outermost construct only (generate regions do not nest, #3501)
function generateRegion(cx, f) {
  const { inGenerate, vars, inits } = cx, own = { inGenerate: true, vars: [], inits: [] };
  try { const lines = f(Object.assign(cx, own)); return [...own.vars, ...lines, ...initialV(own.inits)]; } finally { Object.assign(cx, { inGenerate, vars, inits }); }
}
const initialV = starts => (starts.length ? ['initial begin', ...indent(starts), 'end'] : []);
const region = (cx, lines) => (cx.inGenerate ? lines : [`generate ${lines[0]}`, ...lines.slice(1, -1), `${lines.at(-1)} endgenerate`]);
// an if generate, elsif and else branches included (#3501; a case generate is one too): an else if chain, each branch
// a named block (Verilog-2001 declares nothing in an unnamed one), the first one's label numbered for the others, as
// VHDL's alternatives share it
function generateIfV(cx, g, regs) {
  if (g.block) cannot(`the block '${cx.spell(g.label)}' (a name that it declares is another's too)`, g);
  const base = g.label || 'gen_if';
  const out = ifGenerateBranches(g).flatMap((b, k) => {
    atLine(b);
    const label = outName(cx, !k ? base : b.cond ? `${base}_${k + 1}` : `${base}_else`);
    const head = `${k ? 'end else ' : ''}${b.cond ? `if (${exprV(cx, b.cond).c}) ` : ''}begin : ${label}`;
    return [head, ...indent(generateRegion(cx, () => [...b.decls.flatMap(d => declV(cx, d, regs)), ...b.items.flatMap(i => itemV(cx, i, regs))]))];
  });
  return region(cx, [...out, 'end']);
}

// a process: clocked (one clock edge), with asynchronous controls (a reset; a preset and a clear, #4412), combinational, or
// a test bench's (with waits)
// (its variables regs of the module, or of the generate's block: one named as a signal, or as another process's variable, gets a name of its own)
function processV(cx, p) {
  const hidden = new Map();
  for (const d of p.decls || []) {
    atLine(d);
    if (d.kind === 'function') { for (const l of functionV(cx, d)) cx.extraDecls.push(l); continue; }
    if (d.kind !== 'signal' && d.kind !== 'const') cannot(`a declaration of kind '${d.kind}' in a process`, d);
    if (cx.names.has(d.name)) hidden.set(d.name, cx.names.get(d.name));
    let as = outName(cx, d.name);
    for (let i = 2; cx.declared.has(as); i++) as = `${outName(cx, d.name)}_${i}`;
    cx.declared.add(as);
    const R = resolveType(cx, d.type);
    declare(cx, d.name, d.kind === 'const' ? 'const' : 'var', R, { as, value: d.value });
    const init = d.init ?? d.value;
    if (R.k === 'array' && init) fillArray(cx, as, R, init, d);
    (cx.vars ?? cx.extraDecls).push(`${declText(typeDecl(cx, R, true), as)}${init && R.k !== 'array' ? ` = ${givenV(cx, init, R)}` : ''};`);
  }
  const out = processBody(cx, p);
  for (const [n, e] of hidden) cx.names.set(n, e);
  if (out.length) out[0] += pragmaOf(cx, p);
  return out;
}
// one that reads no signal runs once, at the start: an always @* would wait for ever (#11671); a variable it keeps would change at each event
function onceV(cx, p) {
  for (const d of p.decls || []) if (d.kind === 'signal' && writes(p, d.name) && !assignedFirst(p, d.name)) cannot(`a process that reads no signal and keeps the value of its variable '${d.name}'`, p);
  return ['initial begin', ...indent(stmtsV(cx, p.body, { mode: 'comb' })), 'end'];
}
function processBody(cx, p) {
  const assigns = list => list.flatMap(s => { atLine(s); return assignsV(cx, s, '=').map(l => `assign ${l}`); });
  if (cx.drivers.plain.has(p)) return assigns(p.body);
  const own = cx.drivers.own.get(p);
  if (own) {   // (its regs, and what is assigned from them: core/translate-drivers.js)
    cx.drivers.own.delete(p);
    const decls = own.decls.flatMap(d => declV(cx, d, new Set([d.name])));
    if (!cx.inGenerate) cx.extraDecls.push(...decls);
    return [...(cx.inGenerate ? decls : []), ...processBody(cx, p), '', ...assigns(own.assigns)];
  }
  let waits = false;
  walk(p.body, n => { if (n.kind === 'wait') waits = true; });
  if (waits) {
    if (p.sens) cannot('a wait in a process with a sensitivity list', p);
    const last = p.body[p.body.length - 1];
    const once = last?.kind === 'wait' && !last.on && !last.until && !last.for;
    return [`${once ? 'initial' : 'always'} begin`, ...indent(stmtsV(cx, once ? p.body.slice(0, -1) : p.body, { mode: 'tb' })), 'end'];
  }
  if (!p.sens) cannot('a process with neither a sensitivity list nor a wait', p);
  const [s] = p.body;
  if (p.body.length === 1 && s.kind === 'if') {
    const e = edgeOf(s.cond);
    if (e && !s.else) return [`always @(${e.edge}edge ${outName(cx, e.clk)}) begin`, ...indent(stmtsV(cx, stmtsOf(s.then), { mode: 'clocked' })), 'end'];
    // (asynchronous controls first, one or more (a flip-flop's preset and clear, #4412), then the clock's edge, no else)
    const elseIf = (x) => (x.else?.kind === 'if' ? x.else : stmtsOf(x.else).length === 1 && stmtsOf(x.else)[0].kind === 'if' ? stmtsOf(x.else)[0] : null);
    const ctls = [];
    let at = s;
    for (let r; at && (r = resetOf(at.cond)); at = elseIf(at)) ctls.push({ ...r, then: at.then });
    const e2 = ctls.length && at && !at.else && edgeOf(at.cond);
    if (e2) {
      const head = ctls.map((r) => `${r.high ? 'pos' : 'neg'}edge ${outName(cx, r.name)}`);
      const chain = ctls.flatMap((r, k) => [`${k ? 'end else ' : ''}if (${r.high ? '' : '!'}${outName(cx, r.name)}) begin`, ...indent(stmtsV(cx, stmtsOf(r.then), { mode: 'clocked' }))]);
      return [`always @(${[`${e2.edge}edge ${outName(cx, e2.clk)}`, ...head].join(' or ')}) begin`,
        ...indent([...chain, 'end else begin', ...indent(stmtsV(cx, stmtsOf(at.then), { mode: 'clocked' })), 'end']), 'end', ...heldV(cx, p, ctls, chain, e2.clk)];
    }
  }
  walk(p.body, n => { if (n.op === 'apply' && /^(rising|falling)_edge$/.test(n.name) || n.op === 'attr' && n.attr === 'event') cannot('a clock edge in a process of another form (one if rising_edge(clk), or an asynchronous reset first)', p); });
  if (cx.drivers.once.has(p)) return onceV(cx, p);
  return ['always @* begin', ...indent(stmtsV(cx, p.body, { mode: 'comb' })), 'end'];
}
// The asynchronous controls while they are held (#9692): the always block above runs at their edges only, so it misses the
// data of a load that changes, and a control released while another is still held. An always block on the process's
// other signals gives them, in simulation; the synthesis, whose flip-flops follow their controls' levels, skips it. None
// for one control that gives a constant.
function heldV(cx, p, ctls, chain, clk) {
  const names = new Set(ctls.map(c => c.name)), read = new Set([...signalsRead(cx, ctls.map(c => c.then))].filter(n => !names.has(n)));
  const sens = p.sens === 'all' || !Array.isArray(p.sens) ? null : p.sens.map(x => x.expr ?? x).filter(x => x.op === 'ref' && x.name !== clk);
  const loads = sens ? sens.some(x => read.has(x.name)) : read.size > 0;
  if (names.size < 2 && !loads) return [];
  return ['// synthesis translate_off', `always @${sens ? `(${sens.map(x => outName(cx, x.name)).join(' or ')})` : '*'} begin`, ...indent([...chain, 'end']), 'end', '// synthesis translate_on'];
}
// rising_edge(clk), falling_edge(clk), clk'event and clk = '1'
function edgeOf(c) {
  if (c?.op === 'apply' && /^(rising|falling)_edge$/.test(c.name) && c.args?.[0]?.op === 'ref') return { clk: c.args[0].name, edge: c.name === 'rising_edge' ? 'pos' : 'neg' };
  if (c?.op === 'binary' && c.o === '&') {
    const [ev, lv] = c.a.op === 'attr' ? [c.a, c.b] : [c.b, c.a];
    if (ev?.op === 'attr' && ev.attr === 'event' && ev.prefix?.op === 'ref' && lv?.op === 'binary' && lv.o === '==' && lv.a?.op === 'ref' && lv.a.name === ev.prefix.name && lv.b?.op === 'lit') {
      return { clk: ev.prefix.name, edge: lv.b.bits === '1' ? 'pos' : 'neg' };
    }
  }
  return null;
}
function resetOf(c) {
  if (c?.op === 'binary' && c.o === '==' && c.a?.op === 'ref' && c.b?.op === 'lit' && c.b.bits.length === 1) return { name: c.a.name, high: c.b.bits === '1' };
  return null;
}

// ------------------------------------------------------------------ sequential statements
function stmtsV(cx, list, o) {
  const out = [];
  for (const s of list) for (const l of stmtV(cx, s, o)) out.push(l);
  return out;
}
const blockV = (cx, x, o) => {
  const l = stmtsV(cx, stmtsOf(x), o);
  // (a lone if keeps begin … end: an else after it is not its)
  return l.length === 1 && stmtsOf(x)[0]?.kind !== 'if' ? { open: '', lines: indent(l), close: [] } : { open: ' begin', lines: indent(l), close: ['end'] };
};
// an assignment s, its operator op: one, or one for each element of an array of vectors (#10476)
function assignsV(cx, s, op, blocking = false) {
  const each = arrayNamed(cx, s.target) ? arrayAssigns(cx, s.target, s.value, blocking, s) : [s];
  return each.map(({ target, value }) => `${exprV(cx, target).c} ${op} ${givenV(cx, value, typeOfTarget(cx, target))};`);
}
function stmtV(cx, s, o) {
  atLine(s);
  switch (s.kind) {
    case 'block': return stmtsV(cx, s.stmts, o);
    case 'null': return [';'];
    case 'assign': {
      if (s.delay && o.mode !== 'tb') cannot('an assignment with a delay (after)', s);
      const op = s.delay ? `<= #${timeV(cx, s.delay)}` : s.nonblocking && o.mode === 'clocked' ? '<=' : '=';
      return assignsV(cx, s, op, op === '=');
    }
    case 'if': return ifV(cx, s, o);
    case 'case': {
      if (s.variant && s.variant !== 'case') cannot(`a ${s.variant} statement`, s);
      const sel = typeOfExpr(cx, s.expr);
      const out = [`case (${selfV(cx, s.expr)})`];
      for (const it of s.items) {
        const ch = it.choices.map(c => (c === 'others' ? 'default' : c.range ? cannot('a range of choices in a case', s) : exprV(cx, c, sel).c));
        const b = blockV(cx, it.body, o);
        for (const l of indent([`${ch.join(', ')}:${b.open}`, ...b.lines, ...b.close])) out.push(l);
      }
      if (s.default) { const b = blockV(cx, s.default, o); for (const l of indent([`default:${b.open}`, ...b.lines, ...b.close])) out.push(l); }
      return [...out, 'endcase'];
    }
    case 'forrange': {
      const r = s.range.of ? rangeOfExpr(cx, s.range.of, s) : s.range;
      const [from, to, up] = s.range.reverse ? [r.right, r.left, r.dir !== 'to'] : [r.left, r.right, r.dir === 'to'];
      const hidden = cx.names.get(s.var), start = exprV(cx, from).c, end = boundV(cx, to), own = loopInteger(cx, o.loops ? o : moduleOf(cx), s.var, outName(cx, s.var)), v = own.as;
      declare(cx, s.var, 'loop', { k: 'int', bits: null, nn: notNegative(cx, from, to), range: { left: from, right: to, dir: up ? 'to' : 'downto' } }, own);
      const b = blockV(cx, s.body, o);
      if (hidden) cx.names.set(s.var, hidden); else cx.names.delete(s.var);
      return [`for (${v} = ${start}; ${v} ${up ? '<=' : '>='} ${end}; ${v} = ${v} ${up ? '+' : '-'} 1)${b.open}`, ...b.lines, ...b.close];
    }
    case 'while': { const b = blockV(cx, s.body, o); return [`while (${exprV(cx, s.cond).c})${b.open}`, ...b.lines, ...b.close]; }
    case 'return': return o.mode === 'func' && s.value ? [`${o.func} = ${givenV(cx, s.value, o.ret)};`] : cannot('a return outside a function', s);
    case 'report': return reportV(cx, s.message, s.severity, s);
    case 'assert': return [`if (!(${exprV(cx, s.cond).c})) begin`, ...indent(reportV(cx, s.message || { op: 'str', value: 'Assertion violation.' }, s.severity || 'error', s)), 'end'];
    case 'wait': {
      if (o.mode !== 'tb') cannot('a wait statement', s);
      if (s.for && !s.until && !s.on) return [`#${timeV(cx, s.for)};`];
      const e = s.until && edgeOf(s.until);
      if (e && !s.for) return [`@(${e.edge}edge ${outName(cx, e.clk)});`];
      const u = s.until;
      const ce = u?.op === 'binary' && u.o === '&' && !s.for && !s.on && (edgeOf(u.a) ? [edgeOf(u.a), u.b] : edgeOf(u.b) ? [edgeOf(u.b), u.a] : null);
      if (ce) {
        const at = `@(${ce[0].edge}edge ${outName(cx, ce[0].clk)});`;
        return [`${at} while (!(${exprV(cx, ce[1]).c})) ${at}`];
      }
      if (u && !s.for && !s.on) return [`wait (${exprV(cx, u).c});`];
      if (s.on && !s.until && !s.for) return [`@(${s.on.map(x => exprV(cx, x).c).join(' or ')});`];
      return cannot('this wait statement', s);
    }
  }
  return cannot(`a statement of kind '${s.kind}'`, s);
}
function ifV(cx, s, o) {
  const out = [];
  for (let cur = s, kw = 'if'; ;) {
    const b = blockV(cx, cur.then, o);
    head(out, `${kw} (${exprV(cx, cur.cond).c})${b.open}${pragmaOf(cx, cur)}`);
    for (const l of [...b.lines, ...b.close]) out.push(l);
    if (!cur.else) return out;
    if (cur.else.kind === 'if') { cur = cur.else; kw = 'else if'; continue; }
    const e = blockV(cx, cur.else, o);
    head(out, `else${e.open}`);
    for (const l of [...e.lines, ...e.close]) out.push(l);
    return out;
  }
}
// (an else after an end on its line: "end else …")
const head = (out, line) => { if (line.startsWith('else') && out[out.length - 1] === 'end') out[out.length - 1] = `end ${line}`; else out.push(line); };
function reportV(cx, msg, severity, s) {
  const fmt = [], args = [];
  const part = m => {
    if (m?.op === 'concat') return m.parts.forEach(part);
    if (m?.op === 'binary' && m.o === '&') { part(m.a); part(m.b); return; }
    if (m?.op === 'str') return fmt.push(m.value.replace(/["\\%]/g, c => (c === '%' ? '%%' : `\\${c}`)));
    if (m?.op === 'attr' && m.attr === 'image' && m.args?.length === 1) {
      fmt.push(/^std_u?logic$|^bit$/.test(String(m.prefix?.name).toLowerCase()) ? '%b' : '%0d');
      { const r = selfOf(exprV(cx, m.args[0])); return args.push((r.w && r.s ? signed(r) : r).c); }
    }
    cannot('a report of a message other than strings and \'image', s);
  };
  part(msg);
  const sev = severity && severity !== 'note' ? `${severity[0].toUpperCase()}${severity.slice(1)}: ` : '';
  const out = [`$display("${sev}${fmt.join('')}"${args.map(a => `, ${a}`).join('')});`];
  if (severity === 'failure') out.push('$finish;');
  return out;
}
function timeV(cx, e) {
  cx.timescale = true;
  if (e.op === 'phys') {
    const f = { fs: 1e-6, ps: 1e-3, ns: 1, us: 1e3, ms: 1e6, sec: 1e9 }[String(e.unit).toLowerCase()];
    if (f == null) cannot(`a time in ${e.unit}`, e);
    return String(+(e.value * f).toFixed(6));
  }
  if (e.op === 'binary' && e.a.op === 'phys' && (e.o === '*' || e.o === '/')) return `(${timeV(cx, e.a)} ${e.o} ${exprV(cx, e.b).c})`;
  if (e.op === 'binary' && e.b.op === 'phys' && e.o === '*') return `(${exprV(cx, e.a).c} * ${timeV(cx, e.b)})`;
  const r = exprV(cx, e);
  return r.t === 'time' || r.t === 'int' ? (r.p === ATOM ? r.c : `(${r.c})`) : cannot('a time that is not a literal', e);
}

// ------------------------------------------------------------------ expressions
const typeOfTarget = typeOfExpr;
function typeOfExpr(cx, e) {
  if (!e) return null;
  if (e.op === 'ref') return cx.names.get(e.name)?.type || null;
  if (e.op === 'apply' || e.op === 'index') {
    const R = cx.names.get(e.op === 'apply' ? e.name : targetName(e.base))?.type;
    return R?.k === 'array' ? R.elem : R?.k === 'vec' ? { k: 'bit' } : (cx.funcs.has(e.name) && cx.funcs.get(funcOf(cx, e))) || null;
  }
  if (e.op === 'slice') { const R = typeOfExpr(cx, e.base); return { k: 'vec', range: { left: e.left, right: e.right, dir: e.dir }, signed: R?.signed, num: R?.num }; }
  return null;
}
/** An expression's width when it is constant (a literal, a slice, a concatenation, a resize…), else null. */
function widthOfExpr(cx, e) {
  switch (e?.op) {
    case 'lit': return e.scalar ? 1 : e.bits.length;
    case 'ref': case 'index': return widthOf(cx, typeOfExpr(cx, e))?.n ?? null;
    case 'apply': {
      if (/^(resize|to_unsigned|to_signed|conv_std_logic_vector)$/.test(e.name)) return intOf(e.args[1]);
      if (CONV_SAME.has(e.name) || e.name === 'signed') return widthOfExpr(cx, e.args[0]);
      return widthOf(cx, typeOfExpr(cx, e))?.n ?? null;
    }
    case 'slice': {
      const l = intOf(e.left), r = intOf(e.right);
      if (l != null && r != null) return Math.abs(l - r) + 1;
      // (x + k downto x)
      const [hi, lo] = e.dir === 'to' ? [e.right, e.left] : [e.left, e.right];
      return hi.op === 'binary' && hi.o === '+' && JSON.stringify(hi.a) === JSON.stringify(lo) && intOf(hi.b) != null ? intOf(hi.b) + 1 : null;
    }
    case 'concat': { const w = e.parts.map(x => widthOfExpr(cx, x)); return w.includes(null) ? null : w.reduce((a, b) => a + b, 0); }
    case 'binary': {
      const a = widthOfExpr(cx, e.a), b = widthOfExpr(cx, e.b);
      if (e.o === '*') return a != null && b != null ? a + b : null;
      return a != null && b != null ? Math.max(a, b) : a ?? b;
    }
    case 'cond': return widthOfExpr(cx, e.then);
    case 'qualified': return widthOfExpr(cx, e.expr);
    case 'aggregate': {
      // (named choices with no others, #5853: their span; positional ones: their count, of single bits)
      if (e.items.every(i => !i.choices)) return e.items.every(i => widthOfExpr(cx, i.value) === 1) ? e.items.length : null;
      if (e.items.some(i => !i.choices || i.choices.includes('others'))) return null;
      const ends = e.items.flatMap(i => i.choices.flatMap(c => (c.range ? [intOf(c.range.left), intOf(c.range.right)] : [intOf(c)])));
      return ends.includes(null) ? null : Math.max(...ends) - Math.min(...ends) + 1;
    }
  }
  return null;
}
function rangeOfExpr(cx, e, s) {
  const R = typeOfExpr(cx, e);
  if (R?.k === 'vec' && R.range) return R.range;
  if (R?.k === 'array') return R.range;
  return cannot("a 'range of something other than a vector or an array", s);
}
const bitsLit = bits => {
  if (/^[01]+$/.test(bits) && bits.length >= 8 && bits.length % 4 === 0) return `${bits.length}'h${BigInt(`0b${bits}`).toString(16).toUpperCase().padStart(bits.length / 4, '0')}`;
  return `${bits.length}'b${bits}`;
};
const CONV_SAME = new Set(['std_logic_vector', 'unsigned', 'std_ulogic_vector', 'to_stdlogicvector', 'conv_unsigned', 'to_integer', 'conv_integer', 'std_logic', 'std_ulogic', 'to_stdulogic', 'to_bit', 'to_bitvector']);

/** An expression in Verilog: { c: its text, p: its precedence, t: its kind (bool, bit, vec, int, enum, time…) }.
 *  want: the type it is assigned to (an aggregate's width, a sized literal's). */
function exprV(cx, e, want = null) {
  switch (e?.op) {
    case 'int': return intLeaf({ c: e.value, p: ATOM, t: 'int' }, { nn: true });
    case 'real': return { c: String(e.value), p: ATOM, t: 'real' };
    case 'str': return { c: JSON.stringify(e.value), p: ATOM, t: 'str' };
    case 'phys': return { c: timeV(cx, e), p: ATOM, t: 'time' };
    case 'lit': return e.scalar ? leaf({ c: `1'b${e.bits}`, p: ATOM, t: 'bit' }, bits(1), false) : leaf({ c: bitsLit(e.bits), p: ATOM, t: 'vec' }, bits(e.bits.length), null);
    case 'ref': {
      const n = cx.names.get(e.name);
      if (!n) {
        if (e.name === 'true' || e.name === 'false') return { c: e.name === 'true' ? "1'b1" : "1'b0", p: ATOM, t: 'bool' };
        return cannot(`the name '${cx.spell(e.name)}' (not declared in this unit: a package's?)`, e);
      }
      return typed(cx, { c: n.as || outName(cx, e.name), p: ATOM, t: n.type?.k || 'int' }, n.type);
    }
    case 'apply': return applyV(cx, e, want);
    case 'index': { const b = exprV(cx, e.base); return typed(cx, { c: `${wrap(b, ATOM)}[${selfV(cx, e.index)}]`, p: ATOM, t: 'bit' }, { k: 'bit' }); }
    case 'slice': {
      const b = exprV(cx, e.base);
      // (bounds that move, of a constant width: an indexed part-select, x[lo +: w])
      const w = intOf(e.left) == null && intOf(e.right) == null ? widthOfExpr(cx, e) : null;
      // (a slice is unsigned in Verilog, a signed vector's too)
      const s = b.w ? b.s : false;
      if (w != null) return leaf({ c: `${wrap(b, ATOM)}[${selfV(cx, e.dir === 'to' ? e.left : e.right)} +: ${w}]`, p: ATOM, t: 'vec' }, bits(w), s, { S: false });
      return leaf({ c: `${wrap(b, ATOM)}[${exprV(cx, e.left).c}:${exprV(cx, e.right).c}]`, p: ATOM, t: 'vec' }, widthOf(cx, { k: 'vec', range: e }), s, { S: false });
    }
    case 'concat': {
      const parts = e.parts.map(x => sized(cx, x)), n = parts.reduce((a, r) => (a == null || r.w?.n == null ? null : a + r.w.n), 0);
      const w = n != null ? bits(n) : parts.every(r => r.w?.c) ? { n: null, c: parts.map(r => r.w.c).join('+') } : null;
      return leaf({ c: `{${parts.map(r => r.c).join(', ')}}`, p: ATOM, t: 'vec' }, w, null);
    }
    case 'aggregate': {
      const r = aggregateV(cx, e, want), n = widthOfExpr(cx, e);
      return leaf(r, want && want.k === 'vec' ? widthOf(cx, want) : n == null ? null : bits(n), null, r.c === '0' ? { V: bits(32), S: true } : {});
    }
    case 'cond': {
      // (a chain x when c0 else y when c1 else …, each else another, as deep as it is long: in a loop, #3375)
      const chain = [];
      let x = e;
      for (; x.op === 'cond'; x = x.else) chain.push([exprV(cx, x.cond), exprV(cx, x.then, want)]);
      let b = exprV(cx, x, want);
      for (let i = chain.length - 1; i >= 0; i--) { const [c, a] = chain[i]; b = condOf(c, a, b); }
      return b;
    }
    case 'unary': return unaryV(cx, e);
    case 'binary': return binaryV(cx, e);
    case 'attr': return attrV(cx, e);
    case 'qualified': {
      // (signed'(0 => x): its bits signed, a 1-bit one -1 or 0, #5853)
      // (named choices of an unconstrained vector: their own range, not the target's, as the elaborator's ownVector, #9777)
      const mark = String(e.type).toLowerCase(), s = mark === 'signed';
      const own = /^(un)?signed$|^(std_u?logic|bit)_vector$/.test(mark) && e.expr.op === 'aggregate' && e.expr.items.every(i => i.choices && !i.choices.includes('others'));
      const r = exprV(cx, e.expr, own ? null : want);
      return s && e.expr.op === 'aggregate' ? leaf({ c: `$signed(${r.c})`, p: ATOM, t: 'vec' }, r.w, true) : r.int ? r : readAs(r, s);
    }
    case 'field': return cannot('a record field', e);
  }
  return cannot(`an expression of kind '${e?.op}'`, e);
}
// a name's, an element's or a function's result: the width and the sign of its type
function typed(cx, r, R) {
  if (R?.k === 'int') return intLeaf(r, R.bits ? { w: bits(R.bits.w), V: bits(R.bits.w), s: R.bits.signed, S: !!R.bits.signed, nn: !R.bits.signed } : { nn: !!R.nn, min: R.min ?? null });
  return leaf(r, R && /^(bit|bool|vec|enum)$/.test(R.k) ? widthOf(cx, R) : null, R?.k === 'vec' && !!R.signed);
}
// an expression's Verilog given to a target of the type R (#9688); where it is evaluated on its own (an index)
const givenV = (cx, e, R) => givenTo(exprV(cx, e, R), R && /^(bit|bool|vec|enum|int)$/.test(R.k) ? widthOf(cx, R) : null, R?.k === 'int').c;
const selfV = (cx, e) => selfOf(exprV(cx, e)).c;
// a loop's last value, compared with its integer: signed, as it is
const boundV = (cx, e) => { const r = selfOf(exprV(cx, e)); return (r.w && !r.nn ? signed(r) : r).c; };
const notNegative = (cx, ...es) => es.every(e => exprV(cx, e).nn);
// a part of a concatenation, at its VHDL width
function sized(cx, x) {
  const r = exprV(cx, x);
  if (r.w && (r.w.n != null || x.op === 'binary')) return sizedOf(r);
  return !r.w && x.op === 'binary' && /^([-+*/]|mod|rem|sll|srl)$/.test(x.o) ? cannot('an operation in a concatenation, of a width not known', x) : r;
}
function applyV(cx, e, want) {
  const n = cx.names.get(e.name);
  const args = e.args || [];
  if (n && n.kind !== 'enumlit') {
    if (args.length !== 1) cannot(`'${cx.spell(e.name)}' with ${args.length} indices`, e);
    const R = n.type.k === 'array' ? n.type.elem : { k: 'bit' };
    return typed(cx, { c: `${n.as || outName(cx, e.name)}[${selfV(cx, args[0].named !== undefined ? args[0].value : args[0])}]`, p: ATOM, t: R.k }, R);
  }
  if (cx.funcs.has(e.name)) {
    const d = funcOf(cx, e), F = cx.funcs.get(d);
    return typed(cx, { c: `${d === e.name ? outName(cx, e.name) : funcName(cx, d)}(${args.map((a, i) => givenV(cx, a, F.args?.[i])).join(', ')})`, p: ATOM, t: F.k }, F);
  }
  const a = args.map(x => (x.named !== undefined ? x.value : x));
  switch (e.name) {
    case 'signed': { const x = readAs(exprV(cx, a[0], want), true), r = selfOf(x); return r.S && !x.S ? r : leaf({ c: `$signed(${r.c})`, p: ATOM, t: 'vec' }, r.w, true, r.w ? { V: r.V } : {}); }
    case 'to_unsigned': case 'to_signed': case 'conv_std_logic_vector': {
      const v = intOf(a[0]), w = intOf(a[1]), s = e.name === 'to_signed';
      if (v != null && w != null) {
        const c = v < 0 ? (v === -(2 ** (w - 1)) ? `${w}'sb1${'0'.repeat(w - 1)}` : `-${w}'sd${-v}`) : `${w}'${s ? 's' : ''}d${v}`;
        return leaf({ c, p: c[0] === '-' ? UNARY : ATOM, t: 'vec' }, bits(w), s, { S: s || v < 0 });
      }
      // (its width: a size cast when it is known and not the value's own)
      const x = exprV(cx, a[0]);
      if (!x.w) return cannot(`${e.name}() of a value of a width not known`, e);
      if (w == null) {
        const W = widthTextV(cx, a[1]);
        const r = { ...x, t: 'vec', int: false, w: W, s, low: true, short: false };
        return s ? leaf({ c: `$signed(${x.c})`, p: ATOM, t: 'vec' }, W, true, { V: x.V, low: true }) : r;
      }
      return convertOf(x, bits(w), s);
    }
    case 'conv_unsigned': case 'conv_signed': case 'ext': case 'sxt': {
      // (std_logic_arith's: the value, by its own sign, at another length; a std_logic's 0 or 1)
      if (a.length !== 2) return cannot(`${e.name}() with ${a.length} arguments`, e);
      const v = exprV(cx, a[0]), s = e.name === 'conv_signed', w = intOf(a[1]);
      if (!v.w) return cannot(`${e.name}() of a value of a width not known`, e);
      if (w == null && v.int) return cannot(`${e.name}() of an integer, of a width that is a generic's,`, e);
      const x = e.name === 'ext' || v.t === 'bit' ? readAs(v, false) : e.name === 'sxt' ? readAs(v, true) : v;
      const r = w == null ? resizeOf(x, widthTextV(cx, a[1]), a[0].op === 'ref') : convertOf(x, bits(w), s);
      return s ? r : readAs(r, false);
    }
    case 'resize': {
      const x = exprV(cx, a[0]);
      return x.w ? resizeOf(x, widthTextV(cx, a[1]), a[0].op === 'ref') : cannot('a resize of a value of a width not known', e);
    }
    case 'shift_left': case 'shift_right': {
      const x = exprV(cx, a[0]);
      return binaryOf(e.name === 'shift_left' ? '<<' : x.s ? '>>>' : '>>', x, exprV(cx, a[1]), 'vec');
    }
    // std_logic_arith's, std_logic_unsigned's and std_logic_signed's (#11149): the count unsigned, as Verilog's; a std_logic_vector
    // signed in std_logic_signed
    case 'shl': case 'shr': {
      const pkg = cx.chosen.get(e)?.overload?.pkg;
      if (!pkg) return cannot(`${e.name}() of a type not known`, e);
      const v = exprV(cx, a[0]), x = e.name === 'shr' && pkg === 'ieee.std_logic_signed' ? signed(readAs(v, true)) : v;
      const r = binaryOf(e.name === 'shl' ? '<<' : x.s ? '>>>' : '>>', x, exprV(cx, a[1]), 'vec');
      return x === v ? r : readAs(r, false);
    }
    case 'rising_edge': case 'falling_edge': return cannot(`${e.name}() in this place`, e);
  }
  if (CONV_SAME.has(e.name) && a.length === 1) {
    const r = exprV(cx, a[0], want);
    if (!r.w) return r;
    if (e.name === 'conv_integer' && cx.chosen.get(e)?.overload?.pkg === 'ieee.std_logic_signed') return { ...signed(readAs(r, true)), int: true, nn: false };
    return /integer$/.test(e.name) ? { ...r, int: true, nn: r.s !== true, s: r.s === true } : readAs(r, false);
  }
  return cannot(`the function '${cx.spell(e.name)}' (not declared in this unit)`, e);
}
// a width given to resize or to_unsigned: a number, or its text
const widthTextV = (cx, e) => ({ n: intOf(e), c: intOf(e) != null ? String(intOf(e)) : exprV(cx, e).c });
function aggregateV(cx, e, want) {
  const [first] = e.items;
  const rc = first?.choices?.[0]?.range;
  const others = first?.choices && (first.choices[0] === 'others' || rc);
  if (e.items.length === 1 && others) {
    const R = rc?.of ? typeOfExpr(cx, rc.of) : rc ? { k: 'vec', range: rc } : want;
    const w = widthOf(cx, R);
    const v = exprV(cx, first.value);
    if (!w) return v.c === "1'b0" ? { c: '0', p: ATOM, t: 'vec' } : cannot('an aggregate (others => …) whose width is not known here', e);
    if (w.n != null && v.c === "1'b0") return { c: `${w.n}'d0`, p: ATOM, t: 'vec' };
    return { c: `{${w.c}{${v.c}}}`, p: ATOM, t: 'vec' };
  }
  if (e.items.every(i => !i.choices)) return { c: `{${e.items.map(i => exprV(cx, i.value).c).join(', ')}}`, p: ATOM, t: 'vec' };
  // named choices of single bits (and others, #5853): each bit's value, by its index, of the target's range or, with no
  // others, of the choices' own (unsigned'(0 => ci), a std_logic made a 1-bit vector), the least on the left as
  // the elaborator's ownVector has it (natural's direction, #9727); its literals' runs one literal
  const idx = c => (c.range ? [intOf(c.range.left), intOf(c.range.right)] : [intOf(c), intOf(c)]);
  const named = e.items.flatMap(it => it.choices || []).filter(c => c !== 'others');
  if (named.some(c => idx(c).includes(null))) cannot('an aggregate with named choices that are not constant', e);
  let lo, n, rising = true;
  const w = widthOf(cx, want);
  if (w?.n != null && want.k === 'vec' && intOf(want.range.left) != null && intOf(want.range.right) != null) {
    lo = Math.min(intOf(want.range.left), intOf(want.range.right)); n = w.n;
    rising = intOf(want.range.left) < intOf(want.range.right);
  } else if (!e.items.some(it => !it.choices || it.choices.includes('others'))) {
    const ends = named.flatMap(idx);
    lo = Math.min(...ends); n = Math.max(...ends) - lo + 1;
  } else return cannot('an aggregate with named choices', e);
  const bits = Array(n).fill(null);
  for (const it of e.items) {
    const v = it.value.op === 'lit' && it.value.scalar ? { lit: it.value.bits } : exprV(cx, it.value);
    if (!v.lit && v.t === 'vec') cannot('an aggregate with named choices of values that are not single bits', e);
    for (const c of it.choices || []) {
      if (c === 'others') { for (let i = 0; i < n; i++) if (bits[i] == null) bits[i] = v; continue; }
      const [a, b] = idx(c);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
        if (i < lo || i >= lo + n) cannot('an aggregate with a choice out of its range', e);
        bits[i - lo] = v;
      }
    }
  }
  if (bits.includes(null)) cannot('an aggregate that does not give every bit', e);
  // from the left (the highest index, a rising range's lowest, #9777): a literal per run of literal bits, the others' Verilog
  const parts = [];
  for (const v of rising ? bits : bits.reverse()) {
    if (v.lit && parts.length && parts[parts.length - 1].lit) parts[parts.length - 1].lit += v.lit;
    else parts.push(v.lit ? { lit: v.lit } : v);
  }
  // (a lone bit in no braces: ~x kept to its bit)
  const code = parts.map(v => (v.lit ? bitsLit(v.lit) : parts.length === 1 && v.w ? wrap(alone(v), ATOM) : v.c));
  return { c: code.length === 1 ? code[0] : `{${code.join(', ')}}`, p: ATOM, t: 'vec' };
}
function unaryV(cx, e) {
  return resultAs(cx, e, unary1V(cx, e, operandAs(cx, e, exprV(cx, e.a), 0)));
}
function unary1V(cx, e, a) {
  switch (e.o) {
    case '~': return a.t === 'bool' ? leaf({ c: `!${wrap(a, UNARY)}`, p: UNARY, t: 'bool' }, bits(1), false) : unaryOf('~', a);
    case '-': return unaryOf('-', a);
    case '+': return a;
    case 'abs': return absOf(a);
    case '&': case '|': case '^': return leaf({ c: `${e.o}${wrap(selfOf(a), UNARY)}`, p: UNARY, t: 'bit' }, bits(1), false);
  }
  return cannot(`the operator '${e.o}'`, e);
}
// The least and the greatest value of the integer e, as the elaborator's spanOf has them (#11274): a constant's own (turn: made
// of constants and loops' variables alone, it is one in each turn), else its subtype's, INTEGER's for an operation. end: e is
// an end of a subtype's range, where a generic is of the type it is given, whatever the vectors it gives their width
function spanOf(cx, e, end = false) {
  const INTEGER = { lo: -(2 ** 31), hi: 2 ** 31 - 1 }, k = intOf(e);
  if (k != null) return { lo: k, hi: k, turn: true };
  const n = e.op === 'ref' && cx.names.get(e.name), R = end && n?.given || typeOfExpr(cx, e), turn = eachTurn(cx, e);
  if (n?.kind === 'const' && n.value) return spanOf(cx, n.value, end);
  if (turn && e.op === 'binary' && /^[+-]$/.test(e.o)) {
    const a = spanOf(cx, e.a, end), b = spanOf(cx, e.b, end);
    return e.o === '+' ? { lo: a.lo + b.lo, hi: a.hi + b.hi, turn } : { lo: a.lo - b.hi, hi: a.hi - b.lo, turn };
  }
  if (R?.k !== 'int') return { ...INTEGER, turn };
  if (!R.range || R.busy) return { ...INTEGER, ...(R.nn && { lo: R.min ?? 0 }), turn };
  R.busy = true;   // (a loop's variable of the name of what bounds it, `for n in 0 to N`: any integer)
  const [low, high] = (R.range.dir === 'downto' ? [R.range.right, R.range.left] : [R.range.left, R.range.right]).map(x => spanOf(cx, x, true));
  R.busy = false;
  if (!turn && low.lo < 0 && low.hi >= 0) cannot('an integer whose least value is not known (a generic), compared with a vector,', e);
  return { lo: low.lo, hi: high.hi, turn };
}
const eachTurn = (cx, e) => intOf(e) != null || (e.op === 'binary' ? eachTurn(cx, e.a) && eachTurn(cx, e.b) : e.op === 'unary' ? eachTurn(cx, e.a) : e.op === 'attr'
  || (e.op === 'ref' && /^(const|generic|loop)$/.test(cx.names.get(e.name)?.kind)) || (e.op === 'apply' && !cx.names.has(e.name) && !cx.funcs.has(e.name) && e.args.every(x => eachTurn(cx, x.named !== undefined ? x.value : x))));
const VOPS = { mod: '%', rem: '%', sll: '<<', srl: '>>', sla: '<<<', sra: '>>>' };
// A chain of binary operators (a + b + c …, its left operands nesting as deep as it is long) in a loop (#3375): each
// operator translates its left operand first, so the deepest one's, then each operator up with the one below it
function binaryV(cx, e) {
  const each = arrayCompare(cx, e), side = x => wrap(exprV(cx, x), UNARY);
  if (each) return leaf({ c: `(${each.pairs.map(p => `${side(p.a)} ${each.same ? '==' : '!='} ${side(p.b)}`).join(each.same ? ' && ' : ' || ')})`, p: ATOM, t: 'bool' }, bits(1), false);
  const chain = [e];
  while (chain[chain.length - 1].a?.op === 'binary') chain.push(chain[chain.length - 1].a);
  let a = exprV(cx, chain[chain.length - 1].a);
  for (let i = chain.length - 1; i >= 0; i--) a = resultAs(cx, chain[i], binary1V(cx, chain[i], a));
  return a;
}
// An operand as the declaration its operator is reads it (#9992): a std_logic_vector signed in std_logic_signed; of
// std_logic_arith's, a std_logic 0 or 1 whatever the other's sign, an unsigned beside a signed one bit longer.
function operandAs(cx, e, r, k) {
  const o = cx.chosen.get(e)?.overload;
  if (!r.w) return r;
  if (!o) return cx.byPackage && r.t === 'vec' && !/^(&|\||\^|~|~\^|nand|nor)$/.test(e.o) ? cannot(`an operation whose types are not known ('${VHDL_OP[e.o] || e.o}'), its sign its package's,`, e) : r;
  if (o.predefined || !o.pkg?.startsWith('ieee.')) return o.predefined ? r : cannot(`the operator '${o.name}' (declared in the design)`, e);
  const t = o.params[k], pkg = o.pkg.slice(5);
  if (pkg === 'std_logic_signed' && t.name === 'std_logic_vector') return readAs(r, true);
  // (numeric_std's integer beside an unsigned is a natural)
  if (pkg === 'numeric_std' && r.int && o.params[1 - k]?.name === 'unsigned') return { ...r, nn: true };
  if (!/^std_logic_(arith|signed|unsigned)$/.test(pkg)) return r;
  if (t.kind === 'enum') return { ...r, int: true, nn: true, s: false };
  return t.name === 'unsigned' && o.params.some(p => p.name === 'signed') ? signedMore(r) : r;
}
const VHDL_OP = { '==': '=', '!=': '/=' };
// its result's sign, of the type the operator gives (a std_logic_vector has none)
function resultAs(cx, e, r) {
  const c = cx.chosen.get(e), pkg = c?.overload && !c.overload.predefined && c.overload.pkg;
  return r.w && r.t !== 'bool' && /^ieee\.std_logic_(arith|signed)$/.test(pkg) ? { ...readAs(r, c.base.name === 'signed'), int: false, nn: false } : r;
}
function binary1V(cx, e, a) {
  a = operandAs(cx, e, a, 0);
  let b = operandAs(cx, e, exprV(cx, e.b), 1);
  if (/^([=!]=|[<>]=?)$/.test(e.o) && a.int !== b.int && /^ieee\.std_logic_(arith|signed|unsigned)$/.test(cx.chosen.get(e)?.overload?.pkg)) {
    if (a.int) [b, a] = cutInteger(b, a, spanOf(cx, e.a)); else [a, b] = cutInteger(a, b, spanOf(cx, e.b));
  }
  if (e.o === '*' && a.int !== b.int) { if (a.int) a = factorOf(b, a, spanOf(cx, e.a)); else b = factorOf(a, b, spanOf(cx, e.b)); }
  // x = '1' is x, x = '0' is !x (a std_logic in a condition)
  if ((e.o === '==' || e.o === '!=') && a.t === 'bit' && e.b.op === 'lit' && e.b.scalar && /^[01]$/.test(e.b.bits)) {
    return (e.b.bits === '1') === (e.o === '==') ? { ...a, t: 'bool' } : leaf({ c: `!${wrap(a, UNARY)}`, p: UNARY, t: 'bool' }, bits(1), false);
  }
  if (e.o === 'nand' || e.o === 'nor' || e.o === '~^' && a.t !== 'bool') {
    const o = { nand: '&', nor: '|', '~^': '^' }[e.o];
    return unaryOf('~', binaryOf(o, a, b, a.t));
  }
  if (e.o === 'rol' || e.o === 'ror') return cannot(`the operator ${e.o}`, e);
  const bool = a.t === 'bool' || b.t === 'bool';
  const o = bool && e.o === '&' ? '&&' : bool && e.o === '|' ? '||' : bool && e.o === '~^' ? '==' : VOPS[e.o] || e.o;
  const p = PREC[o];
  if (p == null) return cannot(`the operator '${e.o}'`, e);
  const t = ['==', '!=', '<', '<=', '>', '>=', '&&', '||'].includes(o) ? 'bool' : a.t === 'int' ? b.t : a.t;
  const r = e.o === 'mod' ? modOf(a, b, t, intOf(e.b)) : binaryOf(o, a, b, t);
  return o === '/' || o === '%' ? byInteger(e.o, r, a, b, intOf(a.int ? e.a : e.b)) : r;
}
function attrV(cx, e) {
  const R = e.prefix?.op === 'ref' ? typeOfExpr(cx, e.prefix) : null;
  const range = R?.k === 'vec' || R?.k === 'array' ? R.range : null;
  switch (e.attr) {
    case 'length': { const w = R?.k === 'array' ? widthOf(cx, { k: 'vec', range }) : widthOf(cx, R); if (w) return intLeaf({ c: w.c, p: ATOM, t: 'int' }, { nn: true }); break; }
    case 'left': if (range) return exprV(cx, range.left); break;
    case 'right': if (range) return exprV(cx, range.right); break;
    case 'high': if (range) return exprV(cx, range.dir === 'to' ? range.right : range.left); break;
    case 'low': if (range) return exprV(cx, range.dir === 'to' ? range.left : range.right); break;
  }
  return cannot(`the attribute '${e.attr}`, e);
}
