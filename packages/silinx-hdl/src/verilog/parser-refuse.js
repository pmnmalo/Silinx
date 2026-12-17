// Silinx - the Verilog parser's refusals of SystemVerilog's verification language (#8034, phase 6, the maintainer's D6):
// randomization, constraints, covergroups, virtual interfaces and the DPI (program blocks: parser.js's module(true),
// mailboxes and semaphores: sv-mailbox.js, since #8814). Silinx simulates and synthesizes SystemVerilog's design
// constructs; each of these is one error, at its first token, that names it and says what to write instead, and the
// parser goes on after it (an `endgroup`, or the declaration's ';') with no cascade of errors. A class is read here
// too (#8804, #8664 phase 2: classDecl), with its constraint blocks (#8821: constraintDecl).

import { Sync } from './parser-defs.js';

// what each construct is, in the message: "'<word>': <what>, of SystemVerilog's verification language, …"
const WHAT = Object.assign(Object.create(null), {
  covergroup: 'a covergroup (functional coverage)',
  virtual: 'a virtual interface', import: 'the DPI (a C function called)',
  export: 'the DPI (a function exported to C)',
});
// the words a declaration's type starts with that the lexer reads as names
const TYPE_WORDS = new Set(['bit', 'byte', 'int', 'shortint', 'longint', 'enum', 'struct', 'union', 'string']);
// a block's end, skipped to
const END = Object.assign(Object.create(null), { covergroup: 'endgroup' });
// a class's qualifiers of its items (IEEE 1800-2017 8.3)
const QUALIFIERS = new Set(['static', 'local', 'protected', 'virtual', 'pure', 'extern', 'const', 'rand', 'randc', 'automatic']);

// (randomization outside a class: where it belongs, #8821)
const CLASS_ONLY = { rand: "declares a class's random property", randc: "declares a class's random-cyclic property", constraint: 'is a constraint block of a class' };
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
    for (const w of ['covergroup', 'constraint']) if (this.word(w)) return w;
    // (rand bit [3:0] x; rand my_t y: a declaration after it; not an instance of a module named rand)
    for (const w of ['rand', 'randc']) if (this.word(w) && (this.peek().t === 'kw' || TYPE_WORDS.has(this.peek().v) || this.typeNames.has(this.peek().v))) return w;
    if (this.word('virtual') && (this.word('interface', this.peek()) || (this.peek().t === 'id' && !this.word('class', this.peek())))) return 'virtual';
    if ((this.word('import') || this.word('export')) && this.peek().t === 'str' && /^DPI/.test(this.peek().v)) return this.tok.v;
    return null;
  },
  /** Refuses the construct `word` at the current token: its error, then the parser past it. */
  refuseVerification(word) {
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
    if (this.accept(':')) this.ident();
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
    for (const w of ['foreach', 'unique', 'disable']) {
      if (!this.isWord(w) && !this.is(w)) continue;
      this.error(`'${w}' in a constraint is not supported: write each value's constraint`);
      // (the item skipped, to its ';' or past its { … }, the block's next item read: null)
      let depth = 0;
      while (this.tok.t !== 'eof') {
        if (this.is('}') && depth === 0) return null;
        const t = this.next();
        if (t.v === '{') depth++;
        else if (t.v === '}' && --depth === 0) return null;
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
    if (!this.is(')')) do {
      this.accept('parameter') || this.accept('localparam');
      const loc = this.loc();
      if (this.isWord('type')) {
        this.next();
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
    if (!this.is(')')) do { args.push(this.isTypeWord() ? { type: this.dataType() } : { expr: this.expr() }); } while (this.accept(','));
    this.expect(')');
    return args;
  },
  classItem(cls) {
    if (this.accept(';')) return;
    // (a constraint block, #8821; rand / randc: a property's qualifiers, below)
    if (this.word('constraint')) { (cls.constraints ??= []).push(this.constraintDecl()); return; }
    // (a covergroup: refused as in a module)
    const refused = this.verificationWord();
    if (refused && refused !== 'rand' && refused !== 'randc') { this.refuseVerification(refused); return; }
    const q = {};
    while (QUALIFIERS.has(this.tok.v) && this.tok.t !== 'op' && !(this.tok.v === 'const' && this.peek().v === '(')) q[this.next().v] = true;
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
    this.netDecl([], decls, true);
    for (const d of decls) if (d.kind === 'signal') cls.props.push(Object.assign(d, { net: 'variable', qual: q }));
  },
};