// silinx-pic24/pic16-cc - a source's tokens read as C (#10325): its variables and its functions, each function's statements with
// their expressions' trees (tree.js). An error is said on its line and the reading goes on at the next statement.

import { charValue, intValue } from './lex.js';
import { CompileError } from './report.js';
import { Expressions } from './parse-expr.js';
import { I16, STDINT, VOID, typeOf } from './types.js';
import { cast, constant, isConst } from './tree.js';

const TYPE_WORDS = ['void', 'char', 'short', 'int', 'long', 'signed', 'unsigned', '_Bool', '__bit'];
const QUALIFIERS = ['const', 'volatile', 'static', 'extern', 'register', 'auto', 'typedef', 'inline'];
// (what C has and this compiler has not, or not yet: said by its name)
const NOT_YET = { struct: 'struct', union: 'union', enum: 'enum', switch: 'switch', case: 'switch', default: 'switch', __interrupt: 'an interrupt function', interrupt: 'an interrupt function', __int24: '__int24', __uint24: '__uint24' };
const NEVER = {
  float: 'float is not supported: work in integers of a smaller unit, millivolts for volts', double: 'double is not supported: work in integers of a smaller unit, millivolts for volts',
  asm: 'assembly in C is not supported, but NOP(), CLRWDT() and SLEEP()', __asm: 'assembly in C is not supported, but NOP(), CLRWDT() and SLEEP()',
  __at: '__at is not supported: the compiler places the variables', __eeprom: '__eeprom is not supported', __persistent: '__persistent is not supported',
};

export class Parser extends Expressions {
  /** pre: a source's (pre.js); names: its chip's (names.js); shared: the program's names, of every source ({ names }). */
  constructor(pre, { names, shared, report, file }) {
    super();
    Object.assign(this, { list: pre.out, i: 0, headers: pre.headers, chip: names, shared, report, file });
    this.scopes = [new Map()];
    this.functions = [];
    this.last = pre.out.at(-1) ?? { file, line: 1, t: '' };
  }

  // ---- the tokens
  get t() { return this.list[this.i] ?? { k: 'end', t: 'the end of the file', file: this.last.file, line: this.last.line }; }
  is(text) { const t = this.list[this.i]; return t?.t === text && (t.k === 'p' || t.k === 'id'); }
  take(text) { if (!this.is(text)) return null; return this.list[this.i++]; }
  need(text, after = '') { return this.take(text) ?? this.fail(`${text} is missing${after} before ${this.said()}`); }
  said(t = this.t) { return t.k === 'end' ? t.t : `'${t.t}'`; }
  fail(text, at = this.t) { throw new CompileError(at, text); }
  recover(e) { if (!(e instanceof CompileError)) throw e; this.report.error(e.at, e.message); }
  refuse(t = this.t) {
    if (t.k !== 'id') return;
    if (Object.hasOwn(NOT_YET, t.t)) this.fail(`${NOT_YET[t.t]} is not supported yet`, t);
    if (Object.hasOwn(NEVER, t.t)) this.fail(NEVER[t.t], t);
  }

  // ---- the names
  find(name) {
    for (let i = this.scopes.length - 1; i >= 0; i--) if (this.scopes[i].has(name)) return this.scopes[i].get(name);
    return null;
  }
  get xc() { return this.headers.has('xc.h'); }

  startsType(t = this.t) {
    if (t.k !== 'id') return false;
    if (TYPE_WORDS.includes(t.t) || QUALIFIERS.includes(t.t)) return true;
    const s = this.find(t.t);
    if (s) return s.kind === 'type';
    return Object.hasOwn(STDINT, t.t) && this.headers.has('stdint.h');
  }

  /** A declaration's specifiers: { type, const, volatile, static, extern, typedef }. */
  specifiers() {
    const at = this.t, words = [], q = {};
    let type = null;
    for (;;) {
      const t = this.t;
      this.refuse();
      if (t.k !== 'id') break;
      if (QUALIFIERS.includes(t.t)) { q[t.t] = true; this.i++; continue; }
      if (TYPE_WORDS.includes(t.t)) {
        if (t.t === 'long' && words.includes('long')) this.fail('long long is not supported');
        words.push(t.t); this.i++; continue;
      }
      if (type || words.length || !this.startsType()) break;
      type = this.find(t.t)?.type ?? STDINT[t.t];
      this.i++;
    }
    if (words.length) type = type ? null : typeOf(words);
    if (!type) {
      if (words.length) this.fail(`'${words.join(' ')}' is no type`, at);
      if (this.t.k === 'id' && Object.hasOwn(STDINT, this.t.t)) this.fail(`${this.t.t} needs #include <stdint.h>`);
      if (this.t.k === 'id' && this.t.t === 'bool') this.fail('bool needs #include <stdbool.h>');
      this.fail(this.t.k === 'id' ? `'${this.t.t}' is no type here` : `a declaration is expected here, not ${this.said()}`);
    }
    if (['static', 'extern', 'typedef'].filter((s) => q[s]).length > 1) this.fail('static, extern and typedef do not go together', at);
    return { ...q, type, at };
  }

