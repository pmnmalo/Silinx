// What the PIC16 C compiler leaves out of its code (#10325, packages/silinx-pic24/src/pic16/cc/copies.js, gen.js): its copies, its
// second tests, its wide shifts and comparisons, by the exact instructions; what it may not leave out: a volatile's reading
// and writing, each once and in the program's order; and the results, run, where memory is shared.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { built, ran } from './pic24-pic16-cc-lib.mjs';
import { withoutCopies } from '../packages/silinx-pic24/src/pic16/cc/copies.js';

const TOP = '#include <xc.h>\nvolatile int x, y; volatile unsigned char v, u; volatile long L; int i, j; unsigned int w; unsigned char a, b, c; signed char s; unsigned char t[4]; struct { volatile unsigned char g; } m;\nint two(int p) { return p + 1; } int one(int p, int q) { return p - q; }\nvoid main(void) {\n';
// (the instructions of a line, with no address)
const code = (line) => built(`${TOP}${line}\nNOP(); for (;;) ; }`, { quiet: true }).code.filter((k) => k.fn === 'main' && k.at?.line === 5).map((k) => k.text.replace(/^GOTO .*/, 'GOTO')).join('; ');

test('#10325 a volatile sum in its place: each byte read once and written once, as a plain one', () => {
  assert.equal(code('x += 5;'), 'MOVLW 0x05; ADDWF x+0, F; MOVF x+1, W; BTFSC STATUS, 0; ADDLW 0x01; MOVWF x+1');
  assert.equal(code('x ^= y;'), 'MOVF y+0, W; XORWF x+0, F; MOVF y+1, W; XORWF x+1, F');
  assert.equal(code('m.g += 3;'), 'MOVLW 0x03; ADDWF m, F');
  assert.equal(code('PORTB = PORTC & 15;'), 'MOVF PORTC, W; ANDLW 0x0F; MOVWF PORTB');
  assert.equal(code('x = two(3);').split('CALL')[1].replace(/^ \w+; /, ''), 'MOVF two_s_result+0, W; MOVWF x+0; MOVF two_s_result+1, W; MOVWF x+1');
  assert.ok(code('L = L + x;').split('; ').length < 36);
});

test('#10325 ... and what is volatile is still read and written as often as the program says, in its order', () => {
  const times = (line, what) => code(line).split('; ').filter((k) => what.test(k)).length;
  assert.equal(code('a = RCREG; b = RCREG;'), 'MOVF RCREG, W; MOVWF a; MOVF RCREG, W; MOVWF b');
  assert.equal(code('a = v; b = v;'), 'MOVF v, W; MOVWF a; MOVF v, W; MOVWF b');
  assert.equal(code('a = m.g; b = m.g;'), 'MOVF m, W; MOVWF a; MOVF m, W; MOVWF b');
  assert.equal(code('v = PORTB; u = v;'), 'MOVF PORTB, W; MOVWF v; MOVF v, W; MOVWF u');
  assert.equal(code('v = v;'), 'MOVF v, F');
  assert.equal(times('v;', /v, W/), 1);
  // (a shift is made in more than one step: not where it is seen)
  assert.equal(times('v = u << 2;', /\bv\b/), 1);
  assert.equal(times('v <<= 3;', /\bv\b/), 2);
  assert.equal(times('PORTB = PORTB >> 1;', /PORTB/), 2);
  assert.equal(times('x = x + x;', /x\+0/), 2);
  // (STATUS read before the compiler's own instructions change it)
  assert.match(code('a = STATUS + b;'), /^MOVF STATUS, W; MOVWF temporary/);
});

