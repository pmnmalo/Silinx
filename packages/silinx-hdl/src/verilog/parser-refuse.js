// Silinx - the Verilog parser's refusals of SystemVerilog's verification language (#8034, phase 6, the maintainer's D6):
// classes, randomization, constraints, covergroups, program blocks, mailboxes, semaphores, virtual interfaces and the
// DPI. Silinx simulates and synthesizes SystemVerilog's design constructs; each of these is one error, at its first
// token, that names it and says what to write instead, and the parser goes on after it (an `endclass`, `endprogram`,
// `endgroup`, or the declaration's ';') with no cascade of errors.

// what each construct is, in the message: "'<word>': <what>, of SystemVerilog's verification language, …"
const WHAT = Object.assign(Object.create(null), {
  class: 'a class', program: 'a program block', covergroup: 'a covergroup (functional coverage)',
  rand: 'randomization', randc: 'randomization', constraint: 'a constraint (randomization)', mailbox: 'a mailbox',
  semaphore: 'a semaphore', virtual: 'a virtual interface or class', import: 'the DPI (a C function called)',
  export: 'the DPI (a function exported to C)',
});
// the words a declaration's type starts with that the lexer reads as names
const TYPE_WORDS = new Set(['bit', 'byte', 'int', 'shortint', 'longint', 'enum', 'struct', 'union', 'string']);
// a block's end, skipped to
const END = Object.assign(Object.create(null), { class: 'endclass', program: 'endprogram', covergroup: 'endgroup' });

/** The message of a refused construct `word` (written as `shown`: import "DPI-C"). */
export const refusedMessage = (word, shown = word) => `'${shown}': ${WHAT[word]}, of SystemVerilog's verification language, which Silinx does not `
  + 'support: it simulates and synthesizes the design constructs (modules, interfaces, always_ff / always_comb, packages); '
  + 'write a test bench as a module with initial blocks, tasks and $display';

export const refuseMethods = {
  word(v, t = this.tok) { return this.is(v, t) || this.isWord(v, t); },
  /** The verification construct at the current token, if any: its word (a DPI import or export: 'import' / 'export'). */
  verificationWord() {
    for (const w of ['class', 'program', 'covergroup', 'constraint']) if (this.word(w)) return w;
    // (rand bit [3:0] x; rand my_t y: a declaration after it; not an instance of a module named rand)
    for (const w of ['rand', 'randc']) if (this.word(w) && (this.peek().t === 'kw' || TYPE_WORDS.has(this.peek().v) || this.typeNames.has(this.peek().v))) return w;
    if (this.word('virtual') && (this.word('class', this.peek()) || this.word('interface', this.peek()) || this.peek().t === 'id')) return 'virtual';
    // (mailbox m; mailbox #(int) m = new; semaphore s = new(1))
    for (const w of ['mailbox', 'semaphore']) if (this.isWord(w) && (this.peek().t === 'id' || this.is('#', this.peek()))) return w;
    if ((this.word('import') || this.word('export')) && this.peek().t === 'str' && /^DPI/.test(this.peek().v)) return this.tok.v;
    return null;
  },
  /** Refuses the construct `word` at the current token: its error, then the parser past it. */
  refuseVerification(word) {
    this.error(refusedMessage(word, word === 'import' || word === 'export' ? `${word} "${this.peek().v}"` : word));
    if (word === 'virtual' && this.word('class', this.peek())) { this.next(); word = 'class'; }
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
};
