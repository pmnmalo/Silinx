// Random C programs for the comparison of Silinx HLS (#9760): a function top of a few scalars and an output pointer, and a
// main that calls it on edge and random values and prints what it gives. Two of three are of integers (8 to 64 bits, an
// array, a loop, a switch), the third of float and double too (math.h, conversions to integers of up to 64 bits). Nothing in
// them is undefined or left to the compiler, given -fwrapv and -fsigned-char: no index out of its array, no shift by the
// type's width, no division by 0 nor of the smallest number by -1, no float converted to an integer that cannot hold it,
// no NaN printed by its bits. A generator of choices (test/corpus/writers-lib.mjs): cProgram(d) -> { text, … }.
import { designOfDraws } from './writers-lib.mjs';

const INTS = [['int', 32], ['unsigned', 32], ['signed char', 8], ['unsigned char', 8], ['short', 16], ['unsigned short', 16], ['long long', 64], ['unsigned long long', 64]];
const intType = (d) => d.pick(INTS)[0];
const floatType = (d) => d.pick(['float', 'double']);
// (a float's value clamped to what the integer holds first: a NaN is the constant, fmax's other operand)
const TO_INT = ['(long long)fmin(fmax(X, -1e15), 1e15)', '(int)fmin(fmax(X, -1e6), 1e6)', '(unsigned long long)fmin(fmax(X, 0.5), 1e18)', '(unsigned)fmin(fmax(X, 0.5), 4e9)', '(short)fmin(fmax(X, -3e4), 3e4)'];
const MATH = ['fabs(X)', 'fabsf((float)X)', 'floor(X)', 'ceilf((float)X)', 'trunc(X)', 'roundf((float)X)', 'sqrtf(fabsf((float)X))', 'fmax(X, 1.0)', 'fminf((float)X, 2.0f)', 'copysign(X, -1.0)'];

/** An integer expression of the variables in s ({ ints, floats, array }). */
function int(d, s, depth) {
  const x = () => int(d, s, depth - 1);
  return d.span(() => {
    const k = depth <= 0 ? 0 : d(s.floats.length ? 22 : 20);
    if (k < 3) return d(4) < 3 ? d.pick(s.ints) : d.pick(['1', '0', '7', '100', '300', '-3', '40u', '0x8000', '5LL', '0xffffffff']);
    if (k < 9) return `(${x()} ${d.pick(['+', '-', '*', '&', '|', '^'])} ${x()})`;
    if (k < 11) return `(${x()} ${d.pick(['>>', '<<'])} ${d(2) ? `(${x()} & ${d.pick([7, 15, 31])})` : d(20)})`;
    if (k < 12) return `(${x()} ${d.pick(['/', '%'])} ${d.pick(['3', '7u', '-5', `((${x()} & 15) + 1)`])})`;
    if (k < 14) return cond(d, s, depth);
    if (k < 16) return `(${cond(d, s, depth - 1)} ? ${x()} : ${x()})`;
    if (k < 18) return `((${intType(d)})${x()})`;
    if (k < 19) return `(${d.pick(['~', '- ', '!'])}${x()})`;
    if (k < 20) return s.array ? `m[${x()} & 3]` : x();
    return d.pick(TO_INT).replace('X', () => real(d, s, depth - 1));
  });
}
/** A float or double expression. */
function real(d, s, depth) {
  const x = () => real(d, s, depth - 1);
  // (an integer of 64 bits converted to a float is refused)
  const narrow = () => `(${d.pick(['int', 'unsigned', 'short'])})${int(d, s, depth - 1)}`;
  return d.span(() => {
    const k = depth <= 0 ? 0 : d(16);
    if (k < 2) return d(4) < 3 ? d.pick(s.floats) : d.pick(['0.5', '0.5f', '1.0f', '-2.25f', '0.1', '0.1f', '3.0', '1e10f', '1e-5']);
    if (k < 8) return `(${x()} ${d.pick(['+', '-', '*', '/'])} ${x()})`;
    if (k < 10) return `(${x()} ${d.pick(['+', '-', '*'])} ${narrow()})`;
    if (k < 11) return `(- ${x()})`;
    if (k < 12) return `(${cond(d, s, depth - 1)} ? ${x()} : ${x()})`;
    if (k < 14) return `(${floatType(d)})${d(2) ? x() : narrow()}`;
    return d.pick(MATH).replace('X', x);
  });
}
function cond(d, s, depth) {
  return d.span(() => {
    const k = d(6), o = d.pick(['<', '>', '==', '!=', '<=', '>=']);
    if (k === 5 && depth > 0) return `(${cond(d, s, depth - 1)} ${d.pick(['&&', '||'])} ${cond(d, s, depth - 1)})`;
    return s.floats.length && k > 2 ? `(${real(d, s, depth - 1)} ${o} ${real(d, s, depth - 1)})` : `(${int(d, s, depth - 1)} ${o} ${int(d, s, depth - 1)})`;
  });
}

