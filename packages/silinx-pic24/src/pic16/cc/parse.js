// silinx-pic24/pic16-cc - a source's tokens read as C (#10325): its variables and its functions, each function's statements with
// their expressions' trees (tree.js). An error is said on its line and the reading goes on at the next statement.

import { charValue, intValue } from './lex.js';
import { CompileError } from './report.js';
import { headerOf } from './library.js';
import { Declarations } from './parse-types.js';
import { ofCondition, ofStatement } from './warnings.js';
import { I16, U8, VOID, fit, pointerTo, promoted } from './types.js';
import { cast, constant, isConst, known, truth, value } from './tree.js';

// (what C has and this compiler has not, or not yet: said by its name)
const NOT_YET = { __int24: '__int24', __uint24: '__uint24' };
const NEVER = {
  interrupt: 'the interrupt\'s function is written void __interrupt() name(void)',
  float: 'float is not supported: work in integers of a smaller unit, millivolts for volts', double: 'double is not supported: work in integers of a smaller unit, millivolts for volts',
  asm: 'assembly in C is not supported, but NOP(), CLRWDT() and SLEEP()', __asm: 'assembly in C is not supported, but NOP(), CLRWDT() and SLEEP()',
  __at: '__at is not supported: the compiler places the variables', __eeprom: '__eeprom is not supported', __persistent: '__persistent is not supported',
};

// (a first value that is known, as objects.js's firstBytes takes it)
const constantItem = ({ off, type: { size }, e, pos, width }) => { const k = known(e); return k.sym ? { off, size, sym: k.sym, delta: k.off } : { off, size, v: k.v, pos, width }; };

