// Silinx - the Verilog parser's generate blocks, functions and instances (#405: out of core/verilog/parser.js):
// generate blocks, loops, case and if; functions and tasks with their local variables; gate and module instances.
import { Sync, TYPEWORDS } from './parser-defs.js';

/** Parser's methods of this part, assigned to its prototype by parser.js. */
export const itemMethods = {
  // a generate block: begin [: name] items end [: name], or a single item (its own scope)
  genBlock() {
    let label = null;
    const items = [], decls = [];
    this.beginGenScope();
    this.blockDepth++;
    try {
      if (this.accept('begin')) {
        if (this.accept(':')) label = this.ident();
        while (!this.is('end') && this.tok.t !== 'eof') this.moduleItem(items, decls, false);
        this.expect('end');
        if (this.accept(':')) this.ident();
      } else this.moduleItem(items, decls, false);
    } finally {
      this.blockDepth--;
    }
    this.endGenScope(items, decls);
    return { label, items, decls };
  },

  genFor(n = 0) {
    const loc = this.loc();
    this.expect('for'); this.expect('(');
    this.accept('genvar');
    const v = this.ident(); this.expect('='); const init = this.expr(); this.expect(';');
    const cond = this.expr(); this.expect(';');
    const { v: sv, value: step } = this.loopStep();
    if (sv !== v) this.error('generate loop step must assign the loop variable');
    this.expect(')');
    const blk = this.genBlock();
    const node = { kind: 'generate_for', label: blk.label, var: v, init, cond, step, decls: blk.decls, items: blk.items, loc };
    if (!blk.label) this.autoLabel(node, 'label', n);
    return node;
  },

  // a loop's step: { v, value }, its variable and the value assigned to it (++i and --i too, #8665)
  loopStep() {
    if (!this.is('++') && !this.is('--')) { const v = this.ident(); return { v, value: this.stepValue(v) }; }
    const o = this.next().v[0], v = this.ident();
    return { v, value: { op: 'binary', o, a: { op: 'ref', name: v }, b: { op: 'int', value: '1' } } };
  },
  // after `i` in a step: `= expr`, `++`, `--`, `+= e`, `-= e`
  stepValue(v) {
    const ref = { op: 'ref', name: v };
    if (this.accept('=')) return this.expr();
    if (this.accept('++')) return { op: 'binary', o: '+', a: ref, b: { op: 'int', value: '1' } };
    if (this.accept('--')) return { op: 'binary', o: '-', a: ref, b: { op: 'int', value: '1' } };
    if (this.accept('+=')) return { op: 'binary', o: '+', a: ref, b: this.expr() };
    if (this.accept('-=')) return { op: 'binary', o: '-', a: ref, b: this.expr() };
    this.error('expected loop step assignment'); throw new Sync();
  },

  // case generate: a chain of if-generates on `expr == choice` (elseChain: the else branch is the
  // next alternative, in the same scope); the default is the last else branch
  genCase(n = 0) {
    const loc = this.loc();
    this.expect('case'); this.expect('(');
    const sel = this.expr(); this.expect(')');
    const alts = [];
    let def = null;
    while (!this.is('endcase') && this.tok.t !== 'eof') {
      if (this.accept('default')) { this.accept(':'); def = this.genBlock(); continue; }
      const choices = [];
      do { choices.push(this.expr()); } while (this.accept(','));
      this.expect(':');
      alts.push({ choices, blk: this.genBlock() });
    }
    this.expect('endcase');
    if (!alts.length) alts.push({ choices: [], blk: { label: null, items: [], decls: [] } });
    let next = null;
    for (let k = alts.length - 1; k >= 0; k--) {
      const { choices, blk } = alts[k];
      const cond = choices.length ? choices.map(c => ({ op: 'binary', o: '==', a: sel, b: c })).reduce((x, y) => ({ op: 'binary', o: '||', a: x, b: y })) : { op: 'int', value: '0' };
      const node = { kind: 'generate_if', label: blk.label, cond, then: blk.items, else: [], decls: blk.decls, loc };
      if (!blk.label) this.autoLabel(node, 'label', n);
      if (next) { node.else = [next]; node.elseChain = true; }
      else if (def) {
        node.else = def.items; node.elseDecls = def.decls; node.elseLabel = def.label;
        if (!def.label) this.autoLabel(node, 'elseLabel', n);
      }
      next = node;
    }
    return next;
  },

  // if … else if …: the chain's branches read in a loop (#3500), each else if the next branch of the same construct
  // (same number, same scope), its node the else of the one before
  genIf(n = 0) {
    let first = null, prev = null;
    for (;;) {
      const loc = this.loc();
      this.expect('if'); this.expect('(');
      const cond = this.expr(); this.expect(')');
      const thenB = this.genBlock();
      const node = { kind: 'generate_if', label: thenB.label, cond, then: thenB.items, else: [], decls: thenB.decls, loc };
      if (!thenB.label) this.autoLabel(node, 'label', n);
      if (prev) { prev.else = [node]; prev.elseChain = true; } else first = node;
      prev = node;
      if (!this.accept('else')) break;
      if (this.is('if')) continue;
      const b = this.genBlock();
      node.else = b.items; node.elseDecls = b.decls; node.elseLabel = b.label;
      if (!b.label) this.autoLabel(node, 'elseLabel', n);
      break;
    }
    return first;
  },

  // automatic / static before a declaration of a block or a subprogram (SystemVerilog)
  lifetime() {
    const w = t => t.v === 'automatic' || t.v === 'static';
    if (w(this.tok) && (this.tok.t === 'kw' || this.tok.t === 'id') && this.peek().t !== 'op') return this.next().v;
    return null;
  },
  // the variables of a block or a subprogram; an automatic one's initializer is an assignment at each
  // entry (decls.inits), a static one's is its initial value (constant: evaluated once, before time 0)
  localVars(decls, life) {
    const n0 = decls.length;
    this.netDecl([], decls, true);
    const auto = life === 'automatic' || (life == null && this.autoScope);
    for (const d of decls.slice(n0)) {
      if (d.kind !== 'signal') continue;
      if (life) d.lifetime = life;
      if (auto && d.init) {
        (decls.inits || (decls.inits = [])).push({ kind: 'assign', target: { op: 'ref', name: d.name }, value: d.init, nonblocking: false, delay: null, loc: d.loc });
        d.init = null;
      }
    }
  },

  funcDecl() {
    const loc = this.loc();
    const kind = this.next().v;
    const automatic = !!this.accept('automatic');
    const outerAuto = this.autoScope;
    this.autoScope = automatic;
    try { return this.funcBody(loc, kind, automatic); } finally { this.autoScope = outerAuto; }
  },
  // (proto: a prototype, its header alone: a class's pure virtual method, #8804)
  funcBody(loc, kind, automatic, proto = false) {
    let returnType = null;
    if (kind === 'function') {
      if (this.isWord('void')) this.next();
      // (an extern constructor's body, function C::new(…): no return type, IEEE 1800-2017 8.24, #8665)
      else if (this.tok.t === 'id' && this.is('::', this.peek()) && this.peek(2).v === 'new' && this.is('(', this.peek(3)));
      else if (this.tok.t === 'id' && !this.is(';', this.peek()) && !this.is('(', this.peek()) && !this.is('.', this.peek()) && !(this.is('::', this.peek()) && ['(', ';'].some(v => this.is(v, this.peek(3))))) returnType = this.dataType();   // int f, my_t f (not C::f)
      else { this.accept('reg'); this.accept('logic'); returnType = this.dataType(); }
    }
    let name = this.ident();
    if (this.is('::') && this.peek().t === 'id') { this.next(); name += '::' + this.ident(); automatic = this.autoScope = true; }   // (a class's extern method's body, #8804: automatic, as its methods, #8665)
    const params = [], decls = [];
    const parseType = () => {
      this.accept('reg'); this.accept('wire'); this.accept('logic');
      if (this.isWord('var')) this.next();
      // (a parameter named like a type word: input bit)
      if (this.tok.t === 'id' && (TYPEWORDS.has(this.tok.v) || this.typeNames.has(this.tok.v)) && [',', ')', ';'].includes(this.peek().v)) return { kind: 'logic', range: null, signed: false };
      return this.dataType();
    };
    // (ref, IEEE 1800-2017 13.5.2, #8665: the argument itself, read and written as an inout's, copied in and back;
    // const ref: an input's)
    const word = v => this.is(v) || this.isWord(v);
    const isDir = () => this.isAny('input', 'output', 'inout') || word('ref') || (word('const') && (this.is('ref', this.peek()) || this.isWord('ref', this.peek())));
    const parseParamGroup = () => {
      const konst = word('const') ? !!this.next() : false;
      const d = this.next().v;
      const dir = d === 'input' || konst ? 'in' : d === 'output' ? 'out' : 'inout';
      return { dir, type: parseType(), ...(d === 'ref' ? { ref: true } : {}) };
    };
    if (this.accept('(')) { // ANSI style
      if (!this.is(')')) {
        let cur = { dir: 'in', type: { kind: 'logic', range: null, signed: false } };
        do {
          if (isDir()) cur = parseParamGroup();
          // a type without a direction: the direction of the parameter before (input first)
          else if (this.isAny('integer', 'reg', 'logic', 'signed', 'time', 'real', '[') || this.isTypeStart()) cur = { dir: cur.dir, type: parseType() };
          // (an unpacked array argument, int a[4], int a[3:0], as a typedef's: the DPI's C arrays, #8852)
          const name = this.ident(), dims = this.is('[') ? this.unpackedDims() : [];
          let type = cur.type;
          for (let k = dims.length - 1; k >= 0; k--) type = { kind: 'array', range: dims[k], elem: type };
          // (its default value, IEEE 1800-2017 13.5.3: a call that leaves the argument out takes it, #8665)
          params.push({ name, ...cur, type, ...(this.accept('=') ? { default: this.expr() } : {}) });
        } while (this.accept(','));
      }
      this.expect(')');
    }
    // (a covergroup's arguments, #8829: its header alone, no ';' after it)
    if (proto === 'header') return { kind, name, params, loc };
    this.expect(';');
    if (proto) return { kind, name, params, returnType, decls, body: null, loc, automatic, ...(kind === 'function' ? { retVar: name } : {}) };
    for (;;) {
      if (this.isAny('input', 'output', 'inout')) {
        const g = parseParamGroup();
        do { params.push({ name: this.ident(), ...g }); } while (this.accept(','));
        this.expect(';');
      } else if (this.isAny('parameter', 'localparam')) {
        this.next(); const { type } = this.paramType();
        do { const n = this.ident(); this.expect('='); decls.push({ kind: 'const', name: n, type, value: this.expr(), loc: this.loc() }); } while (this.accept(','));
        this.expect(';');
      } else if (this.isAny('reg', 'integer', 'logic', 'real', 'time') || this.isTypeStart() || (['automatic', 'static'].includes(this.tok.v) && this.peek().t !== 'op')) {
        const life = this.lifetime();
        this.localVars(decls, life || (automatic ? 'automatic' : null));
      } else if (this.is('event')) this.eventDecls(decls);
      else if (this.isWord('typedef')) this.typedef(decls);
      else break;
    }
    const body = [...(decls.inits || [])];
    delete decls.inits;
    while (!this.isAny('endfunction', 'endtask', 'endmodule') && this.tok.t !== 'eof') { const i0 = this.i; body.push(this.stmt()); if (this.i === i0) break; }
    if (this.isAny('endfunction', 'endtask')) this.next(); else this.error(`expected '${kind === 'task' ? 'endtask' : 'endfunction'}' but found '${this.tok.v || this.tok.t}'`);
    this.endLabel(name);   // (endfunction : f, IEEE 1800-2017 13.4, #8665)
    // `input [4:0] r; reg [4:0] r;` / `input x; integer x;`: the second declaration gives the
    // argument's type (it does not declare a variable of its own)
    for (let k = decls.length - 1; k >= 0; k--) {
      const d = decls[k], p = d.kind === 'signal' && params.find(q => q.name === d.name);
      if (!p) continue;
      if (d.type.kind !== 'logic' || d.type.range || !p.type.range) p.type = { ...d.type, signed: d.type.signed || p.type.signed };
      decls.splice(k, 1);
    }
    for (const d of decls) if (d.kind === 'signal') d.net = 'variable';
    const fn = { kind, name, params, returnType, decls, body, loc, automatic };
    if (kind === 'function') fn.retVar = name;
    return fn;
  },

  gateInst(items) {
    const loc = this.loc();
    const g = this.next().v;
    const delay = this.netDelay();
    do {
      if (this.tok.t === 'id') this.next(); // instance name (optional)
      this.expect('(');
      const args = [];
      do { args.push(this.expr()); } while (this.accept(','));
      this.expect(')');
      const out = args[0], ins = args.slice(1);
      let value, off = true;   // (off: the side of a tri-state gate's value that is z when it is disabled)
      if (g === 'not' || g === 'buf') {
        // not / buf: every terminal but the last is an output (not (o1, o2, i))
        const i = args[args.length - 1];
        for (const o of args.slice(0, -1)) items.push({ kind: 'assign', target: o, value: g === 'not' ? { op: 'unary', o: '~', a: i } : i, ...delay, loc, gate: true });
        continue;
      } else if (g.includes('if')) {   // bufif1 (out, in, enable): in when enabled, z otherwise
        const d = g.startsWith('not') ? { op: 'unary', o: '~', a: ins[0] } : ins[0];
        const z = { op: 'lit', bits: 'z', signed: false, sized: true };
        off = g.endsWith('1') ? 'b' : 'a';
        value = off === 'b' ? { op: 'cond', cond: ins[1], then: d, else: z } : { op: 'cond', cond: ins[1], then: z, else: d };
      } else {
        const o = { and: '&', or: '|', xor: '^', nand: '&', nor: '|', xnor: '^' }[g];
        value = ins.reduce((acc, e) => ({ op: 'binary', o, a: acc, b: e }));
        if (g[0] === 'n' || g === 'xnor') value = { op: 'unary', o: '~', a: value };
      }
      items.push({ kind: 'assign', target: out, value, ...delay, loc, gate: off });
    } while (this.accept(','));
    this.expect(';');
  },

  // Verilog's pullup and pulldown (IEEE 1364-2005 7.8, #11221), with a name or not; with named connections, a cell of that name (Xilinx's PULLUP)
  isPull() {
    if (this.tok.v !== 'pullup' && this.tok.v !== 'pulldown') return false;
    let k = this.i + 1;
    if (this.toks[k]?.t === 'id') k++;
    if (this.is('[', this.toks[k]) || this.is('#', this.peek())) return true;
    return this.is('(', this.toks[k]) && !this.is('.', this.toks[k + 1]);
  },
  pullInst(items) {
    const g = this.next().v, level = g === 'pullup' ? '1' : '0', OWN = new RegExp(`^(supply|strong|pull|weak)${level}$`);
    let strong = false;
    if (this.is('#')) { this.error(`${g} has no delay`); this.netDelay(); }
    if (this.is('(') && /^(supply|strong|pull|weak|highz)[01]$/.test(this.peek().v)) {   // (its strength: the one of its level counts)
      this.next();
      const given = [];
      do { given.push(this.next().v); } while (this.accept(','));
      this.expect(')');
      const own = given.find(s => OWN.test(s));
      if (!own) this.error(`${g}: its strength must have one of ${level}: (pull${level}), (strong${level})…`);
      strong = /^(strong|supply)/.test(own ?? '') && own.slice(0, -1);
    }
    do {
      const loc = this.loc();
      if (this.tok.t === 'id') this.next();
      const array = this.optRange();   // (pullup p [3:0] (b);)
      this.expect('(');
      const target = this.expr();
      if (this.is(',')) { this.error(`${g} has one terminal`); while (this.accept(',')) this.expr(); }
      this.expect(')');
      items.push({ kind: 'assign', target, value: { op: 'lit', bits: level, signed: false, sized: true }, delay: null, loc, gate: true, pull: { g, strong, array } });
    } while (this.accept(','));
    this.expect(';');
  },

  instance(items) {
    const loc = this.loc(), attrs = this.tok.attrs;   // (attrs: an I/O buffer's settings, #10901)
    const module = this.ident();
    const params = [];
    if (this.accept('#')) {
      if (this.is('(')) {
        this.next();
        if (!this.is(')')) {
          do {
            const at = this.loc();
            if (this.accept('.')) {
              const n = this.ident(); this.expect('(');
              params.push({ name: n, value: this.is(')') ? null : this.expr(), loc: at });
              this.expect(')');
            } else params.push({ name: null, value: this.expr(), loc: at });
          } while (this.accept(','));
        }
        this.expect(')');
      } else params.push({ name: null, value: this.primary() });
    }
    do {
      const iloc = this.loc();
      const name = this.ident();
      const array = this.optRange();   // an array of instances: u [3:0] (…)
      this.expect('(');
      const conns = [];
      if (!this.is(')')) {
        do {
          if (this.accept('.')) {
            if (this.is('*')) { this.svUse('.*'); this.next(); conns.push({ port: '*', expr: null }); continue; }
            const port = this.ident();
            if (this.accept('(')) {
              conns.push({ port, expr: this.is(')') ? null : this.expr() });
              this.expect(')');
            } else conns.push({ port, expr: { op: 'ref', name: port } }); // .name shorthand
          } else if (this.is(',') || this.is(')')) conns.push({ port: null, expr: null });
          else conns.push({ port: null, expr: this.expr() });
        } while (this.accept(','));
      }
      this.expect(')');
      items.push({ kind: 'instance', name, module, params, conns, loc: items.length && name !== undefined ? iloc : loc, ...(array ? { array } : {}), ...(attrs ? { attrs } : {}) });
    } while (this.accept(','));
    this.expect(';');
  },

  // The delay of a gate or a continuous assignment, if it has one: delays: its rise, fall and turn-off ones, when it gives two or three (#11153)
  netDelay() {
    if (!this.accept('#')) return { delay: null };
    const more = [], delay = this.delayValue(more);
    return more.length ? { delay, delays: [delay, ...more] } : { delay };
  },

  // more: given the delays after the first
  delayValue(more = []) {
    if (this.accept('(')) { const e = this.expr(); while (more.length < 2 && this.accept(',')) more.push(this.expr()); this.expect(')'); return e; }
    // a name is the delay, never called: in `x <= #Tp (a) ? b : c` the parenthesis starts the expression (#373)
    if (this.tok.t === 'id' && this.is('(', this.peek())) { const name = this.tok.v; this.next(); return { op: 'ref', name }; }
    return this.primary();
  }
};
