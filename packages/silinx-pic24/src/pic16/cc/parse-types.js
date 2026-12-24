// silinx-pic24/pic16-cc - C's declarations read (#10325), the parser's (parse.js) half for them: the types and their qualifiers,
// struct, union and enum, the names with their *s and []s, and the first values, in { }s, in quotes or alone.

import { stringValue } from './lex.js';
import { Expressions } from './parse-expr.js';
import { SIZE_T, STDINT, U8, VOID, arrayOf, bitType, enumType, isNumber, pointerTo, structType, typeOf } from './types.js';
import { cast, isConst } from './tree.js';

const TYPE_WORDS = ['void', 'char', 'short', 'int', 'long', 'signed', 'unsigned', '_Bool', '__bit'];
const TAGGED = ['struct', 'union', 'enum'];
const QUALIFIERS = ['const', 'volatile', 'static', 'extern', 'register', 'auto', 'typedef', 'inline'];
const WORDS = ['if', 'else', 'while', 'do', 'for', 'return', 'break', 'continue', 'goto', 'switch', 'case', 'default', 'sizeof', ...TAGGED, ...TYPE_WORDS, ...QUALIFIERS];

export class Declarations extends Expressions {
  startsWord(t) { return WORDS.includes(t.t); }
  startsType(t = this.t) {
    if (t.k !== 'id') return false;
    if (TYPE_WORDS.includes(t.t) || TAGGED.includes(t.t) || QUALIFIERS.includes(t.t) || t.t === '__interrupt') return true;
    const s = this.find(t.t);
    return s ? s.kind === 'type' : Boolean(this.headerType(t.t));
  }
  headerType(name) {
    if (Object.hasOwn(STDINT, name) && this.headers.has('stdint.h')) return STDINT[name];
    return name === 'size_t' && (this.headers.has('stddef.h') || this.headers.has('string.h')) ? SIZE_T : null;
  }

  /** A declaration's specifiers: { type, const, volatile, static, extern, typedef }. */
  specifiers() {
    const at = this.t, words = [], q = {};
    let type = null;
    for (;;) {
      const t = this.t;
      this.refuse();
      if (t.k !== 'id') break;
      if (t.t === '__interrupt') {
        this.i++;
        if (!this.take('(')) this.fail('the interrupt\'s function is written void __interrupt() name(void)', t);
        if (!this.take(')')) this.fail('this chip\'s interrupts have no priority: __interrupt()');
        q.interrupt = t;
        continue;
      }
      if (QUALIFIERS.includes(t.t)) { q[t.t] = true; this.i++; continue; }
      if (TYPE_WORDS.includes(t.t)) {
        if (t.t === 'long' && words.includes('long')) this.fail('long long is not supported');
        words.push(t.t); this.i++; continue;
      }
      if (type || words.length || !this.startsType()) break;
      if (t.t === 'enum') { type = this.enumeration(); continue; }
      if (TAGGED.includes(t.t)) { type = this.structure(); continue; }
      const s = this.find(t.t);
      type = s?.type ?? this.headerType(t.t);
      q.const ||= s?.const; q.volatile ||= s?.volatile;
      this.i++;
    }
    if (words.length) type = type ? null : typeOf(words);
    if (!type) {
      if (words.length) this.fail(`'${words.join(' ')}' is no type`, at);
      if (this.t.k === 'id' && Object.hasOwn(STDINT, this.t.t)) this.fail(`${this.t.t} needs #include <stdint.h>`);
      if (this.t.k === 'id' && this.t.t === 'bool') this.fail('bool needs #include <stdbool.h>');
      if (this.t.k === 'id' && this.t.t === 'bit') this.fail('a bit is written __bit');
      this.fail(this.t.k === 'id' ? `'${this.t.t}' is no type here` : `a declaration is expected here, not ${this.said()}`);
    }
    if (['static', 'extern', 'typedef'].filter((s) => q[s]).length > 1) this.fail('static, extern and typedef do not go together', at);
    return { ...q, type, at };
  }

