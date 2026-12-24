// silinx-pic24/pic16-cc - C's expressions read (#10325), the parser's (parse.js) half for them: by precedence, each made a tree
// (tree.js), its names found: the program's, then the chip's (PORTB, PORTBbits.RB1, RB1) where <xc.h> is included.

import { CompileError } from './report.js';
import { I16, U8, VOID, bitType, constantType } from './types.js';
import { STRING_FUNCTIONS, headerOf } from './library.js';
import { PRINT_FUNCTIONS } from './print.js';
import { ofCut, ofOperation } from './warnings.js';
import { address, assign, binary, cast, choice, constant, deref, isConst, member, sizeOf, unary, value } from './tree.js';

const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
const ASSIGNS = ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='];
const CORE = ['NOP', 'CLRWDT', 'SLEEP', 'ei', 'di'];   // (<xc.h>'s, an instruction each; the interrupts on, and off)
/** The longest delay a call makes, in cycles: three counters of a byte (delay.js). */
const MAX_DELAY = 50463237;

export class Expressions {
  warn(at, text) { if (text) this.report.warning(at, text); }
  /** e given to a type: as an assignment, an argument or a result is. */
  given(e, type, at) { this.warn(e.at, ofCut(e, type)); return cast(e, type, at); }
  operation(t, l, r) { const e = binary(t.t, l, r, t); this.warn(t, ofOperation(t.t, l, r, e)); return e; }

  expression() {
    let e = this.assignment();
    while (this.is(',')) { const at = this.list[this.i++], r = this.assignment(), v = r.type === VOID ? r : value(r); e = { op: 'comma', type: v.type, l: e, r: v, at }; }
    return e;
  }

  assignment() {
    const l = this.conditional(), t = this.t;
    if (t.k !== 'p' || !ASSIGNS.includes(t.t)) return l;
    this.i++;
    const r = this.assignment();
    if (t.t === '=') this.warn(r.at, ofCut(r, l.type));
    return assign(l, t.t === '=' ? null : t.t.slice(0, -1), r, t);
  }

  conditional() {
    const c = this.level(0), at = this.t;
    if (!this.take('?')) return c;
    const l = this.expression();
    this.need(':');
    return choice(c, l, this.conditional(), at);
  }

  level(n) {
    if (n === LEVELS.length) return this.prefix();
    let e = this.level(n + 1);
    while (this.t.k === 'p' && LEVELS[n].includes(this.t.t)) { const t = this.list[this.i++]; e = this.operation(t, e, this.level(n + 1)); }
    return e;
  }

  prefix() {
    const t = this.t;
    this.refuse();
    if (t.k === 'p') {
      if (['-', '+', '~', '!'].includes(t.t)) { this.i++; return unary(t.t, this.prefix(), t); }
      if (t.t === '++' || t.t === '--') { this.i++; return assign(this.prefix(), t.t[0], constant(1, I16, t), t); }
      if (t.t === '&') { this.i++; return address(this.prefix(), t); }
      if (t.t === '*') { this.i++; return deref(this.prefix(), t); }
      if (t.t === '(' && this.startsType(this.list[this.i + 1] ?? {})) {
        this.i++;
        const type = this.typeName();
        this.need(')');
        return cast(this.prefix(), type, t, true);
      }
    }
    if (this.take('sizeof')) {
      if (!this.is('(') || !this.startsType(this.list[this.i + 1] ?? {})) return sizeOf(this.prefix().type, t);
      this.i++;
      const type = this.typeName();
      this.need(')');
      return sizeOf(type, t);
    }
    return this.postfix();
  }

  postfix() {
    let e = this.primary();
    for (;;) {
      const t = this.t;
      if (this.take('++') || this.take('--')) { e = assign(e, t.t[0], constant(1, I16, t), t, true); continue; }
      if (this.take('[')) {
        const i = this.expression();
        this.need(']');
        if (!value(e).type.pointer && !value(i).type.pointer) this.fail('what is before the [ is no array and no pointer', t);
        e = deref(binary('+', e, i, t), t);
        continue;
      }
      if (this.take('.') || this.take('->')) {
        const name = this.t;
        if (name.k !== 'id') this.fail(`a member's name is expected here, not ${this.said()}`);
        this.i++;
        e = member(t.t === '->' ? deref(e, t) : e, name.t, name);
        continue;
      }
      if (this.is('(')) this.fail('only a function is called by its name');
      return e;
    }
  }

  primary() {
    const t = this.t;
    if (t.k === 'num' || t.k === 'chr') {
      this.i++;
      const n = this.number(t);
      const type = n.char ? I16 : constantType(n);
      if (!type) this.fail(`${t.t} is over a signed long: write it ${t.t}U`, t);
      return constant(n.v, type, t);
    }
    if (t.k === 'str') return this.literal();
    if (this.take('(')) { const e = this.expression(); this.need(')'); return e; }
    if (t.k !== 'id' || this.startsWord(t)) this.fail(`an expression is expected here, not ${this.said()}`);
    this.i++;
    const s = this.find(t.t), call = this.is('(');
    if (s?.kind === 'var') {
      if (call) this.fail(`${t.t} is no function`, t);
      return { op: 'var', type: s.type, sym: s, at: t };
    }
    if (s?.kind === 'function') {
      if (!call) this.fail(`${t.t} is a function: pointers to functions are not supported`, t);
      return this.call(s, t);
    }
    if (s?.kind === 'const') return constant(s.v, I16, t);
    if (call) return this.builtin(t);
    return this.register(t);
  }

