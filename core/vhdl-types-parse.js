// The VHDL type pass's reader (#9697): the design units, the declarations and the statements (the expressions:
// core/vhdl-types-expr.js). Only what the types need is kept, as it is written, nothing lowered.
//
//   readVhdl(text) -> [unit]     throws VhdlSyntax on what it cannot read (the front end's to report)
//
// A unit: { k: 'entity' | 'arch' | 'package' | 'body', name, of (an architecture's entity), uses, decls, generics,
//   ports, items }. uses: the names of its use clauses, [name expression].
// A declaration: { k, name, line, … } with k: obj { cls, sub, init }, type { def }, subtype { sub }, fn { params, ret,
//   decls, body, op }, comp { generics, ports }, alias { sub, e }, attr { sub }, spec { e }, use { uses }, any.
// A type's def: { k: 'enum', lits }, { k: 'int' | 'real', r }, { k: 'phys', r, units }, { k: 'array', index, elem },
//   { k: 'record', fields: [{ name, sub }] }, { k: 'access' | 'file', sub }, { k: 'any' }.
// A statement (sequential and concurrent): { k, line, … } with k: if { branches: [{ c, decls, body }] }, case { e,
//   alts: [{ ch, decls, body }], matching }, for { v, r, decls, body }, while { c, body }, asg { t, alts: [{ e: [waves],
//   c }], after }, selasg { e, t, alts: [{ e, ch }] }, call { p }, wait { c, t }, assert { c, msg, sev }, report,
//   return { e }, exit { c }, process { decls, body }, block { decls, items, c }, inst { unit, name, generics, ports,
//   label, from: its label's line }.
import { Reader, VhdlSyntax } from './vhdl-types-expr.js';

export { VhdlSyntax };
const CLASSES = ['constant', 'signal', 'variable', 'file', 'shared'];

class VhdlFile extends Reader {
  file() {
    const units = [];
    let uses = [];
    while (this.tok.type !== 'eof') {
      if (this.accept('library')) { this.identList(); this.expect(';'); }
      else if (this.at('use')) uses.push(...this.use());
      else if (this.at('context')) {
        this.next(); this.name();
        // (a context declaration: its clauses are not followed; a reference to one, its packages unknown)
        if (this.accept('is')) { while (!this.accept('end')) this.next(); this.skipTo(';'); } else uses.push(this.node('any', this.tok));
        this.expect(';');
      } else {
        const u = this.unit();
        if (u) units.push({ ...u, uses });
        uses = [];
      }
    }
    return units;
  }

  use() {
    this.expect('use');
    const out = [];
    do out.push(this.name()); while (this.accept(','));
    this.expect(';');
    return out;
  }

  unit() {
    const t = this.tok;
    if (this.accept('entity')) {
      const u = this.node('entity', t, { name: this.ident(), ...(this.expect('is'), this.interface()), decls: [], items: [] });
      u.decls = this.decls();
      if (this.accept('begin')) u.items = this.concurrents();
      this.ending('entity');
      return u;
    }
    if (this.accept('architecture')) {
      const name = this.ident();
      this.expect('of');
      const of = this.name();
      this.expect('is');
      const decls = this.decls();
      this.expect('begin');
      const u = this.node('arch', t, { name, of: of.n, decls, items: this.concurrents() });
      this.ending('architecture');
      return u;
    }
    if (this.accept('package')) {
      const body = this.accept('body');
      const name = this.ident();
      this.expect('is');
      if (this.accept('new')) { this.skipTo(';'); this.next(); return this.node('package', t, { name, open: true, decls: [] }); }
      const generic = this.at('generic');
      if (generic) { this.next(); this.skipTo(';'); this.next(); }
      const u = this.node(body ? 'body' : 'package', t, { name, open: generic, decls: this.decls() });
      this.expect('end');
      if (this.accept('package')) this.accept('body');
      this.skipTo(';'); this.next();
      return u;
    }
    if (this.accept('configuration')) {   // (nothing of it is an expression the pass reads)
      for (let depth = 1; depth;) {
        if (this.accept('end')) { depth--; this.skipTo(';'); }
        else { if (this.at('for') || this.at('units')) depth++; if (this.next().type === 'eof') this.fail("'end'"); }
      }
      this.expect(';');
      return null;
    }
    return this.fail('a design unit');
  }
  ending(what) { this.expect('end'); this.accept(what); this.skipTo(';'); this.next(); }

