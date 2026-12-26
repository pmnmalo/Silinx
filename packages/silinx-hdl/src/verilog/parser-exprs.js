// Silinx - the Verilog parser's expressions (#405: out of core/verilog/parser.js): binary operators by precedence,
// unary ones, primaries (literals, names, concatenations, calls, the conditional operator) and their postfixes.
import { BIN_PREC, SYS_NOARG, Sync, UNARY } from './parser-defs.js';
import { basedToBits } from './lexer.js';
import { MAX_BITS, MAX_NESTING, NESTING_MESSAGE, widthMessage } from '../util.js';

const bin = (o, a, b) => ({ op: 'binary', o, a, b });
const SYS_TYPE_WORDS = new Set(['byte', 'shortint', 'int', 'longint', 'bit', 'logic', 'reg', 'integer', 'time', 'real', 'realtime', 'shortreal', 'string']);
const copy = e => structuredClone(e);
/** `a` inside the set `items` (Parser's insideItem's) as an expression: its items' matches or'ed. */
export function insideExpr(a, items) {
  // (marked with its operands, `inside`, for a constraint's solver: sv-rand.js, #8821)
  const plain = items.every(it => it.range || it.op !== 'lit' || !/[xz?]/i.test(it.bits));
  const e = items.map(it => {
    if (it.range) return bin('&&', bin('>=', copy(a), it.range[0]), bin('<=', copy(a), it.range[1]));
    if (it.op !== 'lit' || !/[xz?]/i.test(it.bits)) return bin('==', copy(a), it);
    // (==?: the literal's x / z / ? bits masked out of both sides; ~ of the mask at the comparison's width, its bits
    // above the literal's compared)
    const mask = { ...it, bits: it.bits.replace(/[01]/g, '0').replace(/[xz?]/gi, '1'), signed: false };
    const value = { ...it, bits: it.bits.replace(/[xz?]/gi, '0') };
    return bin('==', bin('&', copy(a), { op: 'unary', o: '~', a: mask }), value);
  }).reduce((x, y) => bin('||', x, y));
  return plain ? { ...e, inside: { a, items } } : e;
}

// The types' keywords that a cast may name
const CASTS = new Set(['signed', 'unsigned', 'real', 'realtime', 'shortreal', 'integer', 'time', 'logic', 'reg']);

