// The PIC16 C compiler's interrupt function (#10325, packages/silinx-pic24/src/pic16/cc/interrupt.js): it may come between any two
// instructions, and the program goes on as if it had not. Random programs with an interrupt after every one of their
// instructions, against avr-gcc's values with none; written programs with one interrupt at each instruction in turn; what the
// two share (a function, a product, a const, the compiler's own bytes); the stack's levels; what is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avrValues, built, errorsOf, nodeOf, ran } from './pic24-pic16-cc-lib.mjs';
import { interrupted, rich } from './pic24-pic16-cc-gen.mjs';

const XC = '#include <xc.h>\n', INTCON = 0x0b, INTF = 2, ON = 0x92;   // (ON: GIE, INTE and INTF, never cleared: one after each instruction)
const texts = (r, fn) => r.code.filter((i) => i.fn === fn).map((i) => i.text);

test('#10325 random programs with an interrupt after every instruction give avr-gcc\'s values, and so does the interrupt each time', async () => {
  let compared = 0, count = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const p = interrupted(seed, { size: 2 }), out = Math.min(12, p.names.length), every = Math.ceil(p.names.length / out);
    const sums = Array.from({ length: every }, (_, j) => `static void sum${j}(void) {\n${p.names.map((n, i) => (Math.floor(i / out) === j ? `  o${i % out} ${i < out ? '=' : '+='} (unsigned int)${n};\n` : '')).join('')}}\n`).join('');
    const src = (on) => `${p.source}${Array.from({ length: out }, (_, i) => `unsigned int o${i};\n`).join('')}unsigned char done;\n${sums}void main(void) {\n  INTCON = ${on};\n  main1();\n${Array.from({ length: every }, (_, j) => `  sum${j}();\n`).join('')}  di();\n  done = 1;\n  for (;;);\n}\n`;
    let mine;
    // (a long one is left: each of its instructions takes an interrupt of some 5000 cycles)
    try { if (ran(src(0), { cycles: 1e7, quiet: true }).cycles > 20000) continue; mine = ran(src(ON), { cycles: 2e8, quiet: true }); } catch (e) { if (/memory is full/.test(e.message)) continue; throw new Error(`seed ${seed}: ${e.message}`); }
    const want = new Array(out).fill(0);
    (await avrValues(rich(seed, { size: 2 }).source, p.names)).forEach((v, i) => { want[i % out] = (want[i % out] + v) & 0xffff; });
    assert.deepEqual([want.map((_, i) => mine.get(`o${i}`)), mine.get('ibad'), mine.log], [want, 0, []], `seed ${seed}`);
    compared++;
    count += mine.get('icount');
  }
  assert.ok(compared >= 12 && count > 12000, JSON.stringify({ compared, count }));
});

/** The program run with no interrupt, then again with one at each of its instructions in turn: how many times, and that
 *  the variables `of` end as they did, with one interrupt counted in `n`. */
function atEach(source, of, o = {}) {
  const r = built(XC + source, o), get = (cpu, name) => { const v = r.variables[name]; let x = 0; for (let i = v.size - 1; i >= 0; i--) x = x * 256 + cpu.mem[v.addr + i]; return x; };
  const run = (when) => {
    const node = nodeOf(r), { cpu } = node.mcu;
    cpu.mem[r.variables.done.addr] = 0xff;
    let on = 0;
    for (let steps = 0; get(cpu, 'done') !== 1; steps++) {
      if (cpu.mem[INTCON] & 0x80) { if (on === when) cpu.setFlag(INTCON, INTF); on++; }
      cpu.step();
      if (steps > 1e6) throw new Error('not done');
    }
    return { on, n: get(cpu, 'n'), values: of.map((x) => get(cpu, x)), log: node.messages() };
  };
  const alone = run(-1);
  assert.deepEqual([alone.n, alone.log.length], [0, 0]);
  // (the last is di's BCF, which turns it off)
  for (let k = 0; k < alone.on - 1; k++) { const one = run(k); assert.deepEqual([one.n, one.values, one.log], [1, alone.values, []], `an interrupt at the instruction ${k}`); }
  return { times: alone.on, values: alone.values, r };
}
const MAIN = (body) => `void main(void) { INTCON = 0x90; ${body} di(); done = 1; for (;;); }`;
const ISR = (body) => `void __interrupt() isr(void) { n++; INTF = 0; ${body} }`;