  declarator(q) {
    if (this.is('*')) this.fail('pointers are not supported yet');
    if (this.is('(')) this.fail('pointers to functions are not supported');
    const t = this.t;
    this.refuse();
    if (t.k !== 'id' || this.startsWord(t)) this.fail(`a name is expected here, not ${this.said()}`);
    this.i++;
    if (this.is('[')) this.fail('arrays are not supported yet');
    if (this.is('__at')) this.refuse();
    if (this.xc && Object.hasOwn(this.chip.registers, t.t)) this.fail(`${t.t} is one of the chip's registers`, t);
    return { name: t.t, at: t, ...q };
  }
  startsWord(t) { return ['if', 'else', 'while', 'do', 'for', 'return', 'break', 'continue', 'goto', 'sizeof', ...TYPE_WORDS, ...QUALIFIERS].includes(t.t); }

  // (a long is in constants alone: an object of it is refused)
  object(d) {
    if (d.type === VOID) this.fail(`${d.name} cannot be void`, d.at);
    if (d.type.size === 4) this.fail(`${d.name}: a variable of 32 bits is not supported yet`, d.at);
  }

  // ---- the file's level
  read() {
    while (this.t.k !== 'end') {
      const from = this.i;
      try { this.external(); } catch (e) { this.recover(e); this.skipExternal(from); }
    }
    return this.functions;
  }
  // (after an error: past the function's body or the declaration's ;)
  skipExternal(from) {
    if (this.i === from) this.i++;
    let depth = 0;
    for (let j = from; j < this.i; j++) depth += this.list[j]?.t === '{' ? 1 : this.list[j]?.t === '}' ? -1 : 0;
    while (this.t.k !== 'end') {
      const t = this.list[this.i++];
      if (t.t === '{') depth++;
      if (t.t === '}' && --depth <= 0) return;
      if (t.t === ';' && depth <= 0) return;
    }
  }

  external() {
    if (this.take(';')) return;
    const q = this.specifiers();
    if (this.take(';')) return;
    for (let first = true; ; first = false) {
      const d = this.declarator(q);
      if (this.is('(')) {
        if (q.typedef) this.fail('a type of functions is not supported');
        const f = this.prototype(d);
        if (first && this.is('{')) { this.body(f); return; }
      } else if (q.typedef) this.typedef(d);
      else this.global(d);
      if (!this.take(',')) break;
    }
    this.need(';');
  }

  typedef(d) {
    const old = this.scopes.at(-1).get(d.name);
    if (old && (old.kind !== 'type' || old.type !== d.type)) this.fail(`${d.name} is declared twice`, d.at);
    this.scopes.at(-1).set(d.name, { kind: 'type', name: d.name, type: d.type });
  }

  /** A name of the whole program (or of its file, static), the same object at each of its declarations. */
  program(d, made) {
    const here = this.scopes[0].get(d.name);
    const old = here ?? (d.static ? null : this.shared.names.get(d.name));
    if (!old) {
      const s = { ...made, name: d.name, at: d.at, static: Boolean(d.static), defined: false };
      this.scopes[0].set(d.name, s);
      if (!d.static) this.shared.names.set(d.name, s);
      return s;
    }
    if (old.kind !== made.kind || old.type !== made.type || (old.kind === 'var' && (old.const !== made.const || old.volatile !== made.volatile))
      || (old.params && (old.params.length !== made.params.length || old.params.some((p, i) => p.type !== made.params[i].type)))) this.fail(`${d.name} is declared otherwise in ${old.at.file}, line ${old.at.line}`, d.at);
    if (here && d.static && !here.static) this.fail(`${d.name} is declared static after it was not`, d.at);
    this.scopes[0].set(d.name, old);
    return old;
  }