  interface() {
    const out = { generics: [], ports: [] };
    if (this.accept('generic')) { out.generics = this.params(); this.expect(';'); }
    if (this.accept('port')) { out.ports = this.params(); this.expect(';'); }
    return out;
  }
  /** An interface list: [{ k: 'obj', name, cls, dir, sub, init }]. */
  params() {
    this.expect('(');
    const out = [];
    do {
      const t = this.tok;
      if (this.atAny('type', 'function', 'procedure', 'package', 'pure', 'impure')) {   // (VHDL-2008's generics: not followed)
        this.next();
        out.push(this.node('any', t, { name: this.tok.type === 'id' ? this.tok.value : '' }));
        this.skipTo(';', ')');
        continue;
      }
      const cls = CLASSES.find(c => this.accept(c)) || null;
      const names = this.identList();
      this.expect(':');
      const dir = ['in', 'out', 'inout', 'buffer', 'linkage'].find(d => this.accept(d)) || 'in';
      const sub = this.subtype();
      this.accept('bus');
      const init = this.accept(':=') ? this.expr() : null;
      for (const name of names) out.push(this.node('obj', t, { name, cls, dir, sub, init }));
    } while (this.accept(';'));
    this.expect(')');
    return out;
  }

  // ---------------------------------------------------------------- declarations
  decls() {
    const out = [];
    for (;;) {
      const t = this.tok;
      if (t.type === 'eof' || this.at('begin') || this.at('end')) return out;
      if (this.at('use')) { out.push(this.node('use', t, { uses: this.use() })); continue; }
      if (this.atAny('function', 'procedure', 'pure', 'impure')) { out.push(this.subprogram()); continue; }
      if (this.at('type')) { out.push(this.type()); continue; }
      if (this.atAny(...CLASSES)) { out.push(...this.objects()); continue; }
      if (this.accept('subtype')) {
        const name = this.ident();
        this.expect('is');
        out.push(this.node('subtype', t, { name, sub: this.subtype() }));
      } else if (this.accept('component')) {
        const name = this.ident();
        this.accept('is');
        out.push(this.node('comp', t, { name, ...this.interface() }));
        this.expect('end');
        this.accept('component');
        if (this.tok.type === 'id') this.next();
      } else if (this.accept('attribute')) {
        const name = this.ident();
        if (this.accept(':')) out.push(this.node('attr', t, { name, sub: this.subtype() }));
        else { this.skipTo('is'); this.next(); out.push(this.node('spec', t, { e: this.expr() })); }
      } else if (this.accept('alias')) {
        const name = this.tok.type === 'char' ? `'${this.next().value}'` : this.tok.type === 'str' ? `"${this.next().value.toLowerCase()}"` : this.ident();
        const sub = this.accept(':') ? this.subtype() : null;
        this.expect('is');
        out.push(this.node('alias', t, { name, sub, e: this.tok.type === 'char' ? this.primary() : this.name() }));
      } else if (this.accept('for')) {   // (a configuration specification)
        this.skipTo(';'); this.next();
        if (!this.at('end') || !Reader.is(this.peek(), 'for')) continue;
        this.next(); this.next();
      } else if (this.atAny('disconnect', 'group')) this.skipTo(';');
      else if (this.accept('package')) {   // (one in a package or a process: its names not followed)
        out.push(this.node('any', t, { name: this.at('body') ? '' : this.tok.value }));
        const isNew = Reader.is(this.peek(2), 'new');
        if (isNew) this.skipTo(';'); else { this.unitBody(); }
      } else this.fail('a declaration');
      this.expect(';');
    }
  }
  unitBody() {
    this.accept('body'); this.ident(); this.expect('is');
    if (this.accept('generic')) { this.skipTo(';'); this.next(); }
    this.decls();
    this.expect('end');
    this.skipTo(';');
  }