  args() {
    const list = [];
    this.need('(');
    if (!this.is(')')) do list.push(this.assignment()); while (this.take(','));
    this.need(')');
    return list;
  }

  call(f, at, args = this.args()) {
    if (f.name === 'main') this.fail('main cannot be called: recursion is not supported', at);
    if (args.length !== f.params.length) this.fail(`${f.name} takes ${f.params.length} argument(s), not ${args.length}`, at);
    return { op: 'call', type: f.type, fn: f, args: args.map((a, i) => this.given(a, f.params[i].type)), at };
  }

  builtin(t) {
    if (t.t === '__silinx_delay' && this.xc) return this.delay(t);
    if (CORE.includes(t.t) && this.xc) {
      if (this.args().length) this.fail(`${t.t} takes no argument`, t);
      return { op: 'core', type: VOID, name: t.t, at: t };
    }
    if (t.t === '__EEPROM_DATA') this.fail('__EEPROM_DATA goes outside the functions', t);
    if (headerOf(t.t)) return this.libraryCall(t);
    if (this.headers.has('string.h') && /^(str|mem)[a-z]+$/.test(t.t)) this.fail(`${t.t} is not supported: <string.h> has ${STRING_FUNCTIONS.join(', ')}`, t);
    if (CORE.includes(t.t) || /^(__delay_[mu]s|_delay)$/.test(t.t)) this.fail(`${t.t} needs #include <xc.h>`, t);
    if (/^(v?f?s?n?printf|f?puts|f?putc|putchar)$/.test(t.t)) this.fail(`${t.t} is not supported: <stdio.h> has ${PRINT_FUNCTIONS.join(', ')}`, t);
    throw new CompileError(t, `there is no function ${t.t}: declare it before it is called`);
  }

  // a function of the compiler's own headers
  libraryCall(t) {
    const header = headerOf(t.t);
    if (!this.headers.has(header)) this.fail(`${t.t} needs #include <${header}>`, t);
    const list = this.args();
    if (header === 'stdio.h') {
      const { fn, args, warning } = this.shared.library.prints.call(t.t, list, t);
      this.warn(t, warning);
      this.shared.called.set(fn, t);
      return this.call(fn, t, args);
    }
    const to = list[0] && value(list[0]).type, data = Boolean(to?.pointer && !to.const);
    const e = this.call(this.shared.library.get(t.t, data), t, list), { eepromBytes, name } = this.chip.device;
    this.shared.called.set(e.fn, t);
    if (header === 'xc.h' && isConst(e.args[0]) && e.args[0].v >= eepromBytes) this.warn(t, `${e.args[0].v} is outside the ${name}'s EEPROM: it has ${eepromBytes} bytes, 0 to ${eepromBytes - 1}`);
    return e;
  }

  // the cycles of time * _XTAL_FREQ / per, whole ones: never less than the time asked for
  delay(t) {
    this.need('(');
    const time = this.assignment();
    this.need(',');
    if (this.t.k === 'id' && this.t.t === '_XTAL_FREQ') this.fail('_XTAL_FREQ is not defined: a delay needs the oscillator\'s frequency, #define _XTAL_FREQ 4000000', t);
    const clock = this.assignment();
    this.need(',');
    const per = this.assignment();
    this.need(')');
    if (!isConst(time) || time.v < 0) this.fail('a delay\'s time is a constant, not negative: for one that changes, call a short delay in a loop', t);
    if (!isConst(clock) || clock.v <= 0) this.fail('_XTAL_FREQ is a frequency in Hz, a constant', t);
    const all = BigInt(time.v) * BigInt(clock.v), by = BigInt(per.v), cycles = Number((all + by - 1n) / by);
    if (cycles > MAX_DELAY) this.fail(`a delay of ${cycles} cycles is over ${MAX_DELAY}, the longest: repeat a shorter one`, t);
    return { op: 'delay', type: VOID, cycles, at: t };
  }

  // PORTB, PORTBbits.RB1, RB1
  register(t) {
    const { registers, bits, loose } = this.chip, has = (o, k) => Object.hasOwn(o, k);
    if (t.t === 'INDF') this.fail('INDF is the compiler\'s: a pointer does what it does', t);
    const known = has(registers, t.t) || has(loose, t.t) || (t.t.endsWith('bits') && has(registers, t.t.slice(0, -4)));
    if (known && !this.xc) this.fail(`${t.t} needs #include <xc.h>`, t);
    if (has(registers, t.t)) return { op: 'sfr', type: U8, name: t.t, ...registers[t.t], at: t };
    if (known && !has(loose, t.t)) {
      const reg = t.t.slice(0, -4);
      this.need('.');
      const b = this.t;
      if (b.k !== 'id') this.fail(`a bit's name is expected here, not ${this.said()}`);
      this.i++;
      if (!has(bits, reg)) this.fail(`${reg} has no bits with names`, b);
      if (!has(bits[reg], b.t)) this.fail(`${reg} has no bit ${b.t}: it has ${Object.keys(bits[reg]).join(', ')}`, b);
      return this.bitOf(reg, b.t, bits[reg][b.t], b);
    }
    if (has(loose, t.t)) return this.bitOf(loose[t.t].reg, t.t, loose[t.t], t);
    this.fail(`there is no ${t.t} here: it is not declared${this.xc ? '' : ', and the chip\'s names need #include <xc.h>'}`, t);
  }
  bitOf(reg, name, { pos, width }, at) {
    const { addr, own } = this.chip.registers[reg];
    return { op: 'bit', type: bitType(width), name: own ? reg : name, addr, own, pos, width, at };
  }
}
