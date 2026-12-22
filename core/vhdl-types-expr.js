// The VHDL type pass's reader (#9697): the tokens and the expressions as they are written. The front end's own tree
// (packages/silinx-hdl/src/vhdl) is made for elaboration: it has no brackets, no ?? and one type for std_logic_vector,
// unsigned and signed, all of which the types' rules need. Read here with the same lexer.
//
// An expression: { k, line, col, … } with k
//   int, real                   a number            phys   { n: its unit }
//   char { v }                  a character         str    { v }, bits { v }   a string, a bit string
//   id { n, s: as written }     a name              sel    { p, n, s }   p.n (n: 'all' too)
//   call { p, args }            p(…): a call, an index, a slice, a conversion; args: [{ f: its formal, e, open }]
//   attr { p, a, args }         p'a                 qual   { p, e }   p'(e)
//   agg { items }               (…, … => …)         paren  { e }
//   un { o, e }                 an operator before its operand
//   chain { first, ops }        operators of one level, from the left: ops: [{ o, e, line, col }]
//   range { l, dir, r }         l to r, l downto r  sub    { mark, con, r }   a subtype indication
//   any                         what is not read (an external name)
import { lex } from './vhdl/lexer.js';

export class VhdlSyntax extends Error {}

const LOGICAL = new Set(['and', 'or', 'xor', 'xnor', 'nand', 'nor']);
const RELATION = new Set(['=', '/=', '<', '<=', '>', '>=', '?=', '?/=', '?<', '?<=', '?>', '?>=']);
const SHIFT = new Set(['sll', 'srl', 'sla', 'sra', 'rol', 'ror']);
const ADDING = new Set(['+', '-', '&']);
const MULTIPLYING = new Set(['*', '/', 'mod', 'rem']);
const MAX_DEPTH = 1500;

/** The reader of a file's tokens, with its expressions; core/vhdl-types-parse.js adds the declarations and statements. */
export class Reader {
  constructor(text) {
    this.toks = lex(text).tokens;
    this.i = 0;
    this.depth = 0;
  }

  get tok() { return this.toks[this.i]; }
  peek(n = 1) { return this.toks[Math.min(this.i + n, this.toks.length - 1)]; }
  next() { const t = this.toks[this.i]; if (this.i < this.toks.length - 1) this.i++; return t; }
  // (an operator or a reserved word: `value` alone would take the string "and" or the character '(' for one)
  static is(t, v) { return (t.type === 'op' || t.type === 'kw') && t.value === v; }
  at(v) { return Reader.is(this.tok, v); }
  atAny(...vs) { return vs.some(v => this.at(v)); }
  accept(v) { if (!this.at(v)) return false; this.next(); return true; }
  // (a word that is a name in VHDL-93: context, default, force…)
  atWord(v) { return (this.tok.type === 'id' || this.tok.type === 'kw') && this.tok.value === v; }
  fail(what) { throw new VhdlSyntax(`line ${this.tok.line}: ${what} expected, '${this.tok.value}' found`); }
  expect(v) { return this.at(v) ? this.next() : this.fail(`'${v}'`); }
  ident() { return this.tok.type === 'id' ? this.next().value : this.fail('a name'); }
  identList() { const out = [this.ident()]; while (this.accept(',')) out.push(this.ident()); return out; }
  node(k, t, more) { return { k, line: t.line, col: t.col, ...more }; }
  skipTo(...vs) {
    for (let d = 0; this.tok.type !== 'eof'; this.next()) {
      if (d === 0 && this.atAny(...vs)) return;
      if (this.at('(')) d++; else if (this.at(')')) d--;
    }
    this.fail(`'${vs[0]}'`);
  }

  // ----------------------------------------------------------------- expressions
  chain(ops, operand) {
    const t = this.tok;
    const first = operand();
    let list = null;
    while ((this.tok.type === 'op' || this.tok.type === 'kw') && ops.has(this.tok.value)) {
      const o = this.next();
      (list ||= []).push({ o: o.value, e: operand(), line: o.line, col: o.col });
    }
    return list ? this.node('chain', t, { first, ops: list }) : first;
  }

  expr() {
    if (++this.depth > MAX_DEPTH) this.fail('an expression of fewer levels');
    try {
      const t = this.tok;
      if (this.accept('??')) return this.node('un', t, { o: '??', e: this.primary() });
      return this.chain(LOGICAL, () => this.relation());
    } finally { this.depth--; }
  }
  relation() { return this.chain(RELATION, () => this.shift()); }
  shift() { return this.chain(SHIFT, () => this.simple()); }
  simple() {
    const t = this.tok;
    if (!this.at('+') && !this.at('-')) return this.chain(ADDING, () => this.term());
    // (a sign: of the first term, and the sum goes on from it)
    this.next();
    const first = this.node('un', t, { o: t.value, e: this.term() });
    let used = false;
    return this.chain(ADDING, () => (used ? this.term() : ((used = true), first)));
  }
  term() { return this.chain(MULTIPLYING, () => this.factor()); }
  factor() {
    const t = this.tok;
    if (t.type === 'kw' && (t.value === 'not' || t.value === 'abs' || LOGICAL.has(t.value))) {
      this.next();
      return this.node('un', t, { o: t.value, e: this.primary() });
    }
    const base = this.primary();
    if (!this.at('**')) return base;
    const o = this.next();
    return this.node('chain', t, { first: base, ops: [{ o: '**', e: this.primary(), line: o.line, col: o.col }] });
  }

