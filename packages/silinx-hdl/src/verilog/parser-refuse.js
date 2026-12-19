// Silinx - the Verilog parser's refusals of SystemVerilog's verification language (#8034, phase 6, the maintainer's D6):
// randomization, constraints, virtual interfaces and the DPI (program blocks: parser.js's module(true),
// mailboxes and semaphores: sv-mailbox.js, since #8814). Silinx simulates and synthesizes SystemVerilog's design
// constructs; each of these is one error, at its first token, that names it and says what to write instead, and the
// parser goes on after it (an `endgroup`, or the declaration's ';') with no cascade of errors. A class is read here
// too (#8804, #8664 phase 2: classDecl), with its constraint blocks (#8821: constraintDecl), and a covergroup (#8829:
// covergroupDecl, below).

import { Sync } from './parser-defs.js';

// what each construct is, in the message: "'<word>': <what>, of SystemVerilog's verification language, …"
const WHAT = Object.assign(Object.create(null), {
  // (a DPI other than "DPI-C": SystemC's, "DPI-SC"; Silinx's C functions are imported by "DPI-C", #8852)
  import: 'a SystemC function imported (Silinx imports C functions: import "DPI-C")',
  export: 'a function exported to SystemC (Silinx imports C functions: import "DPI-C")',
});
// the words a declaration's type starts with that the lexer reads as names
const TYPE_WORDS = new Set(['bit', 'byte', 'int', 'shortint', 'longint', 'enum', 'struct', 'union', 'string']);
// a block's end, skipped to
const END = Object.assign(Object.create(null), {});
// a class's qualifiers of its items (IEEE 1800-2017 8.3)
const QUALIFIERS = new Set(['static', 'local', 'protected', 'virtual', 'pure', 'extern', 'const', 'rand', 'randc', 'automatic']);

// (randomization outside a class: where it belongs, #8821)
const CLASS_ONLY = { __proto__: null, rand: "declares a class's random property", randc: "declares a class's random-cyclic property", constraint: 'is a constraint block of a class' };
/** The message of a refused construct `word` (written as `shown`: import "DPI-C"). */
export const refusedMessage = (word, shown = word) => CLASS_ONLY[word]
  ? `'${shown}' ${CLASS_ONLY[word]}: declare it in a class, whose randomize() gives its random properties values`
  : `'${shown}': ${WHAT[word]}, of SystemVerilog's verification language, which Silinx does not `
  + 'support: it simulates and synthesizes the design constructs (modules, interfaces, always_ff / always_comb, packages); '
  + 'write a test bench as a module with initial blocks, tasks and $display';