test('#10325 a value in as many bytes as hold it: shifts to the right and comparisons', () => {
  assert.equal(code('a = b >> 4;'), 'SWAPF b, W; ANDLW 0x0F; MOVWF a');
  assert.equal(code('a = b >> 1;'), 'BCF STATUS, 0; RRF b, W; MOVWF a');
  assert.equal(code('i = j << 1;'), 'BCF STATUS, 0; RLF j+0, W; MOVWF i+0; RLF j+1, W; MOVWF i+1');
  assert.equal(code('i = j >> 1;'), 'RLF j+1, W; RRF j+1, W; MOVWF i+1; RRF j+0, W; MOVWF i+0');
  assert.equal(code('if (s > 5) a = 1;'), 'MOVF s, W; XORLW 0x80; SUBLW 0x85; BTFSC STATUS, 0; GOTO; MOVLW 0x01; MOVWF a');
  assert.equal(code('if (--a) b = 1;'), 'DECF a, F; BTFSC STATUS, 2; GOTO; MOVLW 0x01; MOVWF b');
  assert.equal(code('a = b < 3;'), 'CLRF a; MOVLW 0x03; SUBWF b, W; BTFSC STATUS, 0; GOTO; INCF a, F');
  assert.match(code('a = t[b++];'), /^MOVF b, W; ADDLW 0x\w\w; MOVWF FSR; INCF b, F; MOVF INDF, W; MOVWF a$/);
});

test('#10325 ... the results of those at their ends', () => {
  const values = [0, 1, 5, 127, 128, 255, 256, 32767, 32768, 40000, 65535];
  const wide = (v) => (v > 32767 ? v - 65536 : v), narrow = (v) => ((v & 0xff) > 127 ? (v & 0xff) - 256 : v & 0xff), want = [];
  const lines = values.flatMap((v) => {
    want.push(wide(v) < 5 ? 1 : 0, narrow(v) < 5 ? 1 : 0, wide(narrow(v)) >> 3, narrow(v) < (v & 0xff) ? 1 : 0, (v & 0xff) + 200 > 300 ? 1 : 0, ((v & 0xff) + 200) >> 1, wide(v) < -128 ? 1 : 0, narrow(v) >= -128 ? 1 : 0, narrow(v) > -128 ? 1 : 0, wide(v) === narrow(v) ? 1 : 0);
    return `w = ${v}u; a = w; s = w; put((int)w < 5); put((signed char)w < 5); put(s >> 3); put(s < a); put(a + 200 > 300); put((a + 200) >> 1); put((int)w < -128); put(s >= -128); put(s > -128); put((int)w == s);`;
  });
  const chunk = 3;
  for (let k = 0; k < lines.length; k += chunk) {
    const part = want.slice(k * 10, (k + chunk) * 10), n = part.length;
    const r = ran(`unsigned int w; unsigned char a, at, done; signed char s; int out[${n}];\nvoid put(int v) { out[at++] = v; }\nvoid main(void) { ${lines.slice(k, k + chunk).join('\n')}\ndone = 1; for (;;) ; }`, { quiet: true, cycles: 1e6 });
    const { addr } = r.r.variables.out, { mem } = r.node.mcu.cpu;
    assert.deepEqual(Array.from({ length: n }, (_, i) => wide(mem[addr + 2 * i] | (mem[addr + 2 * i + 1] << 8))), part);
  }
});

test('#10325 a result and a parameter of two functions may have the same memory: none is written over before it is read', () => {
  // f's parameters after g's result, in both orders; a program of them all, each in each other's arguments
  const src = `int done, r0, r1, r2, r3; long q;
int g(int a) { int k = a * 3; return k + 1; }
int f(int a, int b, int c) { return a * 100 + b * 10 + c; }
long h(char a, long b) { return b - a; }
void main(void) { r0 = f(1, 2, g(1)); r1 = f(g(0), g(1), 5); r2 = g(f(1, g(2), 3)) + f(g(1), 1, 1); q = h(7, h(g(3), 100000)); r3 = f(1, 2, 3) - g(4); done = 1; for (;;) ; }`;
  const { r, node } = ran(src, { quiet: true, cycles: 1e6 }), { mem } = node.mcu.cpu;
  const of = (n, size = 2) => Array.from({ length: size }, (_, i) => mem[r.variables[n].addr + i] * 2 ** (8 * i)).reduce((x, y) => x + y);
  assert.deepEqual([of('r0'), of('r1'), of('r2'), of('q', 4), of('r3')], [124, 145, 520 + 411, 99983, 110]);
});

