// Silinx - a VHDL design unit (an entity and its architecture, as core/vhdl/parser.js reads it) written in Verilog
// (#2693), for the Design pane's read-only translation of a VHDL source in a Verilog project (core/translate.js).
// The synthesizable teaching subset: generics, ports, signals, constants, enumerated types (localparams), arrays
// (memories, a constant table filled by an initial block), processes (clocked, with an asynchronous reset,
// combinational, a test bench's with waits), if / case / for / while, concurrent assignments, instances, generates,
// functions with a result, the numeric_std conversions. What has no translation throws Untranslatable (records,
// packages' names, procedures, a wait in a process with a sensitivity list…). Isomorphic ES module.
import { at, atLine, cannot, ifGenerateBranches, indent, intOf, walk } from './translate-util.js';
import { asRange, boundsOf, down, readsBounds, sameBounds } from './translate-bounds.js';
import { liftBlocks } from './util.js';
import { assignedInProcesses, holdInitial, signalsRead } from './translate-reads.js';
import { openInputs } from './translate-open-inputs.js';
import { cutFunctions } from './translate-ver-cut.js';
import { driversOf } from './translate-drivers.js';
import { assignedFirst, loopInteger, startOf, writes } from './translate-starts.js';
import { renameShared } from './translate-blocks.js';
import { mixSigns, selfOf, signed, wasUnsure } from './translate-verilog-width.js';
import { arrayAssigns, arrayNamed, bitsValue, ofBits } from './translate-ver-arrays.js';
import { chosenOf, functionsOf } from './translate-vhdl-types.js';
import { componentOf, unmappedDefaults } from '../packages/silinx-hdl/src/vhdl-components.js';
import { exprText } from './elaborate.js';
import { vhdlTypes } from './vhdl-types-of.js';
import { boundV, BUILTIN_TYPES, declare, declText, exprV, funcName, funcOf, givenV, notNegative, outName, rangeOfExpr, rangeV, resolveType, selfV, timeV, typeBefore, typed, typeDecl, typeOfExpr, typeOfTarget, widthOf, widthOfExpr } from './translate-ver-exprs.js';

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

// every width a module has is a plain number (#12233): the ends of each range in it, in the project's packages it uses and in its instances' ports are
// literals, and nothing is unconstrained. A generic, a constant's name, a loop to one, a function's parameter with no range: not one; nor what is not known.
function plainWidths(mod, packages, moduleNamed) {
  const used = new Set((mod.uses || []).map(u => String(u).toLowerCase())), parts = [mod, ...packages.filter(p => used.has(p.name))];
  let plain = true;
  walk(mod.items, n => { if (n.kind === 'instance') { const m = moduleNamed(n.module); if (m) parts.push(m.params, m.ports); else plain = false; } });
  walk(parts, n => { if (n.unconstrained || n.dir && n.left && n.right && (intOf(n.left) == null || intOf(n.right) == null)) plain = false; });
  return plain;
}

/** One VHDL module (a unit of kind 'module') in Verilog: { text, renamed: [[from, to]], timescale }. spell(name): the
 *  name as the source writes it (the IR has VHDL's names in lower case). design: { sources: [{ path, text }], files:
 *  Map(unit -> its path) }, what the types of its expressions are worked out from; lastArch(entity): the last of its
 *  architectures, its module's in Verilog (#10264; null: not known); moduleNamed(name): an entity's module, or none. */
export function moduleToVerilog(mod, { spell = n => n, packages = [], pragmas = new Map(), design = { sources: [], files: new Map() }, lastArch = () => null, moduleNamed = () => null, namesOf = () => null, signs = false } = {}) {
  at.line = mod.loc?.line ?? null;
  mixSigns(signs && plainWidths(mod, packages, moduleNamed));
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
  const own = [...pkg, ...body, ...cx.extraDecls, ...initialV(cx.inits)], given = idle.flatMap(p => ['', `assign ${outName(cx, p.name)} = ${givenV(cx, p.default, cx.names.get(p.name).type)};`]);
  const { lines, functions } = cutFunctions(cx, [...head, ...indent([...own, '', ...items, ...given]), 'endmodule']);
  lines.splice(head.length, 0, ...indent(functions));
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n'), renamed: cx.renamed, timescale: cx.timescale, unsure: wasUnsure() };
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
      if (R.k === 'array' && first) return [arrayV(cx, outName(cx, d.name), R, first, d, reg)];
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
  return [arrayV(cx, outName(cx, d.name), R, d.value, d)];
}
// the declaration of an array with a value of its own: a memory, filled by the initial block; one of single bits is a vector (#11722)
function arrayV(cx, name, R, v, d, reg = true) {
  if (reg && ofBits(R)) return `reg ${rangeV(cx, R.range)} ${name} = ${bitsValue(cx, R, v, d, e => givenV(cx, e, R.elem))};`;
  if (reg) fillArray(cx, name, R, v, d);   // (what drives a wire gives its value from the start)
  return `${declText(typeDecl(cx, R, reg), name)};`;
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
const setFunc = (cx, f, R) => { cx.funcs.set(f, R); cx.funcs.set(f.name, R); };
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
    (cx.vars ?? cx.extraDecls).push(R.k === 'array' && init ? arrayV(cx, as, R, init, d) : `${declText(typeDecl(cx, R, true), as)}${init ? ` = ${givenV(cx, init, R)}` : ''};`);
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