  objects() {
    const t = this.tok;
    const shared = this.accept('shared');
    const cls = this.next().value;
    const names = this.identList();
    this.expect(':');
    const sub = this.subtype();
    if (cls === 'signal' && (this.accept('register') || this.accept('bus'))) { /* a guarded signal */ }
    let init = null;
    if (cls === 'file') this.skipTo(';');   // (open mode is "name")
    else if (this.accept(':=')) init = this.expr();
    this.expect(';');
    return names.map(name => this.node('obj', t, { name, cls, shared, sub, init }));
  }

  type() {
    const t = this.expect('type');
    const name = this.ident();
    if (this.accept(';')) return this.node('type', t, { name, def: null });
    this.expect('is');
    const def = this.typeDef();
    this.expect(';');
    return this.node('type', t, { name, def });
  }
  typeDef() {
    if (this.accept('(')) {
      const lits = [];
      do { const l = this.next(); lits.push(l.type === 'char' ? `'${l.value}'` : l.value); } while (this.accept(','));
      this.expect(')');
      return { k: 'enum', lits };
    }
    if (this.accept('array')) {
      const index = this.args().map(a => a.e);
      this.expect('of');
      return { k: 'array', index, elem: this.subtype() };
    }
    if (this.accept('range')) {
      const r = this.range();
      if (!this.accept('units')) return { k: 'range', r };
      const units = [];
      while (!this.accept('end')) { units.push(this.ident()); if (this.accept('=')) this.primary(); this.expect(';'); }
      this.expect('units');
      if (this.tok.type === 'id') this.next();
      return { k: 'phys', r, units };
    }
    if (this.accept('record')) {
      const fields = [];
      while (!this.accept('end')) {
        const names = this.identList();
        this.expect(':');
        const sub = this.subtype();
        this.expect(';');
        for (const name of names) fields.push({ name, sub });
      }
      this.expect('record');
      if (this.tok.type === 'id') this.next();
      return { k: 'record', fields };
    }
    if (this.accept('access')) return { k: 'access', sub: this.subtype() };
    if (this.accept('file')) { this.expect('of'); return { k: 'file', sub: this.subtype() }; }
    if (this.accept('protected')) {
      this.accept('body');
      this.decls();
      this.expect('end'); this.expect('protected');
      this.accept('body');
      if (this.tok.type === 'id') this.next();
      return { k: 'any' };
    }
    return this.fail('a type');
  }

  subprogram() {
    const t = this.tok;
    this.accept('pure') || this.accept('impure');
    const fn = this.accept('function');
    if (!fn) this.expect('procedure');
    const name = this.tok.type === 'str' ? `"${this.next().value.toLowerCase()}"` : this.ident();
    if (this.at('is') && Reader.is(this.peek(), 'new')) { this.skipTo(';'); this.next(); return this.node('any', t, { name }); }   // (is new: a generic one's)
    this.accept('parameter');
    const params = this.at('(') ? this.params() : [];
    const ret = fn ? (this.expect('return'), this.subtype()) : null;
    if (this.accept(';')) return this.node('fn', t, { name, params, ret, decls: null, body: null });
    this.expect('is');
    const decls = this.decls();
    this.expect('begin');
    const body = this.statements();
    this.expect('end');
    this.accept('function') || this.accept('procedure');
    if (this.tok.type === 'id' || this.tok.type === 'str') this.next();
    this.expect(';');
    return this.node('fn', t, { name, params, ret, decls, body });
  }