/** Parser's methods of this part, assigned to its prototype by parser.js. */
export const exprMethods = {
  // ---------------- expressions ----------------
  // (a chain c0 ? a0 : c1 ? a1 : …, nesting in its else as deep as it is long: read in a loop, #3375; an expression
  // in another, in parentheses, a call, an index or a then branch, one level deeper: at most MAX_NESTING, #3395)
  expr() {
    try {
      this.deeper(1);
      const conds = [];
      let e = this.binary(0);
      while (this.accept('?')) {
        const a = this.expr(); this.expect(':');
        conds.push([e, a]);
        e = this.binary(0);
      }
      for (let i = conds.length - 1; i >= 0; i--) e = { op: 'cond', cond: conds[i][0], then: conds[i][1], else: e };
      return e;
    } finally { this.nesting--; }
  },

  // n levels deeper (its caller leaves them): an error past MAX_NESTING (#3395)
  deeper(n) {
    this.nesting += n;
    if (this.nesting > MAX_NESTING) { this.error(NESTING_MESSAGE); throw new Sync(); }
  },

  binary(level) {
    if (level >= BIN_PREC.length) return this.unary();
    let left = this.binary(level + 1);
    const ops = BIN_PREC[level];
    // (SystemVerilog's e inside {…}, #8034: a relational operator's precedence)
    const inside = ops.includes('<');
    while ((this.tok.t === 'op' && ops.includes(this.tok.v)) || (inside && this.isWord('inside') && this.is('{', this.peek()))) {
      if (this.tok.t === 'id') { this.svUse('inside'); this.next(); left = this.insideOf(left); continue; }
      const o = this.next().v;
      let right;
      if (o === '**') try { this.deeper(1); right = this.binary(level); } finally { this.nesting--; }
      else right = this.binary(level + 1);
      left = { op: 'binary', o, a: left, b: right };
    }
    return left;
  },

  // (a run of unary operators read in a loop, each one a level deeper, #3395; the last one and the ( after it one level, as VHDL's `not (`, #11198)
  unary() {
    const ops = [];
    while (this.tok.t === 'op' && UNARY.has(this.tok.v)) ops.push(this.next().v);
    if (!ops.length) return this.primary();
    const levels = this.is('(') ? ops.length - 1 : ops.length;
    try {
      this.deeper(levels);
      let a = this.primary();
      for (let i = ops.length - 1; i >= 0; i--) {
        const o = ops[i];
        if (o === '+') continue;
        // (-1: one literal, neg: negated at the width of its context, not at its own 32 bits, IEEE 1364-2005 5.5.2)
        if (o === '-' && (a.op === 'int')) a = a.neg ? { op: 'int', value: a.value.slice(1) } : { op: 'int', value: '-' + a.value, neg: true };
        else a = { op: 'unary', o, a };
      }
      return a;
    } finally { this.nesting -= levels; }
  },

  // (a cast to a size, 8'(e), P'(e), (P+1)'(e), $clog2(P)'(e): the size, then its mark; to a type, primaryOf's)
  primary() {
    let e = this.primaryOf();
    while (this.tok.t === 'cast') e = { op: 'call', name: '$__size_cast', args: [e, this.castValue()] };
    return e;
  },
  castValue() { this.next(); this.expect('('); const e = this.expr(); this.expect(')'); return e; },
  primaryOf() {
    const t = this.tok;
    // (++n, --n: SystemVerilog's increment and decrement inside an expression, #8809; n++, n--: incdec, after a name)
    if (this.is('++') || this.is('--')) { const o = this.next().v[0]; return { op: 'incdec', o, pre: true, a: this.primary() }; }
    if (t.t === 'int') {
      this.next();
      return { op: 'int', value: t.v };
    }
    if (t.t === 'real') { this.next(); return { op: 'real', value: t.v }; }
    if (t.t === 'time') { this.svUse('time literal'); this.next(); return { op: 'time', value: t.v, unit: t.unit }; }   // (10ns, #8665)
    // an assignment pattern, '{a, b}, '{}, '{default: v}, '{k: v} (IEEE 1800-2017 10.9, #8665): its type the target's
    if (this.is("'{")) {
      this.svUse("'{…}"); this.next();
      const items = [];
      if (!this.is('}')) do {
        if (this.is('default') && this.is(':', this.peek())) { this.next(); this.next(); items.push({ key: 'default', value: this.expr() }); continue; }
        const v = this.expr();
        items.push(this.accept(':') ? { key: v, value: this.expr() } : { value: v });
      } while (this.accept(','));
      this.expect('}');
      return { op: 'pattern', items };
    }
    if (t.t === 'based' && t.size > MAX_BITS) {   // (its bits would be written out one by one, #11414)
      this.next(); this.error(widthMessage('the number', t.size), t);
      return { op: 'lit', bits: '0', signed: t.signed, sized: false };
    }
    if (t.t === 'based') { this.next(); const { bits, sized } = basedToBits(t); return { op: 'lit', bits, signed: t.signed, sized }; }
    if (t.t === 'fill') { this.next(); return { op: 'fill', bit: t.v }; }
    if (t.t === 'str') { this.next(); return { op: 'str', value: t.v }; }
    if (t.t === 'sys') {
      // a $name without arguments that no system function has: an identifier (Yosys)
      if (!this.is('(', this.peek()) && !SYS_NOARG.has(t.v)) { this.next(); return { op: 'ref', name: t.v }; }
      this.next();
      const args = [];
      // (a type's keyword as an argument, $bits(byte), $bits(bit [3:0]): the type, #8665)
      // (a type: $bits(byte), $typename(logic [3:0]); logic and reg, keywords, before dataType's packed dimensions)
      const arg = () => (SYS_TYPE_WORDS.has(this.tok.v) && this.tok.t !== 'str' && [')', ',', '[', 'signed', 'unsigned'].some(v => this.is(v, this.peek())) ? { op: 'type', type: (this.isAny('logic', 'reg') && this.next(), this.dataType()) } : this.expr());
      if (this.accept('(')) { if (!this.is(')')) do { args.push(arg()); } while (this.accept(',')); this.expect(')'); }
      return { op: 'call', name: t.v, args };
    }
    if (this.is('(')) {
      this.next(); const e = this.expr(); this.expect(')');
      return e;
    }
    // (a dynamic array's new[n], new[n](a), #8782)
    if (this.isWord('new') && this.is('[', this.peek())) {
      this.next(); this.next();
      const size = this.expr();
      this.expect(']');
      let init = null;
      if (this.accept('(')) { init = this.expr(); this.expect(')'); }
      return { op: 'new', size, init };
    }
    // (a class's constructor, new or new(args), #8804)
    if (this.isWord('new') && ([';', '(', ')', ','].includes(this.peek().v) || this.peek().t === 'id')) {
      this.svUse('class');
      this.next();
      if (this.tok.t === 'id') return { op: 'new', copy: this.expr() };   // (new h: a copy of h's object, #8804)
      return { op: 'new', args: this.accept('(') ? this.callArgs() : [] };
    }
    if (this.is('{')) {
      this.next();
      if (this.accept('}')) return { op: 'concat', parts: [] };   // (SystemVerilog's empty queue, #8782)
      if (this.is('<<') || this.is('>>')) return this.stream();
      const first = this.expr();
      if (this.is('{')) { // replication
        this.next();
        const parts = [];
        do { parts.push(this.expr()); } while (this.accept(','));
        this.expect('}'); this.expect('}');
        return { op: 'repl', count: first, value: parts.length === 1 ? parts[0] : { op: 'concat', parts } };
      }
      const parts = [first];
      while (this.accept(',')) parts.push(this.expr());
      this.expect('}');
      return this.postfix({ op: 'concat', parts });
    }
    // a cast to a type: my_t'(e), int'(e), signed'(e), real'(e) (#8665), integer'(e), and p::my_t'(e), its package's (#11173); or to the
    // size a parameter gives, P'(e)
    if ((t.t === 'id' || (t.t === 'kw' && CASTS.has(t.v))) && this.peek().t === 'cast') {
      this.next();
      return { op: 'call', name: '$__type_cast', args: [{ op: 'ref', name: t.v }, this.castValue()] };
    }
    if (t.t === 'id' && this.is('::', this.peek()) && this.peek(2).t === 'id' && this.peek(3).t === 'cast') {
      this.next(); this.next();
      const name = `${t.v}::${this.ident()}`;
      return { op: 'call', name: '$__type_cast', args: [{ op: 'ref', name }, this.castValue()] };
    }
    // a parameterized class's specialization's member, C #(T)::m or C #(T)::f(…) (IEEE 1800-2017 8.25.1, #8665), through
    // its typedefs too, C #(T)::type_id::create()
    if (t.t === 'id' && this.typeNames.has(t.v) && this.is('#', this.peek()) && this.is('(', this.peek(2))) {
      this.next();
      const spec = this.classParams();
      this.expect('::');
      let name = `${t.v}::${this.ident()}`;
      while (this.accept('::')) name += `::${this.ident()}`;
      if (!this.accept('(')) return this.selectChain(this.postfix({ op: 'ref', name, spec }));   // (C #(T)::inst.q, #8665)
      return this.callChain({ op: 'call', name, args: this.callArgs(), spec });
    }
    if (t.t === 'id') {
      const name = this.hierName(), path = this.hierPath;
      if (this.is('(')) {
        this.next();
        const args = this.callArgs();
        const w = this.withClause();
        return this.callChain({ op: 'call', name, args, ...(path ? { path } : {}), ...(w ? { with: w } : {}) });
      }
      // (an array method with no parentheses, a.sum with (item * 2), #8782)
      if (name.includes('.') && this.isWord('with') && this.is('(', this.peek())) {
        return { op: 'call', name, args: [], ...(path ? { path } : {}), with: this.withClause() };
      }
      const p = this.postfix(path ? { op: 'ref', name, path } : { op: 'ref', name });
      return this.incdec(p.op === 'index' ? this.selectChain(p) : p);
    }
    this.error(`unexpected '${t.v || t.t}' in expression`);
    throw new Sync();
  },

  /** A method called on a call's result, f().g(…), and on its result in turn (IEEE 1800-2017 8.13; #8665: UVM's
   *  `uvm_error, uvm_get_report_object().uvm_get_report_object()): { op: 'call', name: g, args, recv: f's call }. */
  // after an index: its element's fields and methods, m[a][b].state, m[a][b].exists(k), each with its own indexes (#8665)
  selectChain(e) {
    while (this.is('.') && this.peek().t === 'id') {
      if (this.is('(', this.peek(2))) { e = this.callChain(e); continue; }
      this.next();
      e = this.postfix({ op: 'field', base: e, name: this.ident() });
    }
    return e;
  },
  callChain(e) {
    while (this.is('.') && this.peek().t === 'id' && this.is('(', this.peek(2))) {
      this.next();
      const name = this.next().v;
      this.next();
      e = { op: 'call', name, args: this.callArgs(), recv: e };
    }
    return e;
  },

  /** A streaming concatenation after its '{' (IEEE 1800-2017 11.4.14, #8665): {>> {a, b}}, {<< 8 {a}}, {<< byte {a}};
   *  { op: 'stream', dir: '<<' | '>>', slice: an expression, a type's name (sliceType) or null, parts }. */
  stream() {
    this.svUse('streaming {<< …}'); const dir = this.next().v;
    let slice = null, sliceType = null;
    if (!this.is('{')) {
      if ((this.tok.t === 'id' || this.tok.t === 'kw') && this.is('{', this.peek())) sliceType = this.next().v;
      else slice = this.expr();
    }
    this.expect('{');
    const parts = [];
    do { parts.push(this.expr()); } while (this.accept(','));
    this.expect('}'); this.expect('}');
    return { op: 'stream', dir, slice, sliceType, parts };
  },

  /** A call's arguments after its '(', to its ')' read; one left empty, f(a, , c), null (its default value's, IEEE
   *  1800-2017 13.5.3, #8665); one by name, .b(e) or .b() its default, { named: 'b', value } (13.5.4, #8665). */
  callArgs() {
    const args = [];
    const arg = () => {
      if (!(this.is('.') && this.peek().t === 'id' && this.is('(', this.peek(2)))) return this.is(',') || this.is(')') ? null : this.expr();
      this.svUse('.name(…) arguments'); this.next();
      const named = this.ident(); this.expect('(');
      const value = this.is(')') ? null : this.expr();
      this.expect(')');
      return { named, value };
    };
    if (!this.is(')')) do {
      const t = this.tok, a = arg();
      if (a?.named === undefined && args.some(b => b?.named !== undefined)) this.error('a positional argument after a named one: the positional ones come first', t);
      args.push(a);
    } while (this.accept(','));
    this.expect(')');
    return args;
  },
  // an array method's `with (expr)` (IEEE 1800-2017 7.12), randomize()'s `with { constraints }` ({ constraints }, 18.7,
  // #8821), or null
  withClause() {
    if (this.isWord('with') && this.is('{', this.peek())) { this.svUse('with'); this.next(); return { constraints: this.constraintBlock() }; }
    if (!(this.isWord('with') && this.is('(', this.peek()))) return null;
    this.svUse('with'); this.next(); this.next();
    const e = this.expr();
    this.expect(')');
    return e;
  },

  // SystemVerilog's set membership (IEEE 1800-2017 11.4.13, #8034): e inside {v, [lo:hi], …}, read after its '{', is
  // one item matching: a value by ==, a literal's x, z and ? bits not compared (==?), a range lo <= e <= hi; the items
  // or'ed (||: 1 if one matches, x if none does and one is x, else 0)
  insideOf(a) {
    this.expect('{');
    const items = [];
    do { items.push(this.insideItem()); } while (this.accept(','));
    this.expect('}');
    return insideExpr(a, items);
  },
  // an item of a set: [lo:hi] (a range) or an expression
  insideItem() {
    if (!this.accept('[')) return this.expr();
    const lo = this.expr(); this.expect(':');
    const hi = this.expr(); this.expect(']');
    return { range: [lo, hi] };
  },

  // a name's n++ or n-- (#8809), or the name
  incdec(a) {
    if (!this.is('++') && !this.is('--')) return a;
    return { op: 'incdec', o: this.next().v[0], pre: false, a };
  },

  postfix(base) {
    while (this.is('[')) {
      this.next();
      const a = this.expr();
      if (this.accept(':')) {
        const b = this.expr(); this.expect(']');
        base = { op: 'slice', base, left: a, right: b };
      } else if (this.is('+:') || this.is('-:')) {
        const dir = this.next().v[0];
        const width = this.expr(); this.expect(']');
        base = { op: 'pslice', base, start: a, width, dir };
      } else {
        this.expect(']');
        base = { op: 'index', base, index: a };
      }
    }
    return base;
  }
};