  global(d) {
    this.object(d);
    const s = this.program(d, { kind: 'var', type: d.type, const: Boolean(d.const), volatile: Boolean(d.volatile), init: 0, global: true });
    if (this.take('=')) {
      const v = this.initial(d);
      if (s.given) this.fail(`${d.name} has a value already, given in ${s.given.file}, line ${s.given.line}`, d.at);
      s.init = v;
      s.given = d.at;
    } else if (d.extern) return;
    if (s.defined && s.defined !== this.file) this.fail(`${d.name} is defined in ${s.defined} too: only one file defines it, the others say extern`, d.at);
    s.defined = this.file;
  }
  // (what is there before main() runs: a constant)
  initial(d) {
    if (this.is('{')) this.fail(`${d.name}: a list of values is an array's, not supported yet`);
    if (d.type.bit) this.fail(`${d.name}: a __bit has no first value: give it one in the program`, d.at);
    const e = cast(this.assignment(), d.type);
    if (!isConst(e)) this.fail(`${d.name}'s first value is not a constant`, d.at);
    return e.v;
  }

  // ---- a function
  prototype(d) {
    this.need('(');
    const params = [];
    if (this.is('void') && this.list[this.i + 1]?.t === ')') this.i++;
    else if (!this.is(')')) {
      do {
        if (this.is('...')) this.fail('functions with a variable number of arguments are not supported');
        const q = this.specifiers();
        if (this.is(',') || this.is(')')) { params.push({ ...q, name: null }); continue; }
        const p = this.declarator(q);
        this.object(p);
        if (p.type.bit) this.fail(`${p.name}: a parameter cannot be a __bit`, p.at);
        params.push(p);
      } while (this.take(','));
    }
    this.need(')');
    if (d.type.size === 4) this.fail(`${d.name}: a value of 32 bits is not supported yet`, d.at);
    if (d.name === 'main' && params.length) this.fail('main takes no parameters: void main(void)', d.at);
    const f = this.program(d, { kind: 'function', type: d.type, params: params.map((p) => ({ type: p.type })) });
    return Object.assign(f, { here: params });
  }

  body(f) {
    if (f.defined) this.fail(`${f.name} is defined twice, in ${f.defined} too`);
    f.defined = this.file;
    f.at = this.t;
    this.fn = f;
    this.labels = new Map();
    this.gotos = [];
    this.loops = 0;
    f.locals = [];
    const scope = new Map();
    this.scopes.push(scope);
    f.params = f.here.map((p) => {
      if (!p.name) this.fail(`a parameter of ${f.name} has no name`, p.at);
      if (scope.has(p.name)) this.fail(`${p.name} is a parameter twice`, p.at);
      const s = { kind: 'var', name: p.name, type: p.type, const: Boolean(p.const), volatile: Boolean(p.volatile), at: p.at };
      scope.set(p.name, s);
      return s;
    });
    const depth = this.scopes.length;
    try { f.body = this.block(false); } finally { this.scopes.length = depth - 1; this.fn = null; }
    for (const g of this.gotos) if (!this.labels.has(g.name)) this.report.error(g.at, `there is no label ${g.name} in ${f.name}`);
    this.functions.push(f);
  }

  block(scope = true) {
    this.need('{');
    if (scope) this.scopes.push(new Map());
    const depth = this.scopes.length, list = [];
    while (!this.is('}')) {
      if (this.t.k === 'end') this.fail('a } is missing');
      const from = this.i;
      try { list.push(...(this.startsType() ? this.locals() : [this.statement()])); } catch (e) {
        this.recover(e);
        this.scopes.length = depth;
        this.skipStatement(from);
      }
    }
    this.i++;
    if (scope) this.scopes.pop();
    return { s: 'block', list };
  }
  skipStatement(from) {
    let depth = 0;
    if (this.i === from) this.i++;
    for (let j = from; j < this.i; j++) depth += this.list[j]?.t === '{' ? 1 : this.list[j]?.t === '}' ? -1 : 0;
    while (this.t.k !== 'end') {
      if (depth <= 0 && this.is('}')) return;
      const t = this.list[this.i++];
      if (t.t === '{') depth++;
      if (t.t === '}' && --depth <= 0) return;
      if (t.t === ';' && depth <= 0) return;
    }
  }