test('#10325 withoutCopies: only what is dead after, inside a block; one that another block reads is kept', () => {
  const f = {}, sym = (name) => ({ obj: { name, size: 1, fn: null, sym: { name } }, off: 0, size: 1 }), t = { obj: { name: 't', size: 1, fn: f, temp: true }, off: 0, size: 1 };
  const [p, q, z] = ['p', 'q', 'z'].map(sym), mov = (d, a) => ({ o: 'mov', d, a, n: 1 }), ret = { o: 'ret' };
  assert.deepEqual(withoutCopies([mov(t, p), mov(q, t), ret], f), [mov(q, p), ret]);
  assert.deepEqual(withoutCopies([mov(t, p), mov(p, q), mov(z, t), ret], f), [mov(z, p), mov(p, q), ret]);
  const swap = [mov(t, p), mov(p, q), mov(q, t), ret];
  assert.deepEqual(withoutCopies(swap, f), swap);
  const loop = [mov(t, p), { o: 'label', l: 1 }, mov(q, t), mov(p, z), { o: 'br', cc: 'ne', a: z, b: { lit: 0 }, n: 1, l: 1 }, ret];
  assert.deepEqual(withoutCopies(loop, f), loop);
  const call = [mov(t, p), { o: 'call', fn: {} }, mov(q, t), ret];
  assert.deepEqual(withoutCopies(call, f), call);
});

test('#10325 withoutCopies leaves what would read, write or order otherwise: volatiles, FSR, shared memory, overlapping bytes', () => {
  const f = { name: 'f' }, g = { name: 'g' }, h = { name: 'h' }, ret = { o: 'ret' };
  const object = (name, size = 1, o = {}) => ({ name, size, fn: null, sym: { name, ...o } }), at = (obj, size = obj.size, off = 0) => ({ obj, off, size });
  const [p, q, z, V, U] = [object('p'), object('q'), object('z'), object('V', 1, { volatile: true }), object('U', 1, { volatile: true })].map((x) => at(x));
  const t = at({ name: 't', size: 1, fn: f, temp: true }), INDF = { sfr: 0, off: 0, size: 1 }, PORTB = { sfr: 6, off: 0, size: 1 }, one = { lit: 1 };
  const mov = (d, a, n = 1) => ({ o: 'mov', d, a, n }), add = (d, a, b, n = 1) => ({ o: 'add', d, a, b, n });
  const kept = (...code) => assert.deepEqual(withoutCopies([...code, ret], f), [...code, ret]);
  // read once, though used twice, in one operation and in two
  kept(mov(t, V), add(q, t, t));
  kept(mov(t, V), add(p, t, one), add(q, t, one));
  // a register read before the next volatile one is written; two volatile variables only read, in either order
  kept(mov(t, PORTB), mov(U, p), add(z, t, q));
  assert.deepEqual(withoutCopies([mov(t, V), add(p, U, one), add(z, t, q), ret], f), [add(p, U, one), add(z, V, q), ret]);
  // what FSR reaches may be the variable
  kept(mov(t, p), mov(INDF, q), add(z, t, q));
  kept(add(t, q, z), mov(at(object('r')), INDF), mov(p, t));
  kept(add(t, q, z), mov(at(object('r')), U), mov(V, t));
  // a pointer to a const may read the variable that the result goes to
  const from = { name: 'from', size: 2, fn: f }, fetch = { o: 'fetch', d: at(object('r')), a: at(from), n: 1 };
  kept(add(t, q, z), fetch, mov(p, t));
  kept(add(t, q, z), fetch, mov(V, t));
  // g's memory and h's may be the same
  const [ofG, ofH] = [g, h].map((fn) => at({ name: 'k', size: 1, fn }));
  kept(mov(t, ofG), mov(ofH, p), add(z, t, q));
  // p = p++; p++ + p
  kept(mov(t, p), add(p, p, one), mov(p, t));
  kept(mov(t, p), add(p, p, one), add(z, t, p));
  // two bytes that overlap their operand by one
  const wide = object('wide', 4), t2 = at({ name: 't2', size: 2, fn: f, temp: true }), Q = at(object('Q', 2)), Y = at(object('Y', 2));
  kept(add(t2, at(wide, 2, 1), Q, 2), mov(at(wide, 2), t2, 2));
  // 32 bits: the first operand is copied before the second is added
  const [P4, Q4] = ['P4', 'Q4'].map((n) => at(object(n, 4))), t4 = at({ name: 't4', size: 4, fn: f, temp: true });
  kept(add(t4, Q4, P4, 4), mov(P4, t4, 4));
  // a temporary written in part by the next block: its other byte still read there
  kept(mov(t2, Q, 2), mov(Y, t2, 2), { o: 'label', l: 1 }, mov(at(t2.obj, 1), p), mov(Q, t2, 2));
});