test('#10325 one interrupt at each instruction in turn: a function, products of 32 bits, a division and a const, called from both', () => {
  const r = atEach(`volatile unsigned char n; unsigned char done, k = 3; unsigned long x, y; int z; volatile unsigned long ix; const int t[] = { 5, 600, -7, 8000 };
long scaled(long v, const int *p) { int own[3]; own[k - 1] = p[k]; own[0] = 1; return v * own[k - 1] / 100 + own[0]; }
${ISR('ix = scaled(-98765L, t) * t[n];')}
${MAIN('x = scaled(12345, t); y = x * 77777UL; z = t[k - 1] % 4;')}`, ['x', 'y', 'z']);
  const x = Math.trunc(12345 * 8000 / 100) + 1;
  assert.deepEqual(r.values, [x, Number(BigInt.asUintN(32, BigInt(x) * 77777n)), 0xfffd]);
  assert.ok(r.times > 800, `${r.times}`);
  // the program's copies and the interrupt's: the two that both call, and the reading of a const once
  assert.deepEqual([...new Set(r.r.code.map((i) => i.fn))].filter((f) => /scaled|product|division|const/.test(f)).sort(),
    ['scaled', 'scaled (the interrupt\'s)', 'the product of 32 bits', 'the product of 32 bits (the interrupt\'s)', 'the reading of a const', 'the signed division of 16 bits', 'the signed division of 32 bits', 'the signed division of 32 bits (the interrupt\'s)']);
});
test('#10325 ... objects by FSR on both sides of IRP, a local\'s address given to a function that both call', () => {
  const r = atEach(`volatile unsigned char n; unsigned char done, i = 2; unsigned int x; volatile unsigned char bad, a[60], b[60], c[60], d[60];
void fill(unsigned char *p, unsigned char v) { unsigned char m; for (m = 0; m < 3; m++) p[m] = v + m; }
unsigned char three(unsigned char v) { unsigned char own[3]; fill(own, v); return own[0] + own[1] + own[i]; }
${ISR('a[i + 40] = three(9); d[i + 40] = a[i + 40]; b[i + 40] = 1; c[i + 40] = 2; if (d[i + 40] != 30) bad = 1;')}
${MAIN('a[i] = 1; b[i] = 2; c[i] = 3; d[i] = 4; a[0] = three(50); b[0] = a[i] + b[i] + c[i] + d[i]; x = a[0] * 100 + b[0];')}`, ['bad', 'x']);
  assert.deepEqual(r.values, [0, 153 * 100 + 10]);
  const got = ran(`${XC}unsigned char i = 2, done, a[60], d[60]; volatile unsigned char n, r; unsigned char three(unsigned char v) { unsigned char own[3]; own[0] = v; own[1] = v; own[i] = v; return own[0] + own[1] + own[i]; }
void __interrupt() isr(void) { n++; r = three(9); } void main(void) { INTCON = ${ON}; a[0] = three(50); d[i] = a[0]; di(); done = 1; for (;;); }`);
  assert.deepEqual([got.get('r'), got.node.mcu.cpu.mem[got.r.variables.a.addr], got.node.mcu.cpu.mem[got.r.variables.d.addr + 2]], [27, 150, 150]);
});
test('#10325 ... delays of three counters on both sides: each takes the compiler\'s bytes, and the program\'s ends when it should', () => {
  const delay = `volatile unsigned char n; unsigned char done; ${ISR('_delay(200000);')} ${MAIN('_delay(400000);')}`;
  const node = (at) => { const r = built(XC + delay), x = nodeOf(r), { cpu } = x.mcu; cpu.mem[r.variables.done.addr] = 0xff; while (cpu.mem[r.variables.done.addr] !== 1) { if (cpu.cycles >= at && !cpu.mem[r.variables.n.addr] && cpu.mem[INTCON] & 0x80) cpu.setFlag(INTCON, INTF); cpu.step(); } return cpu.cycles; };
  const alone = node(Infinity);
  for (const at of [100, 101, 1000, 77777, 200001, 399000]) { const more = node(at) - alone - 200000; assert.ok(more > 20 && more < 60, `${at}: ${more} cycles more`); }
});
test('#10325 ... and in a program of more than a page: PCLATH kept, 0 in the interrupt, wherever the program is', () => {
  const fill = (n) => Array.from({ length: n }, (_, i) => `x = x * 3 + ${i}; x ^= t[x & 3];`).join(' ');
  const src = `volatile unsigned char n; unsigned char done, k; unsigned int x, i1, i2; const unsigned int t[] = { 1, 20, 300, 4000 };
void f1(void) { ${fill(24)} } void f2(void) { ${fill(24)} } void f3(void) { ${fill(24)} f1(); }
unsigned int g(unsigned int v) { if (v & 1) return t[v & 3] * 5; return v; }
void __interrupt() isr(void) { unsigned int s = 0; unsigned char m; for (m = 0; m < 4; m++) s += g(m); if (!n) i1 = s; i2 |= s ^ i1; n = 1; }
void main(void) { INTCON = VALUE; f1(); f2(); f3(); x += g(x); di(); done = 1; for (;;); }`;
  const off = ran(XC + src.replace('VALUE', '0'), { cycles: 1e7 }), on = ran(XC + src.replace('VALUE', ON), { cycles: 1e8 });
  assert.ok(on.r.code.some((i) => /^f[123]$/.test(i.fn) && i.addr >= 0x800));
  assert.deepEqual([on.get('x'), on.get('i2'), on.get('n'), on.log], [off.get('x'), 0, 1, []]);
  assert.equal(on.get('i1'), 0 + 100 + 2 + 20000);
});

