// Silinx - the Verilog parser's covergroups (#8829; out of parser-refuse.js and the start-up, #9104): loaded with
// SystemVerilog's lazy modules (sv-interfaces.js re-exports coverMethods; sv-interfaces-lazy.js's svCoverParser), assigned
// to the parser's prototype by parser-refuse.js's covergroupDecl the first time a covergroup is read.

import { Sync } from './parser-defs.js';

// ===================================================================== covergroups
// SystemVerilog's covergroups read (#8829, #8664 phase 5; IEEE 1800-2017 19): `covergroup cg [@(event) | with function
// sample(args)]; … endgroup` in a module, a program or a package, its coverpoints, their bins, its crosses (their
// bins selected by binsof, part 2) and its options. A
// covergroup is read as a class (its type: handles, new, methods) with a `sample` method whose body is one statement,
// `cgsample`, that counts its bins (sv-cover.js); its sampling event, as a process of the module, `always @(event)`,
// whose `cgtick` samples the covergroup's instances. Transition bins, wildcard bins and a covergroup's
// arguments are refused for now, each one error at its line, the rest of the covergroup read. (A module of its own,
// loaded with SystemVerilog's other lazy modules, #9104: parser-refuse.js's covergroupDecl takes these methods.)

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