test('#10325 Z known only where the last instruction left it: not after a skip, a call or another writing', () => {
  const reads = (line, what) => code(line).split('; ').includes(what);
  assert.ok(!reads('if (--a) b = 1;', 'MOVF a, W'));
  assert.ok(reads('--a; a = 5; if (a) b = 1;', 'MOVF a, W'));
  // (the high byte's INCF is skipped: Z is still the low one's)
  const r = ran('unsigned int w; unsigned char a, b, c, d, e = 1, done;\nvoid other(void) { --e; }\nvoid main(void) { w = 0xfe; w++; if (w >> 8) a = 1; w++; if (w >> 8) b = 1; c = 2; --c; other(); if (c) d = 1; done = 1; for (;;) ; }', { quiet: true, cycles: 1e5 });
  assert.deepEqual(['a', 'b', 'd'].map((n) => r.get(n)), [0, 1, 1]);
});

test('#10325 a volatile shifted to the right has its sign read once; a value cast to a byte compared in one', () => {
  assert.equal(code('i = x >> 1;').split('; ').filter((k) => /x\+1/.test(k)).length, 1);
  assert.doesNotMatch(code('if ((signed char)i > 5) a = 1;'), /i\+1/);
  assert.equal(code('if ((signed char)i > 5) a = 1;').split('; ').length, 7);
});

test('#10325 a value that 3 bytes hold is divided and multiplied in 4', () => {
  const [w, u, q] = [65535, 65001, 0x12345678];
  const r = ran(`unsigned int w, u; unsigned long q, a, b, c, d; unsigned char e, done;
void main(void) { w = ${w}u; u = ${u}u; q = ${q}; a = ((unsigned long)w + u) / 3; b = ((unsigned long)w + u) % 1000; c = ((q * 7) & 0xffff) + w; d = 1000000 / ((unsigned long)w + u);
if (((q * 7) & 0xffff) + w > ((unsigned long)u + w) / 2) e = 1; done = 1; for (;;) ; }`, { quiet: true, cycles: 1e6 }), { mem } = r.node.mcu.cpu;
  const long = (n) => [0, 1, 2, 3].reduce((x, i) => x + mem[r.r.variables[n].addr + i] * 2 ** (8 * i), 0), low = Number(BigInt(q) * 7n & 0xffffn);
  assert.deepEqual(['a', 'b', 'c', 'd'].map(long), [Math.floor((w + u) / 3), (w + u) % 1000, low + w, Math.floor(1000000 / (w + u))]);
  assert.equal(r.get('e'), low + w > Math.floor((w + u) / 2) ? 1 : 0);
});