test('#10325 the interrupt\'s function is at the vector itself; it keeps what its code changes, and only that', () => {
  const r = built(`${XC}volatile unsigned char n; void __interrupt() isr(void) { n++; INTF = 0; } void main(void) { ei(); for (;;); }`);
  assert.deepEqual(r.code.filter((i) => i.fn === 'isr').map((i) => `${i.addr} ${i.text}`), ['4 MOVWF 74h', '5 SWAPF STATUS, W', '6 MOVWF 75h', '7 MOVF PCLATH, W', '8 MOVWF 76h', '9 CLRF PCLATH', `10 INCF ${texts(r, 'isr')[6].split(' ')[1]} F`,
    '11 BCF INTCON, 1', '12 MOVF 76h, W', '13 MOVWF PCLATH', '14 SWAPF 75h, W', '15 MOVWF STATUS', '16 SWAPF 74h, F', '17 SWAPF 74h, W', '18 RETFIE']);
  assert.equal(r.ram, 4);
  // a return in its middle gives them back too; ei and di
  const two = built(`${XC}volatile unsigned char n; void __interrupt() isr(void) { if (n > 4) return; n++; } void main(void) { ei(); di(); for (;;); }`);
  assert.equal(texts(two, 'isr').filter((t) => t === 'RETFIE').length, 1);
  assert.deepEqual(texts(two, 'main').slice(0, 3), ['BSF INTCON, 7', 'BCF INTCON, 7', 'BTFSC INTCON, 7']);
  // with none, a RETFIE alone, and nothing kept
  assert.deepEqual(built('void main(void) { for (;;); }').code.filter((i) => i.addr === 4).map((i) => i.text), ['RETFIE']);
});
test('#10325 main\'s end starts the program again with its interrupts off', () => {
  const r = built(`${XC}volatile unsigned char n; unsigned char x[20]; void __interrupt() isr(void) { n++; } void main(void) { x[0] = 1; ei(); }`), end = texts(r, 'main').slice(-6);
  assert.deepEqual(end.map((t) => t.replace(/0x\w+/, '…')), ['BCF INTCON, 7', 'BTFSC INTCON, 7', 'GOTO …', 'CLRF STATUS', 'CLRF PCLATH', 'GOTO …']);
});