  // ------------------------------------------------------- sequential statements
  statements() {
    const out = [];
    while (!this.atAny('end', 'elsif', 'else', 'when') && this.tok.type !== 'eof') out.push(this.statement());
    return out;
  }
  label() {
    if (this.tok.type !== 'id' || !Reader.is(this.peek(), ':')) return null;
    const l = this.next().value;
    this.next();
    return l;
  }
  statement() {
    this.label();
    const t = this.tok;
    const s = this.compound(t) || this.simpleStatement(t);
    this.expect(';');
    return s;
  }
  compound(t) {
    if (this.accept('if')) {
      const branches = [];
      do {
        const c = this.expr();
        this.expect('then');
        branches.push({ c, body: this.statements() });
      } while (this.accept('elsif'));
      if (this.accept('else')) branches.push({ c: null, body: this.statements() });
      this.expect('end'); this.expect('if');
      if (this.tok.type === 'id') this.next();
      return this.node('if', t, { branches });
    }
    if (this.accept('case')) {
      const matching = this.accept('?');
      const e = this.expr();
      this.expect('is');
      const alts = this.alternatives(() => ({ body: this.statements() }));
      this.expect('end'); this.expect('case');
      this.accept('?');
      if (this.tok.type === 'id') this.next();
      return this.node('case', t, { e, matching, alts });
    }
    let s = null;
    if (this.accept('for')) {
      const v = this.ident();
      this.expect('in');
      s = this.node('for', t, { v, r: this.choice(), decls: [] });
    } else if (this.accept('while')) s = this.node('while', t, { c: this.expr() });
    else if (!this.at('loop')) return null;
    s ||= this.node('while', t, { c: null });
    this.expect('loop');
    s.body = this.statements();
    this.expect('end'); this.expect('loop');
    if (this.tok.type === 'id') this.next();
    return s;
  }
  /** when choice | choice => what: [{ ch, … }] */
  alternatives(what) {
    const alts = [];
    while (this.accept('when')) {
      this.label();
      const ch = [this.choice()];
      while (this.accept('|')) ch.push(this.choice());
      this.expect('=>');
      alts.push({ ch, ...what() });
    }
    return alts;
  }
  simpleStatement(t) {
    if (this.accept('null')) return this.node('null', t);
    if (this.accept('return')) return this.node('return', t, { e: this.at(';') || this.at('when') ? null : this.expr(), c: this.accept('when') ? this.expr() : null });
    if (this.accept('exit') || this.accept('next')) {
      if (this.tok.type === 'id') this.next();
      return this.node('exit', t, { c: this.accept('when') ? this.expr() : null });
    }
    if (this.at('assert') || this.at('report')) return this.assertion(t);
    if (this.accept('wait')) {
      const w = this.node('wait', t, { c: null, t: null });
      if (this.accept('on')) do this.name(); while (this.accept(','));
      if (this.accept('until')) w.c = this.expr();
      if (this.accept('for')) w.t = this.expr();
      return w;
    }
    return this.assignment(t);
  }
  assertion(t) {
    let c = null, msg = null, sev = null;
    if (this.accept('assert')) {
      if (this.atWord('always') || this.atWord('never') || this.atWord('next')) { this.skipTo(';'); return this.node('null', t); }   // (PSL)
      c = this.expr();
    }
    if (this.accept('report')) msg = this.expr();
    if (this.accept('severity')) sev = this.expr();
    return this.node('assert', t, { c, msg, sev });
  }

  /** An assignment (of a signal or a variable, sequential or concurrent, with its conditions) or a procedure's call. */
  assignment(t) {
    if (this.accept('with')) {
      const e = this.expr();
      this.expect('select');
      const matching = this.accept('?');
      const target = this.at('(') ? this.parenthesis() : this.name();
      const alts = [];
      if (!this.accept('<=')) this.expect(':=');
      this.options();
      do {
        const v = this.waves();
        this.expect('when');
        const ch = [this.choice()];
        while (this.accept('|')) ch.push(this.choice());
        alts.push({ e: v, ch });
      } while (this.accept(','));
      return this.node('selasg', t, { e, matching, t: target, alts });
    }
    const target = this.at('(') ? this.parenthesis() : this.name();
    if (!this.accept('<=') && !this.accept(':=')) return this.node('call', t, { p: target });
    // (force and release, VHDL-2008's)
    if (this.atWord('release')) { this.skipTo(';'); return this.node('null', t); }
    if (this.atWord('force') && !Reader.is(this.peek(), ';')) { this.next(); this.accept('in') || this.accept('out'); }
    this.options();
    const alts = [];
    do {
      const e = this.waves();
      alts.push({ e, c: this.accept('when') ? this.expr() : null });
    } while (this.accept('else'));
    return this.node('asg', t, { t: target, alts });
  }
  options() {
    if (this.accept('guarded')) { /* a block's guard */ }
    if (this.accept('reject')) this.expr();
    this.accept('transport') || this.accept('inertial');
  }
  /** A waveform: [{ e, after }] ([]: unaffected). */
  waves() {
    if (this.accept('unaffected')) return [];
    const out = [];
    do out.push({ e: this.expr(), after: this.accept('after') ? this.expr() : null });
    while (this.accept(','));
    return out;
  }

