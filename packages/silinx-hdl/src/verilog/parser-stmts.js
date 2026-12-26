// Silinx - the Verilog parser's statements (#405: out of core/verilog/parser.js): blocks, assignments, if / case /
// loops, event and delay controls, task calls (hierarchical too), the lvalues and hierarchical names.
import { ASSERTIONS, SYS_NOARG, Sync, lit1 } from './parser-defs.js';
import { assertStmt } from './parser-assert.js';
import { insideExpr } from './parser-exprs.js';

// the qualifiers of an if or a case (#8034)
const QUALIFIERS = new Set(['unique', 'unique0', 'priority']);

/** Parser's methods of this part, assigned to its prototype by parser.js. */
// The statements a label names for a disable (a block's label is its name)
const LABELLED = new Set(['if', 'case', 'for', 'while', 'repeat', 'forever']);

export const stmtMethods = {
  // ---------------- statements ----------------
  // (a statement in another one level deeper: at most MAX_NESTING, #3490)
  stmt() {
    const loc = this.loc();
    const s = this.deeperStmt(() => this.stmtInner(), { kind: 'null' });
    if (s && !s.loc) s.loc = loc;
    return s;
  },

  stmtInner() {
    const t = this.tok;
    try {
      if (this.accept(';')) return { kind: 'null' };
      // (SystemVerilog's void'(f(…)): a function's value dropped, IEEE 1800-2017 13.4.1, #8821)
      if (this.isWord('void') && this.peek().t === 'cast') {
        this.next(); this.next(); this.expect('(');
        const e = this.expr();
        this.expect(')'); this.expect(';');
        return { kind: 'void', e };
      }
      // SystemVerilog return [expression]; (a function's value / leaving a task)
      if (this.isWord('return') && !this.is('=', this.peek()) && !this.is('<=', this.peek())) {
        this.svUse('return'); this.next();
        const value = this.is(';') ? null : this.expr();
        this.expect(';');
        return { kind: 'return', value };
      }
      // a statement label (SystemVerilog name: statement): the name of a block
      if (t.t === 'id' && this.is(':', this.peek()) && !this.is(':', this.peek(2))) {
        this.next(); this.next();
        const s = this.stmt();
        if (s && s.kind === 'block' && !s.label) s.label = t.v;
        // (of another statement, `M: for (…)`: the name `disable M` ends it by, #11168)
        return s && LABELLED.has(s.kind) ? { kind: 'block', label: t.v, decls: [], stmts: [s] } : s;
      }
      // immediate assertions: assert (e) [pass] [else fail]; a false, x or z value fails
      if (t.t === 'id' && ASSERTIONS.has(t.v) && (this.is('(', this.peek()) || this.isWord('property', this.peek()) || this.isWord('final', this.peek()) || this.is('#', this.peek()))) {
        this.svUse(t.v); this.next();
        if (this.isWord('property') || this.isWord('final') || this.is('#') || t.v === 'cover' || t.v === 'restrict') {   // (not checked)
          let depth = 0;
          while (this.tok.t !== 'eof' && !(depth === 0 && this.is(';'))) {
            if (this.is('(')) depth++;
            else if (this.is(')')) depth--;
            this.next();
          }
          this.expect(';');
          return { kind: 'null' };
        }
        this.expect('(');
        const cond = this.expr(); this.expect(')');
        const pass = this.is('else') ? null : this.stmt();
        const fail = this.accept('else') ? this.stmt() : null;
        return assertStmt(t.v, cond, pass, fail, this.loc(t));
      }
      if (this.is('begin')) {
        this.next();
        let label = null;
        if (this.accept(':')) label = this.ident();
        const decls = this.blockDecls();
        // a missing 'end' must not loop forever: stop at 'endmodule' or a module item (assign, always…,
        // an instance) and on a statement that consumes nothing
        const stmts = [...decls.inits];
        delete decls.inits;
        while (!this.isAny('end', 'endmodule', 'assign', 'always', 'always_ff', 'always_comb', 'always_latch', 'initial', 'module') && !this.isInstanceStart() && this.tok.t !== 'eof') { const i0 = this.i; stmts.push(this.stmt()); if (this.i === i0) break; }
        this.expect('end');
        if (this.accept(':')) this.ident();
        return { kind: 'block', label, decls, stmts };
      }
      if (this.is('fork')) {
        // fork ... join | join_any | join_none (the last two SystemVerilog): each statement is a thread
        this.next();
        let label = null;
        if (this.accept(':')) label = this.ident();
        // (its variables' initializers run when it starts, not as threads of their own, #9062)
        const decls = this.blockDecls(), inits = decls.inits, stmts = [];
        delete decls.inits;
        const isEnd = () => this.is('join') || (this.tok.t === 'id' && (this.tok.v === 'join_any' || this.tok.v === 'join_none'));
        while (!isEnd() && !this.isAny('end', 'endmodule') && this.tok.t !== 'eof') stmts.push(this.stmt());
        let join = 'all';
        if (this.tok.t === 'id' && this.tok.v === 'join_any') { this.next(); join = 'any'; }
        else if (this.tok.t === 'id' && this.tok.v === 'join_none') { this.next(); join = 'none'; }
        else this.expect('join');
        if (this.accept(':')) this.ident();
        return { kind: 'fork', label, decls, inits, stmts, join };
      }
      // SystemVerilog's unique, unique0 and priority if and case (IEEE 1800-2017 12.4.2, 12.5.3, #8034): the qualifier
      // on the statement, its violations the simulator's warnings, its case synthesized as a full and / or parallel one
      if (t.t === 'id' && QUALIFIERS.has(t.v) && ['if', 'case', 'casez', 'casex'].some(v => this.is(v, this.peek()))) {
        this.svUse(t.v); this.next();
        const s = this.stmtInner();
        if (s.kind === 'if' || s.kind === 'case') s.unique = t.v;
        return s;
      }
      if (this.is('if')) return this.ifChain();
      if (this.isAny('case', 'casez', 'casex')) {
        const variant = this.next().v;
        this.expect('(');
        const expr = this.expr(); this.expect(')');
        if (variant === 'case' && this.isWord('inside')) { this.svUse('case inside'); this.next(); return this.caseInside(expr); }
        const items = []; let def = null;
        while (!this.is('endcase') && this.tok.t !== 'eof') {
          if (this.accept('default')) { this.accept(':'); def = this.stmt(); continue; }
          const choices = [];
          do { choices.push(this.expr()); } while (this.accept(','));
          this.expect(':');
          items.push({ choices, body: this.stmt() });
        }
        this.expect('endcase');
        return { kind: 'case', expr, variant, items, default: def };
      }
      if (this.is('for')) {
        this.next(); this.expect('(');
        // for (int k = 0; ...) / for (integer k = 0; ...): a loop variable of the loop's own
        const intVar = this.tok.t === 'id' && this.tok.v === 'int' && this.peek().t === 'id';
        if (intVar) this.svUse('int');
        // (another type, for (int unsigned i = 0; …), for (byte b = 0; …): its own, #8665)
        const type = !intVar && !this.is('integer') && this.isTypeStart() && !this.is('=', this.peek()) ? this.dataType() : { kind: 'integer', range: null };
        const local = !!(this.accept('integer') || (intVar && this.next()) || type.kind !== 'integer');
        const iv = this.ident(); this.expect('=');
        const init = { kind: 'assign', target: { op: 'ref', name: iv }, value: this.expr(), nonblocking: false, delay: null };
        this.expect(';');
        const cond = this.expr(); this.expect(';');
        // (steps, i++, n--: each in turn, IEEE 1800-2017 12.7.1, #8665)
        const steps = [];
        do { const { v: sv, value } = this.loopStep(); steps.push({ kind: 'assign', target: { op: 'ref', name: sv }, value, nonblocking: false, delay: null }); } while (this.accept(','));
        if (steps.length > 1) this.svUse('for steps i++, j--');
        const step = steps.length === 1 ? steps[0] : { kind: 'block', label: null, decls: [], stmts: steps };
        this.expect(')');
        const loop = { kind: 'for', init, cond, step, body: this.stmt() };
        if (!local) return loop;
        return { kind: 'block', label: null, decls: [{ kind: 'signal', name: iv, type, init: null, net: 'variable' }], stmts: [loop] };
      }
      if (this.isWord('foreach') && this.is('(', this.peek())) return this.foreach();
      if (this.is('while')) { this.next(); this.expect('('); const cond = this.expr(); this.expect(')'); return { kind: 'while', cond, body: this.stmt() }; }
      if (this.isWord('do') && !['=', '<=', '[', '.', '('].some(o => this.is(o, this.peek()))) return this.doWhile();
      if (this.is('repeat')) { this.next(); this.expect('('); const count = this.expr(); this.expect(')'); return { kind: 'repeat', count, body: this.stmt() }; }
      if (this.is('forever')) { this.next(); return { kind: 'forever', body: this.stmt() }; }
      if (this.is('#') && this.is('#', this.peek())) return this.cycleDelay();   // (##n: a clocking block's cycles, #8836)
      if (this.is('#')) {
        this.next();
        const amount = this.delayValue();
        return { kind: 'delay', amount, stmt: this.is(';') ? (this.next(), null) : this.stmt() };
      }
      if (this.is('@')) {
        this.next();
        const events = this.eventList();
        return { kind: 'event', events, stmt: this.is(';') ? (this.next(), null) : this.stmt() };
      }
      if (this.is('wait') && this.is('fork', this.peek())) { this.next(); this.next(); this.expect(';'); return { kind: 'waitfork' }; }
      if (this.is('wait')) {
        this.next(); this.expect('(');
        const until = this.expr(); this.expect(')');
        const w = { kind: 'wait', on: null, until, for: null, level: true };
        if (this.accept(';')) return w;
        return { kind: 'block', label: null, decls: [], stmts: [w, this.stmt()] };
      }
      if (this.isWord('wait_order') && this.is('(', this.peek())) {   // (IEEE 1800 15.5.4: refused, #8814)
        this.error('wait_order is not supported: wait for each event in turn, @(a); @(b);');
        throw new Sync();
      }
      // (break / continue: the innermost loop left, or its next pass; VHDL's exit / next, IEEE 1800-2017 12.8, #8665)
      if ((this.isWord('break') || this.isWord('continue')) && this.is(';', this.peek())) {
        const kind = this.next().v === 'break' ? 'exit' : 'next';
        this.svUse?.(`${kind === 'exit' ? 'break' : 'continue'}`);
        this.next();
        return { kind };
      }
      if (this.is('disable') && this.is('fork', this.peek())) { this.next(); this.next(); this.expect(';'); return { kind: 'disablefork' }; }
      if (this.is('disable')) {   // disable <named block | task>
        this.next();
        const label = this.hierName();
        this.expect(';');
        return { kind: 'disable', label };
      }
      // trigger a named event (toggles its variable); ->> e: in the nonblocking region (SystemVerilog, #8814)
      if (this.is('->')) {
        const nb = this.is('>', this.peek());   // (read as -> then >)
        if (nb) { this.svUse('->>'); this.next(); }
        this.next();
        const ref = this.lvalue();   // (an object's event too, ->m_events[obj].raised, #8665)
        this.expect(';');
        return { kind: 'assign', target: ref, value: { op: 'unary', o: '~', a: structuredClone(ref) }, nonblocking: nb, delay: null, trigger: true };
      }
      if (t.t === 'sys' && (SYS_NOARG.has(t.v) || !['=', '<=', '['].some(v => this.is(v, this.peek())))) {
        this.next();
        const args = [];
        if (this.accept('(')) {
          if (!this.is(')')) do { args.push(this.is(',') ? { op: 'str', value: '' } : this.expr()); } while (this.accept(','));
          this.expect(')');
        }
        this.expect(';');
        return { kind: 'call', name: t.v, args };
      }
      // C #(T)::f(…); and f().g(); (#8665): the call read as an expression's
      if (t.t === 'id' && ((this.typeNames.has(t.v) && this.is('#', this.peek()) && this.is('(', this.peek(2))) || this.callThenDot())) {
        const e = this.expr(), at = this.tok;
        this.expect(';');
        if (e.op !== 'call') { this.error('expected a call', at); return { kind: 'null' }; }
        return { kind: 'call', name: e.name, args: e.args, ...(e.recv ? { recv: e.recv } : {}), ...(e.spec ? { spec: e.spec } : {}) };
      }
      if (t.t === 'id' && (this.endsCall(this.i + 1) || (this.peek().v === '(' && this.isTaskCall()) || ((this.peek().v === '.' || this.peek().v === '[' || this.peek().v === '::') && this.isHierTaskCall()))) {   // (q[i].m(…): a class's method, #8804)
        const at = this.i, name = this.hierName(), path = this.hierPath; const args = [];
        if (this.is('[')) {   // (m[a][b].f(…): a method of an element of an element, read as an expression's, #8665)
          this.i = at;
          const e = this.expr(), end = this.tok;
          this.expect(';');
          if (e.op !== 'call' || !e.recv) { this.error('expected a call', end); return { kind: 'null' }; }   // (r[0]; #11414)
          return { kind: 'call', name: e.name, args: e.args, recv: e.recv };
        }
        if (this.accept('(')) args.push(...this.callArgs());
        const w = this.withClause();
        this.expect(';');
        return { kind: 'call', name, args, ...(path ? { path } : {}), ...(w ? { with: w } : {}) };
      }
      // assignment; ++n; and --n; (#8809)
      if (this.is('++') || this.is('--')) {
        const o = this.next().v[0], target = this.lvalue();
        this.expect(';');
        return { kind: 'assign', target, value: { op: 'binary', o, a: target, b: { op: 'int', value: '1' } }, nonblocking: false, delay: null };
      }
      const target = this.lvalue();
      if (this.is('++') || this.is('--')) {
        const o = this.next().v[0];
        this.expect(';');
        return { kind: 'assign', target, value: { op: 'binary', o, a: target, b: { op: 'int', value: '1' } }, nonblocking: false, delay: null };
      }
      for (const [co, o] of [['+=', '+'], ['-=', '-'], ['*=', '*'], ['/=', '/'], ['%=', '%'], ['|=', '|'], ['&=', '&'], ['^=', '^'], ['<<=', '<<'], ['>>=', '>>'], ['<<<=', '<<<'], ['>>>=', '>>>']]) {
        if (this.accept(co)) { const v = this.expr(); this.expect(';'); return { kind: 'assign', target, value: { op: 'binary', o, a: target, b: v }, nonblocking: false, delay: null }; }
      }
      let nonblocking = false;
      if (this.accept('<=')) nonblocking = true; else this.expect('=');
      let delay = null;
      if (this.accept('#')) delay = this.delayValue();
      if (this.is('@')) { this.error('intra-assignment event control is not supported'); throw new Sync(); }
      const value = this.expr();
      this.expect(';');
      return { kind: 'assign', target, value, nonblocking, delay };
    } catch (e) {
      if (!(e instanceof Sync)) throw e;
      this.sync(['end', 'endcase', 'endmodule', 'endfunction', 'endtask', 'join']);
      return { kind: 'null' };
    }
  },

  // if … else if … else: the chain read in a loop, not one call per else if (a chain of thousands of them, #2577);
  // it nests in else as before, each else if at its own location, and an error in an else if's condition makes
  // that else a null statement, as a statement of its own would
  ifChain() {
    const ifs = [];
    let els = null, loc = null;
    for (;;) {
      let cond;
      try {
        this.next(); this.expect('(');
        cond = this.expr(); this.expect(')');
      } catch (e) {
        if (!(e instanceof Sync) || !ifs.length) throw e;
        this.sync(['end', 'endcase', 'endmodule', 'endfunction', 'endtask', 'join']);
        els = { kind: 'null', loc };
        break;
      }
      const s = { kind: 'if', cond, then: this.stmt(), else: null };
      if (loc) s.loc = loc;
      ifs.push(s);
      if (!this.accept('else')) break;
      if (this.is('if')) { loc = this.loc(); continue; }
      els = this.stmt();
      break;
    }
    for (let k = ifs.length - 1; k >= 0; k--) { ifs[k].else = els; els = ifs[k]; }
    return els;
  },

  // case (e) inside v, [lo:hi]: … endcase (IEEE 1800-2017 12.5.4, #8034), read after its 'inside': an if … else if chain
  // of its items' sets (insideExpr), its default the last else, the first item matching taken as a case's; `inside` on
  // the chain's head (a unique one's messages say case)
  caseInside(sel) {
    const items = [];
    let def = null;
    while (!this.is('endcase') && this.tok.t !== 'eof') {
      const loc = this.loc();
      if (this.accept('default')) { this.accept(':'); def = this.stmt(); continue; }
      const choices = [];
      do { choices.push(this.insideItem()); } while (this.accept(','));
      this.expect(':');
      items.push({ kind: 'if', cond: insideExpr(sel, choices), then: this.stmt(), else: null, loc });
    }
    this.expect('endcase');
    if (!items.length) return def || { kind: 'null' };
    for (let k = items.length - 1; k >= 0; k--) { items[k].else = def; def = items[k]; }
    def.inside = true;
    return def;
  },

  // foreach (a[i, j]) s (IEEE 1800-2017 12.7.3, #8034): a loop per variable named, over its dimension of a (the first
  // the first unpacked one), from its $left to its $right; each variable an int of the loop's own
  foreach() {
    this.svUse('foreach'); this.next(); this.expect('(');
    const name = this.hierName(), path = this.hierPath;
    const arr = path ? { op: 'ref', name, path } : { op: 'ref', name };
    this.expect('[');
    const vars = [];
    do { vars.push(this.tok.t === 'id' ? this.ident() : null); } while (this.accept(','));
    this.expect(']'); this.expect(')');
    let body = this.stmt();
    // (the loop as written, for an associative array's: its keys in order, elab-stmt.js, #8782)
    const foreach = { arr: structuredClone(arr), vars, body };
    const q = (f, d) => ({ op: 'call', name: f, args: [structuredClone(arr), { op: 'int', value: String(d) }] });
    const asg = (v, value) => ({ kind: 'assign', target: { op: 'ref', name: v }, value, nonblocking: false, delay: null });
    for (let d = vars.length; d >= 1; d--) {
      const v = vars[d - 1];
      if (!v) continue;
      const ref = { op: 'ref', name: v };
      const cond = { op: 'cond', cond: { op: 'binary', o: '>', a: q('$increment', d), b: { op: 'int', value: '0' } },
        then: { op: 'binary', o: '>=', a: ref, b: q('$right', d) }, else: { op: 'binary', o: '<=', a: ref, b: q('$right', d) } };
      const loop = { kind: 'for', init: asg(v, q('$left', d)), cond, step: asg(v, { op: 'binary', o: '-', a: ref, b: q('$increment', d) }), body };
      body = { kind: 'block', label: null, decls: [{ kind: 'signal', name: v, type: { kind: 'integer', range: null }, init: null, net: 'variable' }], stmts: [loop] };
    }
    return { ...body, foreach };
  },

  // do s while (c); (IEEE 1800-2017 12.7.5, #8665): s once, then again while c holds; a while loop whose condition a
  // flag of its own answers true the first time, c not evaluated then
  doWhile() {
    this.svUse('do … while'); this.next();
    const body = this.stmt();
    this.expect('while'); this.expect('(');
    const c = this.expr();
    this.expect(')'); this.expect(';');
    const first = '\u0000do', ref = { op: 'ref', name: first };
    const asg = bit => ({ kind: 'assign', target: ref, value: lit1(bit), nonblocking: false, delay: null });
    return {
      kind: 'block', label: null, decls: [{ kind: 'signal', name: first, type: { kind: 'integer', range: null }, init: null, net: 'variable' }],
      stmts: [asg('1'), { kind: 'while', cond: { op: 'cond', cond: ref, then: lit1('1'), else: c }, body: { kind: 'block', label: null, decls: [], stmts: [asg('0'), body] } }],
    };
  },

  // id '(' ... ')' ';' at statement level is a task call (not an assignment target)
  isTaskCall() {
    let depth = 0, k = this.i + 1;
    for (; k < this.toks.length; k++) {
      const t = this.toks[k];
      if (this.is('(', t)) depth++;   // (the operators: not a string ")", #8893)
      else if (this.is(')', t)) { depth--; if (depth === 0) break; }
      if (t.t === 'eof') return false;
    }
    return this.endsCall(k + 1);
  },

  // a module instance here: `name #(…` or `name inst (` (never a statement)
  isInstanceStart() {
    if (this.tok.t !== 'id' || this.isWord('return')) return false;   // (return f(x); in a block is a statement, #8665)
    if (this.is('#', this.peek())) return !(this.is('(', this.peek(2)) && this.is('::', this.afterParens(this.i + 2)));   // (not C #(T)::f();, #8665)
    return this.peek().t === 'id' && this.is('(', this.peek(2));
  },

  // after a task call: its ';', or the next statement on a later line (the ';' is missing)
  endsCall(k) {
    const t = this.toks[k];
    if (this.is(';', t) || (t.v === 'with' && (this.is('(', this.toks[k + 1]) || this.is('{', this.toks[k + 1])))) return true;   // (q.sort with (…);, #8782; h.randomize() with {…};, #8821)
    const starts = t.t === 'id' || t.t === 'kw' || t.t === 'sys' || ['#', '@', '->', '{'].some(v => this.is(v, t));
    return starts && t.line > this.toks[k - 1].line;
  },

  // a.b.t(…); / blk[1].t; at statement level: a call of a task of another scope
  /** Is it a.b(…). — a call, its result's method next (f().g(), #8665)? */
  callThenDot() {
    let k = this.i + 1;
    const T = j => this.toks[Math.min(j, this.toks.length - 1)];
    while ((this.is('.', T(k)) || this.is('::', T(k))) && T(k + 1).t === 'id') k += 2;
    if (!this.is('(', T(k))) return false;
    for (let depth = 0; k < this.toks.length; k++) {
      if (this.is('(', T(k))) depth++;
      else if (this.is(')', T(k)) && --depth === 0) break;
      else if (T(k).t === 'eof') return false;
    }
    return this.is('.', T(k + 1));
  },
  isHierTaskCall() {
    let k = this.i + 1;
    for (;;) {
      const t = this.toks[k];
      if ((this.is('.', t) || this.is('::', t)) && this.toks[k + 1].t === 'id') { k += 2; continue; }
      if (this.is('[', t)) { const e = this.closeBracket(k); if (e < 0) return false; k = e + 1; continue; }
      break;
    }
    if (this.endsCall(k)) return true;
    if (!this.is('(', this.toks[k])) return false;
    const save = this.i;
    this.i = k - 1;
    const r = this.isTaskCall();
    this.i = save;
    return r;
  },

  lvalue() {
    if (this.is('{')) {
      this.next();
      if (this.is('<<') || this.is('>>')) return this.stream();   // ({>> {a, b}} = e, #8665)
      const parts = [];
      do { parts.push(this.lvalue()); } while (this.accept(','));
      this.expect('}');
      return { op: 'concat', parts };
    }
    const name = this.hierName();
    const e = this.postfix(this.hierPath ? { op: 'ref', name, path: this.hierPath } : { op: 'ref', name });
    return e.op === 'index' ? this.selectChain(e) : e;   // (m[1][0].n = v, as it is read, #10528)
  },

  // a name, or a hierarchical name: a.b.c, blk[2].x, blk[i - 1].x (an instance of a generate loop,
  // an element of an array of structures). The text is the name (blk[2].x); this.hierPath is the
  // list of its parts { name, index } when an index is not a number (else null).
  hierName() {
    let n = this.ident();
    while (this.is('::') && this.peek().t === 'id') { this.next(); n += '::' + this.ident(); }   // p::name
    const path = [{ name: n, index: null }];
    let dyn = false;
    for (;;) {
      // (an array's reduction methods and, or, xor: keywords as gate names, #8782)
      if (this.is('.') && ['and', 'or', 'xor'].some(w => this.is(w, this.peek()))) { this.next(); const s = this.next().v; n += '.' + s; path.push({ name: s, index: null }); continue; }
      if (this.is('.') && this.peek().t === 'id') { this.next(); const s = this.ident(); n += '.' + s; path.push({ name: s, index: null }); continue; }
      if (this.is('[')) {
        const k = this.closeBracket(this.i);
        if (k > 0 && this.is('.', this.toks[k + 1]) && this.toks[k + 2].t === 'id') {
          this.next();
          const e = this.expr(); this.expect(']');
          path[path.length - 1].index = e;
          if (e.op === 'int') n += `[${e.value}]`;
          else { n += '[*]'; dyn = true; }
          continue;
        }
      }
      this.hierPath = dyn ? path : null;
      return n;
    }
  }
};
