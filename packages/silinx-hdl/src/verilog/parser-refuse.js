// Silinx - the Verilog parser's refusals of SystemVerilog's verification language (#8034, phase 6, the maintainer's D6):
// randomization, constraints, covergroups, program blocks, mailboxes, semaphores, virtual interfaces and the
// DPI. Silinx simulates and synthesizes SystemVerilog's design constructs; each of these is one error, at its first
// token, that names it and says what to write instead, and the parser goes on after it (an `endprogram`, `endgroup`, or
// the declaration's ';') with no cascade of errors. A class is read here too (#8804, #8664 phase 2: classDecl).

// what each construct is, in the message: "'<word>': <what>, of SystemVerilog's verification language, …"
const WHAT = Object.assign(Object.create(null), {
  program: 'a program block', covergroup: 'a covergroup (functional coverage)',
  rand: 'randomization', randc: 'randomization', constraint: 'a constraint (randomization)', mailbox: 'a mailbox',
  semaphore: 'a semaphore', virtual: 'a virtual interface', import: 'the DPI (a C function called)',
  export: 'the DPI (a function exported to C)',
});
// the words a declaration's type starts with that the lexer reads as names
const TYPE_WORDS = new Set(['bit', 'byte', 'int', 'shortint', 'longint', 'enum', 'struct', 'union', 'string']);
// a block's end, skipped to
const END = Object.assign(Object.create(null), { program: 'endprogram', covergroup: 'endgroup' });
// a class's qualifiers of its items (IEEE 1800-2017 8.3)
const QUALIFIERS = new Set(['static', 'local', 'protected', 'virtual', 'pure', 'extern', 'const', 'rand', 'randc', 'automatic']);

/** The message of a refused construct `word` (written as `shown`: import "DPI-C"). */
export const refusedMessage = (word, shown = word) => `'${shown}': ${WHAT[word]}, of SystemVerilog's verification language, which Silinx does not `
  + 'support: it simulates and synthesizes the design constructs (modules, interfaces, always_ff / always_comb, packages); '
  + 'write a test bench as a module with initial blocks, tasks and $display';

export const refuseMethods = {
  word(v, t = this.tok) { return this.is(v, t) || this.isWord(v, t); },
  /** The verification construct at the current token, if any: its word (a DPI import or export: 'import' / 'export'). */
  verificationWord() {
    for (const w of ['program', 'covergroup', 'constraint']) if (this.word(w)) return w;
    // (rand bit [3:0] x; rand my_t y: a declaration after it; not an instance of a module named rand)
    for (const w of ['rand', 'randc']) if (this.word(w) && (this.peek().t === 'kw' || TYPE_WORDS.has(this.peek().v) || this.typeNames.has(this.peek().v))) return w;
    if (this.word('virtual') && (this.word('interface', this.peek()) || (this.peek().t === 'id' && !this.word('class', this.peek())))) return 'virtual';
    // (mailbox m; mailbox #(int) m = new; semaphore s = new(1))
    for (const w of ['mailbox', 'semaphore']) if (this.isWord(w) && (this.peek().t === 'id' || this.is('#', this.peek()))) return w;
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
    let base = null, baseArgs = null;
    if (this.isWord('extends')) {
      this.next();
      base = this.ident();
      if (this.accept('(')) { baseArgs = this.callArgs(); }
    }
    this.expect(';');
    const cls = { kind: 'class', name, virtual, base, baseArgs, props: [], methods: [], loc };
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
  classItem(cls) {
    if (this.accept(';')) return;
    // (randomization, a constraint, a covergroup: refused as in a module, the declaration after rand read)
    const refused = this.verificationWord();
    if (refused) { this.refuseVerification(refused); if (refused !== 'rand' && refused !== 'randc') return; }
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