  locals() {
    const q = this.specifiers(), list = [];
    if (this.take(';')) return list;
    do {
      const d = this.declarator(q), scope = this.scopes.at(-1);
      if (this.is('(')) { this.prototype(d); continue; }
      if (scope.has(d.name)) this.fail(`${d.name} is declared twice`, d.at);
      if (q.typedef) { this.typedef(d); continue; }
      this.object(d);
      if (q.extern) { scope.set(d.name, this.program(d, { kind: 'var', type: d.type, const: Boolean(d.const), volatile: Boolean(d.volatile), init: 0, global: true })); continue; }
      if (d.type.bit && !q.static) this.fail(`${d.name}: a __bit in a function is static`, d.at);
      const s = { kind: 'var', name: d.name, type: d.type, const: Boolean(d.const), volatile: Boolean(d.volatile), at: d.at };
      scope.set(d.name, s);
      if (q.static) Object.assign(s, { init: 0, global: true, defined: this.file });
      if (!this.take('=')) continue;
      if (q.static) { s.init = this.initial(d); continue; }
      if (this.is('{')) this.fail(`${d.name}: a list of values is an array's, not supported yet`);
      const e = cast(this.assignment(), d.type, d.at);
      // (its first value, a const's too)
      list.push({ s: 'expr', e: { op: 'assign', type: d.type, target: { op: 'var', type: d.type, sym: s, at: d.at }, e, o: null, by: null, post: false, at: d.at }, at: d.at });
    } while (this.take(','));
    this.need(';');
    return list;
  }

  statement() {
    const at = this.t;
    this.refuse();
    if (this.is('{')) return this.block();
    if (this.take(';')) return { s: 'block', list: [] };
    if (this.startsType()) this.fail('a declaration goes in a block, not alone here');
    if (at.k === 'id' && this.list[this.i + 1]?.t === ':' && !this.startsWord(at)) {
      if (this.labels.has(at.t)) this.fail(`the label ${at.t} is there twice`);
      this.labels.set(at.t, at);
      this.i += 2;
      return { s: 'label', name: at.t, next: this.is('}') ? { s: 'block', list: [] } : this.statement(), at };
    }
    if (this.take('if')) {
      const c = this.condition(), yes = this.statement();
      return { s: 'if', c, yes, no: this.take('else') ? this.statement() : null, at };
    }
    if (this.take('while')) { const c = this.condition(); return { s: 'while', c, body: this.loop(), at }; }
    if (this.take('do')) {
      const body = this.loop();
      this.need('while');
      const c = this.condition();
      this.need(';');
      return { s: 'do', c, body, at };
    }
    if (this.take('for')) return this.forLoop(at);
    if (this.take('return')) {
      if (this.take(';')) {
        if (this.fn.type !== VOID) this.fail(`${this.fn.name} returns ${this.fn.type.name}: a value is missing`, at);
        return { s: 'return', e: null, at };
      }
      const e = this.expression();
      if (this.fn.type === VOID) this.fail(`${this.fn.name} is void: it returns no value`, at);
      this.need(';');
      return { s: 'return', e: cast(e, this.fn.type), at };
    }
    for (const word of ['break', 'continue']) {
      if (!this.take(word)) continue;
      if (!this.loops) this.fail(`${word} is out of a loop`, at);
      this.need(';');
      return { s: word, at };
    }
    if (this.take('goto')) {
      const t = this.t;
      if (t.k !== 'id') this.fail('goto needs a label');
      this.i++;
      this.gotos.push({ name: t.t, at: t });
      this.need(';');
      return { s: 'goto', name: t.t, at };
    }
    if (this.is('else')) this.fail('else without an if');
    const e = this.expression();
    this.need(';');
    return { s: 'expr', e, at };
  }

  condition() {
    this.need('(');
    const e = this.expression();
    this.need(')');
    if (e.type === VOID) this.fail('a void function gives no value', e.at);
    return e;
  }
  loop() { this.loops++; try { return this.statement(); } finally { this.loops--; } }

  forLoop(at) {
    this.need('(');
    const scopes = this.scopes.length;
    this.scopes.push(new Map());
    try {
      const init = [];
      if (this.startsType()) init.push(...this.locals());
      else if (!this.take(';')) { init.push({ s: 'expr', e: this.expression(), at }); this.need(';'); }
      const c = this.is(';') ? constant(1, I16, at) : this.expression();
      if (c.type === VOID) this.fail('a void function gives no value', c.at);
      this.need(';');
      const step = this.is(')') ? null : { s: 'expr', e: this.expression(), at };
      this.need(')');
      return { s: 'for', init, c, step, body: this.loop(), at };
    } finally { this.scopes.length = scopes; }
  }

  // ---- constants, for parse-expr.js
  number(t) {
    if (t.k === 'chr') { const v = charValue(t.t); if (v === null) this.fail(`${t.t} is no character`, t); return { v, char: true }; }
    const n = intValue(t.t);
    if (n.wrong) this.fail(n.wrong, t);
    return n;
  }
}