  // ---- struct, union, enum: a tag's name is apart from the others' ('struct point')
  tag(word) {
    this.i++;
    const t = this.t;
    if (t.k === 'id' && !this.startsWord(t)) { this.i++; return t; }
    if (!this.is('{')) this.fail(`${word} needs a name or its members, not ${this.said()}`);
    return null;
  }
  structure() {
    const at = this.t, word = at.t, name = this.tag(word), key = name ? `${word} ${name.t}` : null, scope = this.scopes.at(-1);
    if (!this.is('{')) {
      const old = this.find(key);
      if (old) return old.type;
      // (not defined yet: a pointer to it can be)
      const type = structType(word, name.t);
      scope.set(key, { kind: 'tag', type });
      return type;
    }
    // (a header's is the same type in every source that includes it)
    const place = `${at.file}:${at.line}:${key}`, n = (this.tags.get(place) ?? 0) + 1;
    this.tags.set(place, n);
    const known = this.shared.structs.get(`${place}:${n}`), here = key && scope.get(key);
    if (here?.type.members) this.fail(`${key} is defined twice`, at);
    const type = known ?? here?.type ?? structType(word, name ? name.t : 'with no name');
    this.shared.structs.set(`${place}:${n}`, type);
    if (key) scope.set(key, { kind: 'tag', type });
    const { members, size } = this.members(word);
    const list = (m) => [...m].map(([k, x]) => [k, x.off, x.pos, x.width, x.type.name, x.const, x.volatile].join()).join(';');
    if (type.members && list(type.members) !== list(members)) this.fail(`${key ?? word} is defined otherwise in another source`, at);
    if (!type.members) Object.assign(type, { members, size });
    return type;
  }
  // (a bit-field is in the byte of the one before it where it fits, from its lowest free bit, else in a byte of its own: the C
  // guide's "Bit-fields In Structures")
  members(word) {
    const members = new Map(), union = word === 'union';
    let size = 0, used = 8;   // (used: the bits of the last byte)
    this.need('{');
    while (!this.take('}')) {
      if (this.t.k === 'end') this.fail('a } is missing');
      const q = this.specifiers();
      if (q.static || q.extern || q.typedef) this.fail('a member is not static, extern or typedef', q.at);
      do {
        const colon = this.t, d = this.is(':') ? { ...q, name: null, at: colon } : this.declarator(q);
        if (this.take(':')) {
          const width = this.fieldWidth(d);
          if (d.name && members.has(d.name)) this.fail(`${d.name} is a member twice`, d.at);
          if (union || used + width > 8 || !width) { used = union || !width ? 8 : 0; if (width) size = union ? Math.max(size, 1) : size + 1; }
          if (d.name) members.set(d.name, { type: bitType(width, d.type), off: union ? 0 : size - 1, pos: union ? 0 : used, width, const: Boolean(d.const), volatile: Boolean(d.volatile) });
          if (!union && width) used += width;
          continue;
        }
        used = 8;
        this.object(d);
        if (d.type.bit) this.fail(`${d.name}: a member cannot be a __bit`, d.at);
        if (d.type.array && !d.type.size) this.fail(`${d.name}: its size is missing`, d.at);
        if (members.has(d.name)) this.fail(`${d.name} is a member twice`, d.at);
        members.set(d.name, { type: d.type, off: union ? 0 : size, const: Boolean(d.const), volatile: Boolean(d.volatile) });
        size = union ? Math.max(size, d.type.size) : size + d.type.size;
      } while (this.take(','));
      this.need(';');
    }
    if (!members.size) this.fail(`a ${word} has a member at least`);
    return { members, size };
  }
  // (the bits after the :)
  fieldWidth(d) {
    const what = d.name ?? 'a bit-field', said = d.name ? `${d.name}: ` : '', { type } = d;
    if (!isNumber(type) || type.bit) this.fail(`${said}a bit-field is an unsigned integer or a _Bool, not ${type.name}`, d.at);
    if (type.signed) this.fail(`${said}a bit-field has no sign here: unsigned ${d.name ? `${d.name} ` : ''}: 3`, d.at);
    const width = this.fixed(`${what}: its number of bits`, d.at), most = type.bool ? 1 : 8;
    if (width < 0 || (!width && d.name)) this.fail(`${what} has ${width} bits: 1 at least`, d.at);
    if (width > most) this.fail(`${what} has ${width} bits: ${type.bool ? 'a _Bool has 1' : '8 at most, a bit-field is within a byte'}`, d.at);
    return width;
  }
  enumeration() {
    const at = this.t, name = this.tag('enum'), key = name && `enum ${name.t}`, scope = this.scopes.at(-1);
    if (!this.is('{')) return this.find(key)?.type ?? this.fail(`there is no ${key} here`, at);
    if (key && scope.has(key)) this.fail(`${key} is defined twice`, at);
    this.need('{');
    const values = [];
    let next = 0;
    while (!this.is('}')) {
      const t = this.t;
      if (t.k !== 'id' || this.startsWord(t)) this.fail(`a name is expected here, not ${this.said()}`);
      this.i++;
      if (this.take('=')) next = this.fixed('an enum\'s value', t);
      if (next < -32768 || next > 32767) this.fail(`${t.t} is ${next}: an enum's values are ints`, t);
      if (scope.has(t.t)) this.fail(`${t.t} is declared twice`, t);
      scope.set(t.t, { kind: 'const', v: next });
      values.push(next++);
      if (!this.take(',')) break;
    }
    this.need('}');
    if (!values.length) this.fail('an enum has a name at least', at);
    const type = enumType(values);
    if (key) scope.set(key, { kind: 'tag', type });
    return type;
  }
  // (a constant that must be known here: an array's size, a case)
  fixed(what, at) {
    const e = this.conditional();
    if (!isConst(e) || e.type.pointer) this.fail(`${what} is not a constant`, at);
    return e.v;
  }