export const refuseMethods = {
  word(v, t = this.tok) { return this.is(v, t) || this.isWord(v, t); },
  /** The verification construct at the current token, if any: its word (a DPI import or export: 'import' / 'export'). */
  verificationWord() {
    if (this.word('constraint')) return 'constraint';
    // (rand bit [3:0] x; rand my_t y: a declaration after it; not an instance of a module named rand)
    for (const w of ['rand', 'randc']) if (this.word(w) && (this.peek().t === 'kw' || TYPE_WORDS.has(this.peek().v) || this.typeNames.has(this.peek().v))) return w;
    // (a virtual interface's type, the flattener's: virtual interface bus_if (…), #8836; else a name no interface has)
    if (this.word('virtual') && !this.isVirtualType() && (this.word('interface', this.peek()) || (this.peek().t === 'id' && !this.word('class', this.peek()) && !QUALIFIERS.has(this.peek().v)))) return 'virtual';
    if ((this.word('import') || this.word('export')) && this.peek().t === 'str' && /^DPI/.test(this.peek().v)) return this.tok.v;
    return null;
  },
  /** At `import "DPI-C"`: a C function imported (#8852). */
  isDpiImport() { return (this.word('import') || this.word('export')) && this.peek().t === 'str' && /^DPI(-C)?$/.test(this.peek().v); },
  /**
   * `import "DPI-C" [context|pure] [c_name =] function type name(args);` (#8852, IEEE 1800-2017 35.5): a function whose
   * body calls the C function, `return $__dpi("c_name", args…)` (a void one's, a task's: the call alone), run by the
   * simulation's DPI (its option dpi: the project's C, core/sv-dpi-c.js); { kind: 'function' | 'task', …, dpi: { cname,
   * prop } }, or null. `export "DPI-C" [c_name =] function name;`: the function C may call, in the file's list of exports
   * (this.dpiExports), which every import of the file holds (part 2: its call reads it once the file is read); null.
   */
  dpiImport() {
    const loc = this.loc(), tok = this.tok, exports = (this.dpiExports ??= []);
    this.svUse(`${tok.v} "DPI-C"`, tok);
    const skip = () => { while (this.tok.t !== 'eof' && !this.is(';')) this.next(); this.next(); return null; };
    const exported = this.word('export');
    this.next(); this.next();
    const prop = !exported && (this.word('context') || this.word('pure')) ? this.next().v : null;
    let cname = null;
    if (this.tok.t === 'id' && this.is('=', this.peek())) { cname = this.ident(); this.next(); }
    const kind = this.isAny('function', 'task') ? this.next().v : null;
    if (!kind) { this.error(`expected 'function' or 'task' after ${tok.v} "DPI-C" but found '${this.tok.v || this.tok.t}'`); return skip(); }
    if (exported) {
      if (kind === 'task') { this.error('an exported task (export "DPI-C" task) is not supported: C calls SystemVerilog functions (a task may wait, a C function cannot)', tok); return skip(); }
      const name = this.ident();
      exports.push({ name, cname: cname ?? name, loc });
      this.expect(';');
      return null;
    }
    const fn = this.funcBody(loc, kind, true, true);
    const call = {
      op: 'call', name: '$__dpi', dpiExports: exports, dpiTask: kind === 'task',
      args: [{ op: 'str', value: cname ?? fn.name }, ...fn.params.map(p => ({ op: 'ref', name: p.name, dpiDir: p.dir }))],
    };
    fn.body = fn.returnType ? [{ kind: 'return', value: call, loc }] : [{ kind: 'call', name: '$__dpi', args: call.args, dpiExports: exports, dpiTask: call.dpiTask, loc }];
    return Object.assign(fn, { dpi: { cname: cname ?? fn.name, prop } });
  },
  /** At `virtual interface bus_if[.mp] (`: a virtual interface's type, as the interfaces' flattening writes it (#8836). */
  isVirtualType(t = 0) {
    if (!this.word('virtual', this.peek(t)) || !this.word('interface', this.peek(t + 1)) || this.peek(t + 2).t !== 'id') return false;
    const k = this.is('.', this.peek(t + 3)) ? t + 5 : t + 3;
    return this.is('(', this.peek(k));
  },
  /** A virtual interface's type: { kind: 'vif', name, modport, sigs: [{ name, dir, type }] } (#8836). */
  virtualType() {
    const loc = this.loc(), vt = this.tok;
    this.next(); this.next();
    const name = this.ident(), modport = this.accept('.') ? this.ident() : null, sigs = [], clockings = [];
    this.expect('(');
    if (!this.is(')')) do {
      // (its clocking blocks: clocking cb (input a, output b), part 3)
      if (this.word('clocking')) {
        this.next();
        const cb = { name: this.ident(), vars: [] };
        this.expect('(');
        if (!this.is(')')) do cb.vars.push({ dir: this.next().v, name: this.ident(), ...(this.accept('=') ? { sig: this.ident() } : {}) }); while (this.accept(','));
        this.expect(')');
        clockings.push(cb);
        continue;
      }
      const dir = this.isAny('input', 'output', 'inout') ? this.next().v : null;
      const plain = !!(this.accept('logic') || this.accept('wire') || this.accept('reg'));
      const type = plain && this.tok.t === 'id' && [',', ')', '['].includes(this.peek().v) ? { kind: 'logic', range: null, signed: false } : this.dataType();
      sigs.push({ name: this.ident(), dir, type, ...(this.is('[') ? { dims: this.unpackedDims() } : {}) });
    } while (this.accept(','));
    this.expect(')');
    this.svUse('virtual interface', vt);
    return { kind: 'vif', name, modport, sigs, clockings, loc };
  },
  /** At a clocking block: `clocking`, `default clocking`, `global clocking` (#8836). */
  isClocking() {
    return (this.word('clocking') && this.peek().t !== 'op') || ((this.word('default') || this.word('global')) && this.word('clocking', this.peek()));
  },
  /**
   * A clocking block (#8836 part 2; IEEE 1800-2017 14): `[default] clocking [cb] @(event); [default input #1step
   * [output #s];] input a, b; output #s c; … endclocking [: cb]`, or `default clocking cb;`: { kind: 'clocking', name,
   * events, isDefault, signals: [{ dir, name, skew, loc }], defaults: { input, output }, loc } (a skew: { step } or
   * { amount }, an expression), or { kind: 'clocking', ref, isDefault: true, loc }.
   */
  clockingDecl() {
    const loc = this.loc(), first = this.tok;
    this.svUse('clocking', first);
    if (this.word('global')) this.error('a global clocking block is not supported yet: declare a clocking block (clocking cb @(posedge clk); … endclocking)');
    const isDefault = this.word('default') || this.word('global');
    if (isDefault) this.next();
    this.next();
    const name = this.tok.t === 'id' ? this.ident() : null;
    if (isDefault && name && this.accept(';')) return { kind: 'clocking', ref: name, isDefault: true, loc };
    this.expect('@');
    const events = this.eventList();
    this.expect(';');
    const signals = [], defaults = {};
    const skew = () => {
      if (this.word('posedge') || this.word('negedge') || this.word('edge')) { this.error(`a clocking block's edge skew (${this.tok.v}) is not supported yet: give a delay (#2) or none`); this.next(); }
      if (!this.accept('#')) return null;
      if (this.tok.t === 'int' && this.tok.v === '1' && this.word('step', this.peek())) { this.next(); this.next(); return { step: true }; }
      return { amount: this.delayValue() };
    };
    while (this.tok.t !== 'eof' && !this.word('endclocking')) {
      if (this.accept('default')) {
        while (this.isAny('input', 'output')) { const d = this.next().v; defaults[d] = skew() ?? defaults[d]; }
        this.expect(';');
        continue;
      }
      if (!this.isAny('input', 'output', 'inout')) { this.error(`'${this.tok.v}' in a clocking block: it holds its signals (input, output, inout) and their default skews`); this.sync(); continue; }
      const dir = this.next().v, sk = skew();
      // (input #1 output #2 a: both)
      const osk = dir === 'input' && this.is('output') ? (this.next(), skew()) : undefined;
      do {
        // (name = a signal: the interfaces' flattening names theirs so, part 3)
        const n = this.tok, sname = this.ident(), expr = this.accept('=') ? this.expr() : null;
        signals.push({ dir: osk !== undefined ? 'inout' : dir, name: sname, skew: sk, ...(osk !== undefined ? { oskew: osk } : {}), ...(expr ? { expr } : {}), loc: this.loc(n) });
      } while (this.accept(','));
      this.expect(';');
    }
    if (!this.word('endclocking')) this.error("expected 'endclocking'", first);
    this.next();
    if (this.accept(':')) this.next();
    return { kind: 'clocking', name, events, isDefault, signals, defaults, loc };
  },
  /** ##n [statement]: the default clocking block's n cycles (#8836). */
  cycleDelay() {
    const loc = this.loc();
    this.svUse('##', this.tok);
    this.next(); this.next();
    let n;
    if (this.accept('(')) { n = this.expr(); this.expect(')'); } else n = this.primary();
    return { kind: 'cycles', n, stmt: this.is(';') ? (this.next(), null) : this.stmt(), loc };
  },
  /** Refuses the construct `word` at the current token: its error, then the parser past it. */
  refuseVerification(word) {
    // (virtual foo with no interface foo: its name said)
    if (word === 'virtual') {
      const n = this.word('interface', this.peek()) ? this.peek(2) : this.peek();
      this.error(`'${n.v}' is not an interface: a virtual interface names one (interface ${n.v} … endinterface)`);
      while (this.tok.t !== 'eof' && !this.is(';')) this.next();
      this.next();
      return;
    }
    this.error(refusedMessage(word, word === 'import' || word === 'export' ? `${word} "${this.peek().v}"` : word));
    if (word === 'rand' || word === 'randc') { this.next(); return; }   // (the declaration after it read as it is)
    const end = END[word];
    if (end) {
      while (this.tok.t !== 'eof' && !this.word(end)) this.next();
      this.next();
      if (this.accept(':')) this.next();   // (endclass : C)
      return;
    }
    if (word === 'constraint') {   // constraint c { … }
      let depth = 0;
      while (this.tok.t !== 'eof') {
        const t = this.next();
        if (t.v === '{') depth++;
        else if (t.v === '}' && --depth <= 0) return;
      }
      return;
    }
    this.sync();
  },
  /**
   * A class (#8804, #8664 phase 2; IEEE 1800-2017 8): `[virtual] class C [extends B [(args)]]; items endclass [: C]`, its
   * name a type from its declaration on. Its items: properties (variable declarations), methods (functions and tasks,
   * automatic; the constructor `function new`), each with its qualifiers ({ static, local, … }: true).
   * { kind: 'class', name, virtual, base, baseArgs, props: [signal declarations], methods: [function declarations] }
   */
  classDecl() {
    const loc = this.loc();
    this.svUse('class');
    const virtual = !!(this.word('virtual') && this.next());
    this.next();
    const name = this.ident();
    this.typeNames.add(name);
    const params = this.classParamDecls();
    let base = null, baseArgs = null, baseParams = null;
    if (this.isWord('extends')) {
      this.next();
      base = this.ident();
      if (this.is('::') && this.peek().t === 'id') { this.next(); base += `::${this.ident()}`; }   // (p::C: a package's class, #9088)
      baseParams = this.classParams();
      if (this.accept('(')) { baseArgs = this.callArgs(); }
    }
    this.expect(';');
    const cls = { kind: 'class', name, virtual, base, baseArgs, props: [], methods: [], loc, ...(params ? { params } : {}), ...(baseParams ? { baseParams } : {}) };
    const outerAuto = this.autoScope;
    this.autoScope = true;
    try {
      while (!this.word('endclass') && this.tok.t !== 'eof') {
        const i0 = this.i;
        try { this.classItem(cls); } catch (e) { if (!(e instanceof Sync)) throw e; this.sync(); }
        if (this.i === i0) { this.error(`unexpected '${this.tok.v}' in class '${name}'`); this.next(); }
      }
    } finally { this.autoScope = outerAuto; }
    if (this.word('endclass')) this.next(); else this.error(`expected 'endclass' but found end of file`);
    this.endLabel(cls.name);
    return cls;
  },
  /**
   * A class's constraint block (#8821, IEEE 1800-2017 18.5): `constraint c { items }`, { name, items, loc }. Its items
   * ({ k, loc }): { k: 'expr', e } a condition; { k: 'impl', c, body } c -> body; { k: 'if', c, then, else };
   * { k: 'dist', e, items: [{ lo, hi, w, each }] } (each: :=, else :/); { k: 'before', first, then } (names).
   */
  constraintDecl() {
    const loc = this.loc();
    this.svUse('constraint');
    this.next();
    const name = this.ident();
    return { name, items: this.constraintBlock(), loc };
  },
  // a constraint block's items, from its '{' to its '}' read
  constraintBlock() {
    this.expect('{');
    const items = [];
    while (!this.is('}') && this.tok.t !== 'eof') { const it = this.constraintItem(); if (it) items.push(it); }
    this.expect('}');
    return items;
  },
  // `{ items }` or one item (after -> or if)
  constraintSet() { return this.is('{') ? this.constraintBlock() : [this.constraintItem()].filter(Boolean); },
  constraintItem() {
    const loc = this.loc();
    if (this.isWord('solve')) {
      this.next();
      const names = () => { const ns = []; do ns.push(this.ident()); while (this.accept(',')); return ns; };
      const first = names();
      if (!this.isWord('before')) { this.error("expected 'before' in solve … before …"); throw new Sync(); }
      this.next();
      const then = names();
      this.expect(';');
      return { k: 'before', first, then, loc };
    }
    if (this.is('if')) {
      this.next(); this.expect('(');
      const c = this.expr(); this.expect(')');
      const then = this.constraintSet(), els = this.accept('else') ? this.constraintSet() : [];
      return { k: 'if', c, then, else: els, loc };
    }
    // (soft e;: met when it can be, IEEE 1800-2017 18.5.14, #8821)
    if (this.isWord('soft')) {
      this.next();
      const e = this.expr();
      this.expect(';');
      return { k: 'expr', e, soft: true, loc };
    }
    // (foreach (a[i]) { … }: its items for each of the array's elements, IEEE 1800-2017 18.5.8, #8665)
    if (this.isWord('foreach')) {
      this.next(); this.expect('(');
      const name = this.hierName(), path = this.hierPath, vars = [];
      this.expect('[');
      do vars.push(this.tok.t === 'id' ? this.ident() : null); while (this.accept(','));
      this.expect(']'); this.expect(')');
      return { k: 'foreach', arr: path ? { op: 'ref', name, path } : { op: 'ref', name }, vars, body: this.constraintSet(), loc };
    }
    for (const w of ['unique', 'disable']) {
      if (!this.isWord(w) && !this.is(w)) continue;
      this.error(`'${w}' in a constraint is not supported: write each value's constraint`);
      // (the item skipped, to its ';' or past its { … }, the block's next item read: null)
      let depth = 0;
      while (this.tok.t !== 'eof') {
        if (this.is('}') && depth === 0) return null;
        const t = this.next();
        if (t.v === '{') depth++;
        else if (t.v === '}' && --depth === 0) return (this.accept(';'), null);   // (unique { a, b };: its ';' too)
        else if (t.v === ';' && depth === 0) return null;
      }
      return null;
    }
    const e = this.expr();
    if (this.accept('->')) return { k: 'impl', c: e, body: this.constraintSet(), loc };
    if (this.isWord('dist')) {
      this.next(); this.expect('{');
      const items = [];
      do {
        // (:= and :/, each two tokens)
        const r = this.insideItem(), each = this.is(':') && this.is('=', this.peek());
        if (!each && !(this.is(':') && this.is('/', this.peek()))) { this.error("expected ':=' or ':/' after a dist's value"); throw new Sync(); }
        this.next(); this.next();
        items.push({ lo: r.range ? r.range[0] : r, hi: r.range ? r.range[1] : r, w: this.expr(), each });
      } while (this.accept(','));
      this.expect('}'); this.expect(';');
      return { k: 'dist', e, items, loc };
    }
    this.expect(';');
    return { k: 'expr', e, loc };
  },
  // a parameterized class's parameters, #(int N = 4, type T = int) (IEEE 1800-2017 8.25), or null
  classParamDecls() {
    if (!this.accept('#')) return null;
    this.expect('(');
    const params = [];
    // (a name alone after a type parameter is one too, #(type S = c, V = v #(S)), as it is after a value parameter a
    // value, IEEE 1800-2017 6.20.1, #8665)
    const bare = () => this.tok.t === 'id' && ['=', ',', ')'].some(o => this.is(o, this.peek()));
    if (!this.is(')')) do {
      this.accept('parameter') || this.accept('localparam');
      const loc = this.loc();
      if (this.isWord('type') || (params.at(-1)?.isType && bare())) {
        if (this.isWord('type')) this.next();
        const name = this.ident();
        this.typeNames.add(name);
        params.push({ name, isType: true, default: this.accept('=') ? this.dataType() : null, loc });
        continue;
      }
      const { type } = this.paramType();
      const name = this.ident();
      params.push({ name, type, default: this.accept('=') ? this.expr() : null, loc });
    } while (this.accept(','));
    this.expect(')');
    return params;
  },
  // a parameterized class's specialization's values and types, C #(8, int), or null
  classParams() {
    if (!(this.is('#') && this.is('(', this.peek()))) return null;
    this.next(); this.next();
    const args = [];
    if (!this.is(')')) do { args.push(this.isTypeWord() || this.isVirtualType() ? { type: this.dataType() } : { expr: this.expr() }); } while (this.accept(','));
    this.expect(')');
    return args;
  },
  classItem(cls) {
    if (this.accept(';')) return;
    // (a constraint block, #8821; rand / randc: a property's qualifiers, below)
    if (this.word('constraint')) { (cls.constraints ??= []).push(this.constraintDecl()); return; }
    // (a covergroup in a class, #8829 part 3b: its type C::cg, a property cg of the class's objects, made by cg = new in
    // its methods; its coverpoints read the object's properties; sampled by cg.sample())
    if (this.word('covergroup')) {
      const tok = this.tok, { cls: cg, proc } = this.covergroupDecl();
      this.typeNames.delete(cg.name);   // (its name the property's, not a type's)
      if (proc) this.error("a class's covergroup sampled at an event is not supported yet: call its sample()", tok);
      (cls.covergroups ??= []).push(cg);
      return;
    }
    // (a class's localparam / parameter: a constant of its scope, C::P outside, IEEE 1800-2017 8.25, #8665)
    if (this.isAny('parameter', 'localparam')) {
      const loc = this.loc(); this.next();
      const { type } = this.paramType();
      do { const name = this.ident(); this.expect('='); (cls.typedefs ??= []).push({ kind: 'const', name, type, value: this.expr(), loc }); } while (this.accept(','));
      this.expect(';');
      return;
    }
    // (a typedef in a class, IEEE 1800-2017 8.4: its type, C::t outside, #8665)
    if (this.isWord('typedef')) { const decls = []; this.typedef(decls); (cls.typedefs ??= []).push(...decls); return; }
    const refused = this.verificationWord();
    if (refused && refused !== 'rand' && refused !== 'randc') { this.refuseVerification(refused); return; }
    const q = {};
    while (QUALIFIERS.has(this.tok.v) && this.tok.t !== 'op' && !(this.tok.v === 'const' && this.peek().v === '(') && !this.isVirtualType()) q[this.next().v] = true;
    const ql = this.loc();
    if (this.is('function') || this.is('task')) {
      const kind = this.next().v;
      this.accept('automatic');
      const fn = this.funcBody(ql, kind, true, !!(q.pure || q.extern));   // (a prototype: its body C::m outside, 8.24)
      if (fn.name === 'new') { fn.returnType = null; delete fn.retVar; fn.kind = 'function'; fn.ctor = true; }
      cls.methods.push(Object.assign(fn, { qual: q }));
      return;
    }
    const decls = [];
    // (event e;: an event of each object's, #8665: UVM's uvm_event)
    if (this.is('event')) { this.eventDecls(decls); decls.forEach(d => { d.init = null; }); } else this.netDecl([], decls, true);
    for (const d of decls) if (d.kind === 'signal') cls.props.push(Object.assign(d, { net: 'variable', qual: q }));
  },
};