export class Parser extends Declarations {
  /** pre: a source's (pre.js); names: its chip's (names.js); shared: the program's names, structs and strings, of every source; own: the source is the compiler's. */
  constructor(pre, { names, shared, report, file, own = false }) {
    super();
    Object.assign(this, { list: pre.out, i: 0, headers: pre.headers, chip: names, shared, report, file, own });
    this.scopes = [new Map()];
    this.functions = [];
    this.tags = new Map();
    if (!own) report.where = () => this.t;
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

  // ---- the file's level
  read() {
    while (this.t.k !== 'end') {
      const from = this.i;
      try { this.external(); } catch (e) { this.recover(e); this.skipExternal(from); }
    }
    return this.functions;
  }
  // (after an error: past the function's body or the declaration's ;, a struct's names after its } too)
  skipExternal(from) {
    if (this.i === from) this.i++;
    let depth = 0;
    for (let j = from; j < this.i; j++) depth += this.list[j]?.t === '{' ? 1 : this.list[j]?.t === '}' ? -1 : 0;
    while (this.t.k !== 'end') {
      const t = this.list[this.i++];
      if (t.t === '{') depth++;
      if (t.t === '}' && --depth <= 0 && !(this.t.k === 'id' && [';', ',', '=', '['].includes(this.list[this.i + 1]?.t))) return;
      if (t.t === ';' && depth <= 0) return;
    }
  }

  external() {
    if (this.take(';')) return;
    if (this.is('__EEPROM_DATA')) { this.eepromData(this.t); return; }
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

  // __EEPROM_DATA(…): the EEPROM's next 8 bytes, in the .hex
  eepromData(at) {
    if (!this.xc) this.fail('__EEPROM_DATA needs #include <xc.h>');
    this.i++;
    const values = this.args().map((e) => this.given(e, U8)), { eeprom } = this.shared, { eepromBytes, name } = this.chip.device;
    if (values.length !== 8) this.fail(`__EEPROM_DATA takes 8 values, not ${values.length}`, at);
    if (!values.every(isConst)) this.fail('__EEPROM_DATA: its values are constants', at);
    if (eeprom.length + 8 > eepromBytes) this.fail(`__EEPROM_DATA: the ${name}'s EEPROM is full, it has ${eepromBytes} bytes`, at);
    eeprom.push(...values.map((e) => e.v));
    this.need(';');
  }

  typedef(d) {
    const old = this.scopes.at(-1).get(d.name);
    if (old && (old.kind !== 'type' || old.type !== d.type)) this.fail(`${d.name} is declared twice`, d.at);
    this.scopes.at(-1).set(d.name, { kind: 'type', name: d.name, type: d.type, const: d.const, volatile: d.volatile });
  }

  /** A name of the whole program (or of its file, static), the same object at each of its declarations. */
  program(d, made) {
    const header = this.own ? null : headerOf(d.name), here = this.scopes[0].get(d.name);
    if (header && this.headers.has(header)) this.fail(`${d.name} is a function of <${header}>: this one needs another name`, d.at);
    const old = here ?? (d.static ? null : this.shared.names.get(d.name));
    if (!old) {
      const s = { ...made, name: d.name, at: d.at, static: Boolean(d.static), defined: false };
      this.scopes[0].set(d.name, s);
      if (!d.static) this.shared.names.set(d.name, s);
      return s;
    }
    // (an array whose size only one of them says)
    if (old.type.array && made.type.array && old.type.of === made.type.of && (old.type.count === null || made.type.count === null)) {
      if (old.type.count === null) old.type = made.type;
      made.type = old.type;
    }
    if (old.kind !== made.kind || old.type !== made.type || (old.kind === 'var' && (old.const !== made.const || old.volatile !== made.volatile))
      || (old.params && (old.params.length !== made.params.length || old.params.some((p, i) => p.type !== made.params[i].type)))) this.fail(`${d.name} is declared otherwise in ${old.at.file}, line ${old.at.line}`, d.at);
    if (here && d.static && !here.static) this.fail(`${d.name} is declared static after it was not`, d.at);
    this.scopes[0].set(d.name, old);
    return old;
  }

  // (a const array or struct is in the program memory, not in the data memory)
  variable(d) {
    this.object(d);
    const { type } = d, is = { const: Boolean(d.const), volatile: Boolean(d.volatile) };
    return { kind: 'var', type, ...is, rom: is.const && !is.volatile && Boolean(type.array || type.struct), init: [], global: true };
  }
  global(d) {
    const s = this.program(d, this.variable(d));
    if (this.take('=')) {
      const v = this.initial(d);
      if (s.given) this.fail(`${d.name} has a value already, given in ${s.given.file}, line ${s.given.line}`, d.at);
      if (v.type !== s.type && s.type.count !== null) this.fail(`${d.name} is declared otherwise in ${s.at.file}, line ${s.at.line}`, d.at);
      Object.assign(s, { init: v.init, type: v.type, given: d.at });
    } else if (d.extern) return;
    if (s.type.array && s.type.count === null) this.fail(`${d.name}: its size is missing`, d.at);
    if (s.defined && s.defined !== this.file) this.fail(`${d.name} is defined in ${s.defined} too: only one file defines it, the others say extern`, d.at);
    s.defined = this.file;
  }
  // (what is there before main() runs: constants, and addresses)
  initial(d) {
    if (d.type.bit) this.fail(`${d.name}: a __bit has no first value: give it one in the program`, d.at);
    const { type, items } = this.values(d);
    if (!items.every((x) => known(x.e))) this.fail(type.array || type.struct ? `${d.name}: one of its values is not a constant` : `${d.name}'s first value is not a constant`, d.at);
    return { type, init: items.map(constantItem) };
  }

  // ---- a function
  prototype(d) {
    this.need('(');
    const params = [];
    if (this.is('void') && this.list[this.i + 1]?.t === ')') this.i++;
    else if (!this.is(')')) {
      do {
        if (this.is('...')) this.fail('functions with a variable number of arguments are not supported');
        const p = this.declarator(this.specifiers(), true);
        if (p.type.array) Object.assign(p, { type: pointerTo(p.type.of, p), const: false, volatile: false });
        this.object({ ...p, name: p.name ?? 'a parameter' });
        if (p.type.bit) this.fail(`${p.name}: a parameter cannot be a __bit`, p.at);
        params.push(p);
      } while (this.take(','));
    }
    this.need(')');
    if (d.type.array) this.fail(`${d.name}: a function gives no array: a pointer to one`, d.at);
    if (d.type.struct && !d.type.size) this.fail(`${d.name}: ${d.type.name} is not defined`, d.at);
    if (d.name === 'main' && params.length) this.fail('main takes no parameters: void main(void)', d.at);
    const f = this.program(d, { kind: 'function', type: d.type, params: params.map((p) => ({ type: p.type })) });
    Object.assign(f, { here: params, named: d.at });
    if (d.interrupt) this.interrupt(d, f, params);
    return f;
  }

  interrupt(d, f, params) {
    if (d.type !== VOID || params.length) this.fail(`${d.name}: the interrupt's function takes nothing and returns nothing: void __interrupt() ${d.name}(void)`, d.at);
    if (d.name === 'main') this.fail('main is not the interrupt\'s function', d.at);
    const other = this.shared.interrupt ??= f;
    if (other !== f) this.fail(`${d.name}: the chip has one interrupt, and ${other.name} is its function (${other.named.file}, line ${other.named.line})`, d.at);
  }

  body(f) {
    if (f.defined) this.fail(`${f.name} is defined twice, in ${f.defined} too`);
    f.defined = this.file;
    f.at = this.t;
    this.fn = f;
    this.labels = new Map();
    this.gotos = [];
    this.loops = 0;
    this.breaks = 0;
    this.switches = [];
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
      const made = this.variable(d);
      if (q.extern) { scope.set(d.name, this.program(d, made)); continue; }
      if (d.type.bit && !q.static) this.fail(`${d.name}: a __bit in a function is static`, d.at);
      const s = { ...made, name: d.name, at: d.at, global: Boolean(q.static), rom: made.rom && Boolean(q.static), within: this.fn };
      scope.set(d.name, s);
      if (q.static) s.defined = this.file;
      if (this.take('=')) this.first(d, s, list);
      if (s.type.array && s.type.count === null) this.fail(`${d.name}: its size is missing`, d.at);
    } while (this.take(','));
    this.need(';');
    return list;
  }

  // (a variable of a function, its first values)
  first(d, s, list) {
    if (s.global) { const v = this.initial(d); Object.assign(s, { type: v.type, init: v.init }); return; }
    const { type, items } = this.values(d), made = { op: 'var', type, sym: s, at: d.at };
    s.type = type;
    // (a const array whose values are all known is a static one, in the program memory)
    if (s.const && !s.volatile && (type.array || type.struct) && items.every((x) => known(x.e))) {
      Object.assign(s, { global: true, rom: true, defined: this.file, init: items.map(constantItem) });
      return;
    }
    if (type.array || type.struct) { list.push({ s: 'init', sym: s, items, at: d.at }); return; }
    list.push({ s: 'expr', e: { op: 'assign', type, target: made, e: items[0].e, o: null, by: null, post: false, at: d.at }, at: d.at });
  }

  // switch: its cases' labels where they are, each { v, l (its own object) }
  switching(at) {
    const e = value(this.condition());
    if (e.type.pointer) this.fail('a switch takes a number, not a pointer', at);
    const type = promoted(e.type), s = { s: 'switch', e: cast(e, type), type, cases: [], other: null, at };
    this.switches.push(s);
    this.breaks++;
    try { s.body = this.statement(); } finally { this.switches.pop(); this.breaks--; }
    return s;
  }
  caseLabel(at) {
    const s = this.switches.at(-1), other = this.is('default');
    if (!s) this.fail(`${at.t} is out of a switch`);
    this.i++;
    const label = { s: 'case', at };
    if (other) {
      if (s.other) this.fail('default is there twice', at);
      s.other = label;
    } else {
      const v = fit(BigInt(this.fixed('a case', at)), s.type);
      if (s.cases.some((c) => c.v === v)) this.fail(`case ${v} is there twice`, at);
      s.cases.push({ v, label });
    }
    this.need(':');
    label.next = this.is('}') ? { s: 'block', list: [] } : this.statement();
    return label;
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
    if (this.is('case') || this.is('default')) return this.caseLabel(at);
    if (this.take('switch')) return this.switching(at);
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
      return { s: 'return', e: this.given(e, this.fn.type), at };
    }
    for (const word of ['break', 'continue']) {
      if (!this.take(word)) continue;
      if (word === 'break' ? !this.breaks : !this.loops) this.fail(`${word} is out of a loop${word === 'break' ? ' or a switch' : ''}`, at);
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
    this.warn(at, ofStatement(e));
    if (e.op === 'call' && e.fn.print) e.fn.print.alone++;   // (its count is not used)
    return { s: 'expr', e, at };
  }

  condition() {
    this.need('(');
    const bare = !this.is('('), e = this.expression();
    this.need(')');
    this.warn(e.at, ofCondition(e, bare));
    return truth(e);
  }
  loop() { this.loops++; this.breaks++; try { return this.statement(); } finally { this.loops--; this.breaks--; } }

  forLoop(at) {
    this.need('(');
    const scopes = this.scopes.length;
    this.scopes.push(new Map());
    try {
      const init = [];
      if (this.startsType()) init.push(...this.locals());
      else if (!this.take(';')) { init.push({ s: 'expr', e: this.expression(), at }); this.need(';'); }
      const c = this.is(';') ? constant(1, I16, at) : truth(this.expression());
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