  primary() {
    const t = this.tok;
    switch (t.type) {
      case 'int': case 'real':
        this.next();
        return this.tok.type === 'id' ? this.node('phys', t, { n: this.next().value }) : this.node(t.type, t, { v: t.value });
      case 'char': this.next(); return this.node('char', t, { v: t.value });
      case 'str':
        this.next();
        // ("+"(a, b): an operator called by its name)
        return this.at('(') ? this.suffixes(this.node('id', t, { n: `"${t.value.toLowerCase()}"` })) : this.node('str', t, { v: t.value });
      case 'bitstr': this.next(); return this.node('bits', t, { v: t.value });
      case 'id': return this.name();
      default:
    }
    if (this.at('(')) return this.suffixes(this.parenthesis());
    if (this.accept('null')) return this.node('any', t);
    if (this.accept('new')) { this.subtype(); return this.node('any', t); }
    if (this.at('<') && Reader.is(this.peek(), '<')) {   // (<<signal .tb.u.s : std_logic>>)
      while (!(this.at('>') && Reader.is(this.peek(), '>'))) { if (this.tok.type === 'eof') this.fail("'>>'"); this.next(); }
      this.next(); this.next();
      return this.node('any', t);
    }
    return this.fail('an expression');
  }

  parenthesis() {
    const t = this.expect('(');
    const items = [];
    do {
      const ch = [this.choice()];
      while (this.accept('|')) ch.push(this.choice());
      if (this.accept('=>')) items.push({ ch, e: this.expr() });
      else if (ch.length === 1) items.push({ ch: null, e: ch[0] });
      else this.fail("'=>'");
    } while (this.accept(','));
    this.expect(')');
    if (items.length === 1 && !items[0].ch) return this.node('paren', t, { e: items[0].e });
    return this.node('agg', t, { items });
  }

  /** A choice of a case or of an aggregate, or a discrete range: an expression, a range, a subtype, others. */
  choice() {
    const t = this.tok;
    if (this.accept('others')) return this.node('others', t);
    const l = this.expr();
    if (this.atAny('to', 'downto')) return this.node('range', t, { l, dir: this.next().value, r: this.expr() });
    if (this.accept('range')) return this.node('sub', t, { mark: l, con: [], r: this.range() });
    return l;
  }
  /** After `range`: l to r, or a range's attribute. */
  range() {
    const t = this.tok;
    if (this.accept('<>')) return this.node('any', t);
    const l = this.expr();
    return this.atAny('to', 'downto') ? this.node('range', t, { l, dir: this.next().value, r: this.expr() }) : l;
  }

  name() {
    const t = this.tok;
    const first = this.tok.type === 'str' ? this.node('id', t, { n: `"${this.next().value.toLowerCase()}"` }) : this.node('id', t, { n: this.ident(), s: t.raw });
    return this.suffixes(first);
  }
  suffixes(p) {
    for (;;) {
      const t = this.tok;
      if (this.accept('.')) {
        const s = this.next();
        if (s.type !== 'id' && s.type !== 'str' && s.type !== 'char' && s.value !== 'all') this.fail('a name');
        p = this.node('sel', t, { p, n: s.type === 'str' ? `"${s.value.toLowerCase()}"` : s.type === 'char' ? `'${s.value}'` : s.value, s: s.raw });
      } else if (this.at('(')) p = this.node('call', p, { p, args: this.args() });
      else if (this.accept("'")) {
        if (this.at('(')) { p = this.node('qual', p, { p, e: this.parenthesis() }); continue; }
        const a = this.next().value;
        // (only these attributes take a parameter: x'event (…) is not one)
        p = this.node('attr', p, { p, a, args: this.at('(') && TAKES.has(a) ? this.args() : [] });
      } else if (this.at('[')) {   // (a signature: f[bit return boolean])
        while (!this.accept(']')) { if (this.tok.type === 'eof') this.fail("']'"); this.next(); }
      } else return p;
    }
  }
  /** (…): the arguments of a call, an association list: [{ f, e, open }]. */
  args() {
    this.expect('(');
    const out = [];
    do {
      let e = this.at('open') ? null : this.choice(), f = null;
      if (e && this.accept('=>')) { f = e; e = this.at('open') ? null : (this.accept('inertial'), this.choice()); }
      if (!e) this.expect('open');
      out.push({ f, e, open: !e });
    } while (this.accept(','));
    this.expect(')');
    return out;
  }

  /** A subtype indication: { mark, con: its constraint's arguments, r: its range }. */
  subtype() {
    const t = this.tok;
    if (this.at('(')) { this.next(); this.skipTo(')'); this.next(); }   // ((resolved) std_ulogic_vector)
    let mark = this.name();
    if (this.tok.type === 'id') mark = this.name();   // (resolved std_ulogic)
    const con = [];
    while (mark.k === 'call') { con.unshift(...mark.args); mark = mark.p; }
    return this.node('sub', t, { mark, con, r: this.accept('range') ? this.range() : null });
  }
}
const TAKES = new Set(['image', 'value', 'pos', 'val', 'succ', 'pred', 'leftof', 'rightof', 'left', 'right', 'high', 'low', 'range',
  'reverse_range', 'length', 'ascending', 'delayed', 'stable', 'quiet']);