  // ------------------------------------------------------- concurrent statements
  concurrents() {
    const out = [];
    while (!this.atAny('end', 'elsif', 'else', 'when') && this.tok.type !== 'eof') out.push(this.concurrent());
    return out;
  }
  concurrent() {
    const start = this.tok, label = this.label();
    this.accept('postponed');
    const t = this.tok;
    const s = this.concurrentAt(t, label);
    if (s?.k === 'inst') Object.assign(s, { label, from: start.line });
    this.expect(';');
    return s;
  }
  concurrentAt(t, label) {
    if (this.accept('process')) {
      if (this.accept('(')) { this.skipTo(')'); this.next(); }
      this.accept('is');
      const decls = this.decls();
      this.expect('begin');
      const body = this.statements();
      this.expect('end'); this.accept('postponed'); this.expect('process');
      if (this.tok.type === 'id') this.next();
      return this.node('process', t, { decls, body });
    }
    if (this.accept('block')) {
      const c = this.accept('(') ? this.expr() : null;
      if (c) this.expect(')');
      this.accept('is');
      const io = [];
      while (this.atAny('generic', 'port')) {
        this.next();
        if (this.accept('map')) this.args(); else io.push(...this.params());
        this.expect(';');
      }
      const decls = [...io, ...this.decls()];
      this.expect('begin');
      const items = this.concurrents();
      this.expect('end'); this.expect('block');
      if (this.tok.type === 'id') this.next();
      return this.node('block', t, { decls, items, c });
    }
    if (this.accept('for')) {
      const v = this.ident();
      this.expect('in');
      const r = this.choice();
      this.expect('generate');
      const s = this.node('for', t, { v, r, ...this.generated(), generate: true });
      this.endGenerate();
      return s;
    }
    if (this.accept('if')) {
      const branches = [];
      do {
        this.label();
        const c = this.expr();
        this.expect('generate');
        branches.push({ c, ...this.generated() });
      } while (this.accept('elsif'));
      if (this.accept('else')) { this.label(); this.expect('generate'); branches.push({ c: null, ...this.generated() }); }
      this.endGenerate();
      return this.node('if', t, { branches, generate: true });
    }
    if (this.accept('case')) {
      const e = this.expr();
      this.expect('generate');
      const alts = this.alternatives(() => this.generated());
      this.endGenerate();
      return this.node('case', t, { e, matching: false, alts, generate: true });
    }
    if (this.at('assert')) return this.assertion(t);
    if (this.atAny('entity', 'component', 'configuration')) return this.instance(t, this.next().value);
    if (label && this.tok.type === 'id') {
      let n = 1;
      while (Reader.is(this.peek(n), '.')) n += 2;
      if (['generic', 'port', ';'].some(w => Reader.is(this.peek(n), w))) return this.instance(t, 'component');
    }
    return this.assignment(t);
  }
  /** A generate's body: { decls, body }. */
  generated() {
    let decls = [];
    if (this.atAny('begin', 'use', 'function', 'procedure', 'pure', 'impure', 'type', 'subtype', 'component', 'attribute', 'alias', ...CLASSES)) {
      decls = this.decls();
      this.expect('begin');
    }
    const body = this.concurrents();
    // (VHDL-2008's own end of a branch: end; or end label;)
    if (this.at('end') && !Reader.is(this.peek(), 'generate')) { this.next(); if (this.tok.type === 'id') this.next(); this.expect(';'); }
    return { decls, body };
  }
  endGenerate() { this.expect('end'); this.expect('generate'); if (this.tok.type === 'id') this.next(); }

  instance(t, unit) {
    // (its name with no suffix read: `entity work.e(rtl)`)
    let name = this.ident();
    while (this.accept('.')) name = this.ident();
    if (this.at('(')) { this.next(); this.ident(); this.expect(')'); }
    const generics = this.accept('generic') ? (this.expect('map'), this.args()) : [];
    const ports = this.accept('port') ? (this.expect('map'), this.args()) : [];
    return this.node('inst', t, { unit, name, generics, ports });
  }
}

/** The design units of a VHDL file's text. */
export const readVhdl = text => new VhdlFile(text).file();
/** Declarations alone, as a package's (core/vhdl-types-std.js: the standard packages'). */
export const readDecls = text => new VhdlFile(text).decls();