function stmt(d, s, depth, ind) {
  const pad = ' '.repeat(ind);
  const give = () => {
    if (s.floats.length && d(2)) return `${d.pick(s.floats)} ${d.pick(['=', '+=', '-=', '*='])} ${real(d, s, 2)};`;
    return `${s.array && d(3) === 2 ? `m[${int(d, s, 1)} & 3]` : d.pick(s.ints.filter((v) => v !== 'k'))} ${d.pick(['=', '+=', '-=', '^='])} ${int(d, s, 2)};`;
  };
  return d.span(() => {
    const k = depth <= 0 ? 0 : d(8);
    if (k < 4) return `${pad}${give()}`;
    if (k < 6) return `${pad}if (${cond(d, s, 1)}) {\n${stmt(d, s, depth - 1, ind + 2)}\n${pad}} else {\n${stmt(d, s, depth - 1, ind + 2)}\n${pad}}`;
    if (k < 7 && !s.ints.includes('k')) {
      const inner = { ...s, ints: [...s.ints, 'k'] };
      const pragma = d.pick(['', '\n#pragma HLS PIPELINE', '\n#pragma HLS UNROLL']);
      return `${pad}for (int k = 0; k < ${2 + d(3)}; k++) {${pragma}\n${d.many(1, 2, () => stmt(d, inner, depth - 1, ind + 2)).join('\n')}\n${pad}}`;
    }
    return `${pad}switch (${int(d, s, 1)} & 3) {\n${pad}case 0: ${give()} break;\n${pad}case 2: ${give()}\n${pad}default: ${give()}\n${pad}}`;
  });
}

/** A program: { text, … }. The results of a float are printed whole (%a would be the compiler's own form: %.17g). */
export function cProgram(d) {
  const floats = d(3) === 2;
  // (a float's operations are slow to simulate, #2599: small programs, in one of the languages)
  const langs = floats ? [d.pick(['vhdl', 'verilog'])] : undefined;
  const types = floats ? [floatType(d), floatType(d), intType(d)] : [intType(d), intType(d), intType(d)];
  const params = ['a', 'b', 'c'], s = { ints: floats ? ['c'] : [...params], floats: floats ? ['a', 'b'] : [], array: false };
  const out = floats && d(2) ? d.pick(['long long', 'unsigned long long']) : intType(d), ret = floats ? floatType(d) : intType(d);
  const L = [];
  // (the operations' limit: its shared units are chosen by the operands' types)
  if (floats && d(4) === 3) L.push(`#pragma HLS ALLOCATION operation instances=${d.pick(['fadd', 'fmul', 'dadd', 'dmul'])} limit=1`);
  if (!floats && d(3) === 2) {
    L.push(`  ${intType(d)} m[4] = {${[0, 1, 2, 3].map(() => d.pick(['1', '0', '5', '100', '77'])).join(', ')}};`);
    s.array = true;
  }
  // (a name of its own for each: a part left out of the design leaves none unknown)
  d.many(1, floats ? 2 : 3, (k) => {
    const real_ = floats && d(3) > 0, t = real_ ? floatType(d) : intType(d);
    L.push(`  ${t} x${k} = ${real_ ? real(d, s, 2) : int(d, s, 3)};`);
    (real_ ? s.floats : s.ints).push(`x${k}`);
  });
  L.push(...d.many(0, floats ? 1 : 2, () => stmt(d, s, floats ? 1 : 2, 2)), `  *o = ${floats && d(2) ? d.pick(TO_INT).replace('X', () => real(d, s, 1)) : int(d, s, 1)};`, `  return ${floats ? real(d, s, 1) : int(d, s, 2)};`);
  const arg = (t) => (/float|double/.test(t) ? `(${t})${d.pick(['1.0', '0.0', '-1.5', '0.1', '3.14159', '-0.0', '1e30', '-1e-30', '16777217.0', '123456.789', '-7e9'])}`
    : `(${t})${d.pick(['1', '0', '-1', '127', '200', '16777217', '65535', '0x80000000', '-9000000000LL', `${d(65536)}`])}`);
  const show = floats ? 'if (y != y) printf("nan %lld\\n", (long long)o); else printf("%.17g %lld\\n", (double)y, (long long)o);' : 'printf("%lld %lld\\n", (long long)y, (long long)o);';
  const calls = d.many(1, floats ? 3 : 6, () => `  { ${ret} y = top(${types.map(arg).join(', ')}, &o); ${show} }`);
  const text = `#include <stdio.h>\n#include <math.h>\n${ret} top(${params.map((p, i) => `${types[i]} ${p}`).join(', ')}, ${out} *o) {\n${L.join('\n')}\n}\nint main(void) {\n  ${out} o;\n${calls.join('\n')}\n  return 0;\n}\n`;
  return { lang: 'c', path: 't.c', top: 'top', text, langs };
}

export const cDesign = (seed) => designOfDraws(cProgram, { seed });