test('#10325 the stack: the program\'s deepest calls, one for the interrupt, then its own: eight run, nine are refused with both chains', () => {
  const chain = (p, n) => Array.from({ length: n }, (_, i) => `void ${p}${n - i}(void) { ${i ? `${p}${n - i + 1}();` : 'v++;'} }`).join('\n');
  const src = (a, b) => `${XC}volatile unsigned char v, done;\n${chain('p', a)}\n${chain('q', b)}\nvoid __interrupt()\n isr(void) { q1(); }\nvoid main(void) { INTCON = ${ON}; p1(); di(); done = 1; for (;;); }`;
  const r = ran(src(4, 3));
  assert.deepEqual([r.log, r.get('v') !== 0], [[], true]);
  assert.deepEqual(errorsOf(src(5, 3)), ['12: main calls p1 calls p2 calls p3 calls p4 calls p5, and the interrupt may come there: isr calls q1 calls q2 calls q3: 9 levels of the chip\'s stack, which holds 8']);
  // a product is a call too, in the interrupt's copy
  assert.deepEqual(errorsOf(src(4, 3).replace('v++; }\nvoid q2', 'v = v * v; }\nvoid q2')), ['11: main calls p1 calls p2 calls p3 calls p4, and the interrupt may come there: isr calls q1 calls q2 calls q3 calls the product of 8 bits: 9 levels of the chip\'s stack, which holds 8']);
});

test('#10325 what an interrupt function cannot be: its exact text and its line', () => {
  for (const [line, ...text] of [
    ['int __interrupt() f(void) { return 1; }', '2: f: the interrupt\'s function takes nothing and returns nothing: void __interrupt() f(void)'], ['void __interrupt() f(int a) { }', '2: f: the interrupt\'s function takes nothing and returns nothing: void __interrupt() f(void)'],
    ['void __interrupt(high_priority) f(void) { }', '2: this chip\'s interrupts have no priority: __interrupt()'], ['void interrupt f(void) { }', '2: the interrupt\'s function is written void __interrupt() name(void)'], ['void __interrupt f(void) { }', '2: the interrupt\'s function is written void __interrupt() name(void)'],
    ['void __interrupt() f(void) { }\nvoid __interrupt() g(void) { }', '3: g: the chip has one interrupt, and f is its function (main.c, line 2)'], ['void __interrupt() x;', '2: __interrupt() is for a function'], ['int __interrupt() x;', '2: __interrupt() is for a function'],
    ['void __interrupt() f(void);', '2: f is declared and not defined: is its .c in the project?'], ['void __interrupt() f(void) { f(); }', '2: f is the interrupt\'s function: the program does not call it'],
    ['void __interrupt() f(void) { }\nvoid h(void) { f(); }', '3: f is the interrupt\'s function: the program does not call it'],
    ['void h(void);\nvoid k(void) { h(); }\nvoid h(void) { k(); }\nvoid __interrupt() f(void) { h(); }', '3: h calls k calls h: recursion is not supported'],
  ]) assert.deepEqual(errorsOf(`\n${line}\nvoid main(void) { for (;;); }`), text, line);
  assert.deepEqual(errorsOf('void __interrupt() main(void) { }'), ['1: main is not the interrupt\'s function']);
  // (with the first values of 280 bytes, which are before main in the same page, it has no room; without them it has)
  const long = Array.from({ length: 145 }, (_, i) => `x += ${i + 1000}; x ^= y;`).join(' '), first = ['a', 'b', 'c', 'd'].map((n) => `unsigned char ${n}[70] = { ${new Array(70).fill(7)} };`).join(' ');
  const src = (more) => `volatile int x, y; ${first}\nvoid __interrupt() isr(void) { ${long} }\nvoid main(void) { x = 1${more}; for (;;); }`;
  assert.ok(texts(built(src('')), 'isr').length > 1500);
  assert.deepEqual(errorsOf(src(' + a[0] + b[0] + c[0] + d[0]')), ['2: the program memory is full: isr has no room in the PIC16F877A\'s 8192 words: the interrupt\'s function is whole in the first 2048']);
  assert.deepEqual(errorsOf('void main(void) { ei(); }'), ['1: ei needs #include <xc.h>']);
});