  // ---- a name, with its *s and its []s; nameless: a type alone, in a cast or a prototype
  declarator(q, nameless = false) {
    let { type } = q, quals = { const: Boolean(q.const), volatile: Boolean(q.volatile) };
    while (this.take('*')) {
      if (type.bit) this.fail('a __bit has no address, and no pointer to it');
      type = pointerTo(type, quals);
      quals = { const: false, volatile: false };
      while (this.is('const') || this.is('volatile')) quals[this.list[this.i++].t] = true;
    }
    if (this.is('(') && (!nameless || this.list[this.i + 1]?.t === '*')) this.fail(this.functionAhead() ? 'pointers to functions are not supported' : 'a name in ( ), as a pointer to an array\'s, is not supported');
    const t = this.t;
    this.refuse();
    const name = t.k === 'id' && !this.startsWord(t) ? t.t : null;
    if (!name && !nameless) this.fail(`a name is expected here, not ${this.said()}`);
    if (name) this.i++;
    type = this.dimensions(type, name ?? 'the array', t);
    if (this.is('__at')) this.refuse();
    if (name && this.xc && Object.hasOwn(this.chip.registers, name)) this.fail(`${name} is one of the chip's registers`, t);
    return { ...q, name, at: t, type, ...quals };
  }
  functionAhead() {
    let depth = 0, j = this.i;
    do { const { t } = this.list[j++] ?? { t: null }; if (t === null) return false; depth += t === '(' ? 1 : t === ')' ? -1 : 0; } while (depth);
    return this.list[j]?.t === '(';
  }
  dimensions(type, name, at) {
    const counts = [];
    while (this.take('[')) {
      if (this.is(']') && !counts.length) counts.push(null);
      else {
        const n = this.fixed(`the size of ${name}`, at);
        if (n < 1) this.fail(`the size of ${name} is ${n}: it is 1 at least`, at);
        counts.push(n);
      }
      this.need(']');
    }
    if (!counts.length) return type;
    if (type.bit) this.fail(`${name}: an array of __bit is not supported: unsigned char, or a register of 8 bits`, at);
    if (!type.size) this.fail(type === VOID ? `${name} cannot be an array of void` : `${name}: ${type.name} is not defined`, at);
    return counts.reverse().reduce((of, n) => arrayOf(of, n), type);
  }
  typeName() {
    const d = this.declarator(this.specifiers(), true);
    if (d.name) this.fail(`a type alone is expected here, not '${d.name}'`, d.at);
    return d.type;
  }

  /** What a variable, a member or a parameter can be. */
  object(d) {
    if (d.interrupt) this.fail('__interrupt() is for a function', d.interrupt);
    if (d.type === VOID) this.fail(`${d.name} cannot be void`, d.at);
    if (d.type.struct && !d.type.size) this.fail(`${d.name}: ${d.type.name} is not defined`, d.at);
  }