// ===================================================================== covergroups
// SystemVerilog's covergroups read (#8829, #8664 phase 5; IEEE 1800-2017 19): `covergroup cg [@(event) | with function
// sample(args)]; … endgroup` in a module, a program or a package, its coverpoints, their bins, its crosses (their
// bins selected by binsof, part 2) and its options. A
// covergroup is read as a class (its type: handles, new, methods) with a `sample` method whose body is one statement,
// `cgsample`, that counts its bins (sv-cover.js); its sampling event, as a process of the module, `always @(event)`,
// whose `cgtick` samples the covergroup's instances. Transition bins, wildcard bins and a covergroup's
// arguments are refused for now, each one error at its line, the rest of the covergroup read. (Here rather than in a
// module of its own: the parser is loaded as the app starts, #8829.)

const BIN_KINDS = new Set(['bins', 'ignore_bins', 'illegal_bins']);

/** Parser's methods of the covergroups, assigned to its prototype by parser.js. */
export const coverMethods = {
  /** A covergroup: { cls, proc, tok }, cls its class (kind 'class', with `cover`), proc its sampling process or null,
   *  tok its first token (for a message at its line). */
  covergroupDecl() {
    const loc = this.loc(), tok = this.tok;
    this.svUse('covergroup');
    this.next();
    let name, args = null;
    if (this.is('(', this.peek())) {
      // (its arguments, new(…)'s, part 3b: input ones; a ref one refused)
      let depth = 0, k = 1, ref = null;
      for (let t = this.peek(k); t.t !== 'eof'; t = this.peek(++k)) {
        if (this.is('(', t)) depth++;   // (the operators: not a string ")", #8893)
        else if (this.is(')', t) && --depth === 0) break;
        else if (this.isWord('ref', t)) ref ??= t;
      }
      if (ref) {
        this.error("a covergroup's ref arguments are not supported yet: pass the value (an input argument), or name the variable in the covergroup", ref);
        name = this.ident();
        while (k-- > 1) this.next();
        this.next();
        args = [];
      } else {
        const h = this.funcBody(loc, 'task', true, 'header');
        name = h.name;
        args = h.params;
      }
    } else name = this.ident();
    this.typeNames.add(name);
    let event = null, sample = null;
    if (this.is('@')) {
      this.next();
      if (this.is('@')) { this.error('a covergroup sampled at a block event (@@) is not supported: give it a signal\'s event'); this.next(); }
      event = this.eventList();
      this.expect(';');
    } else if (this.word('with')) {
      this.next();
      if (!this.is('function')) { this.error("expected 'function sample(…)' after 'with'"); throw new Sync(); }
      this.next();
      sample = this.funcBody(this.loc(), 'function', true, true);   // (its header alone, ';' read)
      if (sample.name !== 'sample') this.error(`a covergroup's function is sample(…), not ${sample.name}(…)`);
    } else this.expect(';');
    const cover = { points: [], options: [], event: !!event, args, loc };
    while (!this.word('endgroup') && this.tok.t !== 'eof') {
      const i0 = this.i;
      try { this.coverItem(cover); } catch (e) { if (!(e instanceof Sync)) throw e; this.syncCover(); }
      if (this.i === i0) this.next();
    }
    if (this.word('endgroup')) { this.next(); if (this.accept(':')) this.ident(); } else this.error("expected 'endgroup'");
    const method = { kind: 'function', name: 'sample', params: sample?.params ?? [], returnType: null, decls: [], body: [{ kind: 'cgsample', loc }], loc, automatic: true, retVar: 'sample', qual: {} };
    // (its arguments: properties of its objects, set by its constructor, read by its coverpoints and its bins)
    const props = (args ?? []).map(a => ({ name: a.name, type: a.type, init: null, qual: {}, loc }));
    const ctor = args && { kind: 'function', name: 'new', params: args, returnType: null, decls: [], loc, automatic: true, ctor: true, qual: {},
      body: args.map(a => ({ kind: 'assign', target: { op: 'ref', name: `this.${a.name}` }, value: { op: 'ref', name: a.name }, nonblocking: false, delay: null, loc })) };
    const cls = { kind: 'class', name, virtual: false, base: null, baseArgs: null, props, methods: ctor ? [method, ctor] : [method], cover, loc };
    const proc = event ? { kind: 'process', label: `${name}_sample`, sens: event, initial: false, decls: [], body: [{ kind: 'cgtick', name, loc }], loc } : null;
    return { cls, proc, tok };
  },

  // an item of a covergroup: an option, a coverpoint (labelled or not), a cross
  coverItem(cover) {
    if (this.accept(';')) return;
    const loc = this.loc();
    if ((this.word('option') || this.word('type_option')) && this.is('.', this.peek())) { cover.options.push(this.coverOption()); return; }
    let label = null;
    if (this.tok.t === 'id' && this.is(':', this.peek())) { label = this.ident(); this.next(); }
    if (this.word('cross')) { cover.points.push(this.crossItem(label, loc)); return; }
    if (!this.word('coverpoint')) { this.error(`expected 'coverpoint', 'cross' or 'option' in a covergroup but found '${this.tok.v || this.tok.t}'`); throw new Sync(); }
    this.next();
    const e = this.expr();
    const iff = this.coverIff();
    const point = { name: label, e, iff, bins: [], options: [], loc };
    if (this.accept('{')) {
      while (!this.is('}') && this.tok.t !== 'eof') {
        const j0 = this.i;
        try { this.binsItem(point); } catch (x) { if (!(x instanceof Sync)) throw x; this.syncCover(true); }
        if (this.i === j0) this.next();
      }
      this.expect('}');
    } else this.expect(';');
    cover.points.push(point);
  },

  // cross a, b [, …] [iff (c)] ; | { bins / ignore_bins / illegal_bins name = select [iff (c)]; option.x = v; }
  // (#8829 part 2): { name, cross: [{ name, loc }], iff, bins: [{ kind, name, sel, iff, loc }], options, loc }
  crossItem(name, loc) {
    this.next();
    const items = [];
    do { const at = this.loc(); items.push({ name: this.ident(), loc: at }); } while (this.accept(','));
    const iff = this.coverIff();
    const x = { name, cross: items, iff, bins: [], options: [], loc };
    if (this.accept('{')) {
      while (!this.is('}') && this.tok.t !== 'eof') {
        const j0 = this.i;
        try { this.crossBin(x); } catch (e) { if (!(e instanceof Sync)) throw e; this.syncCover(true); }
        if (this.i === j0) this.next();
      }
      this.expect('}');
    } else this.expect(';');
    return x;
  },

  // an item of a cross's body
  crossBin(x) {
    if (this.accept(';')) return;
    const loc = this.loc();
    if ((this.word('option') || this.word('type_option')) && this.is('.', this.peek())) { x.options.push(this.coverOption()); return; }
    if (this.word('function')) { this.error("a cross's functions are not supported: select its bins with binsof"); throw new Sync(); }
    if (!BIN_KINDS.has(this.tok.v)) { this.error(`expected bins, ignore_bins or illegal_bins but found '${this.tok.v || this.tok.t}'`); throw new Sync(); }
    const kind = this.next().v.replace('_bins', '');
    const name = this.ident();
    if (this.is('[')) { this.error('an array of cross bins is not supported: one bin per select'); throw new Sync(); }
    this.expect('=');
    const sel = this.selectOr();
    if (this.word('with') || this.word('matches')) { this.error(`a cross bins' ${this.tok.v} is not supported: select its bins with binsof … intersect`); throw new Sync(); }
    const iff = this.coverIff();
    this.expect(';');
    x.bins.push({ kind, name, sel, iff, loc });
  },

  // a select expression (IEEE 1800-2017 19.6.1): binsof(p[.b]) [intersect { values }], !, &&, ||, ( … )
  selectOr() {
    let a = this.selectAnd();
    while (this.accept('||')) a = { op: '||', a, b: this.selectAnd() };
    return a;
  },
  selectAnd() {
    let a = this.selectUnary();
    while (this.accept('&&')) a = { op: '&&', a, b: this.selectUnary() };
    return a;
  },
  selectUnary() {
    const loc = this.loc();
    if (this.accept('!')) return { op: '!', a: this.selectUnary(), loc };
    if (this.accept('(')) { const e = this.selectOr(); this.expect(')'); return e; }
    if (!this.word('binsof')) { this.error(`expected binsof(…) in a cross's bins but found '${this.tok.v || this.tok.t}'`); throw new Sync(); }
    this.next();
    this.expect('(');
    const point = this.ident();
    const bin = this.accept('.') ? this.ident() : null;
    this.expect(')');
    let values = null;
    if (this.word('intersect')) {
      this.next();
      this.expect('{');
      values = [];
      if (!this.is('}')) do { values.push(this.insideItem()); } while (this.accept(','));
      this.expect('}');
    }
    return { op: 'binsof', point, bin, values, loc };
  },

  // option.name = value; / type_option.name = value;
  coverOption() {
    const loc = this.loc(), type = this.next().v === 'type_option';
    this.expect('.');
    const name = this.ident();
    this.expect('=');
    const value = this.expr();
    this.expect(';');
    return { name, value, type, loc };
  },

  // iff (c), or null
  coverIff() {
    if (!this.word('iff')) return null;
    this.next();
    this.expect('(');
    const c = this.expr();
    this.expect(')');
    return c;
  },

  // [wildcard] bins | ignore_bins | illegal_bins name [[N] | []] = { values } | default [iff (c)];  option.x = v;
  binsItem(point) {
    if (this.accept(';')) return;
    const loc = this.loc();
    if ((this.word('option') || this.word('type_option')) && this.is('.', this.peek())) { point.options.push(this.coverOption()); return; }
    const wildcard = !!(this.word('wildcard') && this.next());
    if (!BIN_KINDS.has(this.tok.v)) { this.error(`expected bins, ignore_bins or illegal_bins but found '${this.tok.v || this.tok.t}'`); throw new Sync(); }
    const kind = this.next().v.replace('_bins', '');
    const name = this.ident();
    let array = null;
    if (this.accept('[')) { array = this.is(']') ? true : this.expr(); this.expect(']'); }
    this.expect('=');
    let values = null, dflt = false, trans = null;
    if (this.word('default')) {
      this.next();
      if (this.word('sequence')) { this.error('default sequence bins are not supported'); throw new Sync(); }
      dflt = true;
    } else if (this.is('(')) {
      // (transitions: (a => b …), (c => d …), part 3)
      trans = [];
      do { trans.push(this.transSequence()); } while (this.accept(','));
    } else {
      this.expect('{');
      values = [];
      if (!this.is('}')) do { values.push(this.insideItem()); } while (this.accept(','));
      this.expect('}');
    }
    if (this.word('with')) { this.error("a bins' with (…) filter is not supported: list the values"); throw new Sync(); }
    const iff = this.coverIff();
    this.expect(';');
    point.bins.push({ kind, name, array, values, trans, wildcard, default: dflt, iff, loc });
  },

  // ( set [[* n[:m]]] => set … ): [{ values, rep: [n, m] | null }] (IEEE 1800-2017 19.5.2)
  transSequence() {
    this.expect('(');
    const steps = [];
    do {
      const values = [];
      do {
        // (a name before [* …], [-> …] or [= …]: the name, its repetition read below, not a bit select)
        const rep = this.tok.t === 'id' && this.is('[', this.peek()) && ['*', '->', '='].some(v => this.is(v, this.peek(2)));
        values.push(rep ? { op: 'ref', name: this.ident() } : this.insideItem());
      } while (this.accept(','));
      let rep = null;
      if (this.is('[')) {
        this.next();
        if (this.is('->') || this.is('=')) { this.error(`a transition's [${this.tok.v} …] repetition is not supported: write [* n] (consecutive)`); throw new Sync(); }
        this.expect('*');
        const n = this.expr();
        rep = [n, this.accept(':') ? this.expr() : n];
        this.expect(']');
      }
      steps.push({ values, rep });
    } while (this.acceptArrow());
    this.expect(')');
    return steps;
  },
  // `=>` (read as '=' then '>' outside a property)
  acceptArrow() {
    if (this.accept('=>')) return true;
    if (!(this.is('=') && this.is('>', this.peek()))) return false;
    this.next();
    this.next();
    return true;
  },

  // after an error: past the item's ';' (or its { … }), not past the covergroup's end (inBlock: nor its '}')
  syncCover(inBlock = false) {
    let depth = 0;
    while (this.tok.t !== 'eof' && !this.word('endgroup')) {
      if (this.is('}') && depth === 0) { if (!inBlock) this.next(); return; }
      const t = this.next();
      if (t.v === '{') depth++;
      else if (t.v === '}' && --depth === 0) return;
      else if (t.v === ';' && depth === 0) return;
    }
  },
};