  // ---- the first values of d, after its =: { type (an array's size counted), items: [{ off, type, e }] }, a later one in place
  // of an earlier one of the same bytes
  values(d) {
    const to = { d, items: [], members: new Map(), named: false }, { type } = d;
    if (type.array && !this.is('{') && !(this.t.k === 'str' && type.of.size === 1)) this.fail(`${d.name}: an array's values are in { }`);
    const count = this.fill(type, 0, to, { top: true });
    return { type: type.array && type.count === null ? arrayOf(type.of, count) : type, items: to.items };
  }
  // (what an array takes without its own { }: as many values as it has; the count of its elements. inside: a [2] or a .x is
  // next, a part of this one: what follows its value goes on from there)
  fill(type, off, to, { top = false, inside = false, field = null } = {}) {
    const { d } = to;
    if (type.array && type.of.size === 1 && this.stringAhead()) {
      const braced = this.take('{'), codes = [...this.string(), 0];
      if (braced) { this.take(','); this.need('}'); }
      if (type.count !== null && codes.length - 1 > type.count) this.fail(`${d.name}: a string of ${codes.length - 1} characters in an array of ${type.count}`, d.at);
      this.again(to, off, type);
      codes.slice(0, type.count ?? codes.length).forEach((v, i) => to.items.push({ off: off + i, type: type.of, e: cast({ op: 'const', v, type: U8, at: d.at }, type.of) }));
      return codes.length;
    }
    if (!type.array && !type.struct) {
      if (inside) this.fail(`${d.name}: ${this.said()} is of a value that is no array and no struct`);
      const braced = this.take('{');
      this.again(to, off, type, field);
      to.items.push({ off, type, e: this.given(this.assignment(), type), ...(field && { pos: field.pos, width: field.width }) });
      if (braced) { this.take(','); this.need('}'); }
      return 1;
    }
    const braced = !inside && this.take('{');
    if (type.struct && !braced && !inside) {
      // (another struct whole, where one goes)
      const from = this.i, e = this.assignment();
      if (e.type === type) { this.again(to, off, type); to.items.push({ off, type, e }); return 1; }
      if (top) this.fail(`${d.name}: a struct's values are in { }`, d.at);
      this.i = from;
    }
    if (braced) this.again(to, off, type);
    const members = type.struct && [...type.members.values()], all = type.array ? type.count ?? Infinity : type.union ? 1 : members.length;
    let n = 0, most = 0;
    while (!this.is('}') && this.t.k !== 'end') {
      const named = this.is('[') || this.is('.');
      let k = n;
      if (named) { to.named = true; k = this.designated(type, members, all, d); n = type.union ? 0 : k; }
      if (n >= all) { if (!braced) break; this.fail(`${d.name} has ${all} and more values than that are given`); }
      const part = type.array ? { type: type.of, off: n * type.of.size } : members[k], further = named && (this.is('[') || this.is('.'));
      if (named && !further) this.need('=');
      if (type.union) this.chosen(to, type, off, part);
      this.fill(part.type, off + part.off, to, { inside: further, field: part.width ? part : null });
      most = Math.max(most, ++n);
      if (!braced && n >= all) return n;
      if (!this.is(',') || (!braced && ['}', '[', '.'].includes(this.list[this.i + 1]?.t))) break;
      this.i++;
    }
    if (braced) this.need('}');
    if (!most) this.fail(`${d.name}: { } has a value at least`, d.at);
    return most;
  }
  // ([2] or .x: the element's or the member's number)
  designated(type, members, all, d) {
    const at = this.t;
    if (this.take('[')) {
      if (!type.array) this.fail(`${d.name}: a [ ] is for an array, and this is ${type.name}`, at);
      const n = this.fixed(`${d.name}: what is in [ ]`, at);
      this.need(']');
      if (n < 0 || n >= all) this.fail(`${d.name}: there is no [${n}]${all === Infinity ? '' : `: it has ${all} elements`}`, at);
      return n;
    }
    this.i++;
    const name = this.t, list = type.struct ? [...type.members.keys()] : [];
    if (!type.struct) this.fail(`${d.name}: a .${name.t} is for a struct, and this is ${type.name}`, at);
    if (!list.includes(name.t)) this.fail(`${type.name} has no member ${name.t}: it has ${list.join(', ')}`, name);
    this.i++;
    return list.indexOf(name.t);
  }
  // (what is given whole once more: its earlier values are none)
  again(to, off, { size }, field = null) {
    if (to.named) to.items = to.items.filter((x) => x.off < off || x.off + x.type.size > off + size || (field && x.pos !== field.pos));
  }
  // (a union has one member's values at a time)
  chosen(to, type, off, member) {
    if (!to.members.has(type)) to.members.set(type, new Map());
    const now = to.members.get(type);
    if (now.has(off) && now.get(off) !== member) this.again(to, off, type);
    now.set(off, member);
  }
  stringAhead() { return this.t.k === 'str' || (this.is('{') && this.list[this.i + 1]?.k === 'str'); }

  /** The strings one after another here, as one: its characters' codes. */
  string() {
    const codes = [];
    while (this.t.k === 'str') {
      const t = this.list[this.i++], more = stringValue(t.t);
      if (!more) this.fail(`${t.t} is no string`, t);
      codes.push(...more);
    }
    return codes;
  }
  /** A string in an expression: an array of the program memory, one for all the same ones. */
  literal() {
    const at = this.t, codes = this.string(), key = codes.join(), old = this.shared.strings.get(key);
    if (old) return { op: 'var', type: old.type, sym: old, at };
    const text = String.fromCharCode(...codes.slice(0, 20)).replace(/[^ -~]/g, '?');
    const sym = { kind: 'var', name: `"${text}${codes.length > 20 ? '…' : ''}"`, type: arrayOf(U8, codes.length + 1), const: true, volatile: false, global: true, rom: true, string: true, defined: at.file, at,
      init: [...codes, 0].map((v, off) => ({ off, size: 1, v })) };
    this.shared.strings.set(key, sym);
    return { op: 'var', type: sym.type, sym, at };
  }
}
