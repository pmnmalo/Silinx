// The operators whose result depends on their operands' sign and high bits, translated to VHDL (#9334): >>, >>>, / and %,
// of signed, unsigned and mixed operands, of several widths, of negative values, and of the result of another operator
// ((x | y) / 3). The VHDL compiles with no warning, and simulates as the Verilog and as a reference written here with BigInt: an
// expression's width and sign are its context's (IEEE 1364-2005 5.4.1, 5.5.1, 5.5.2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf, rng } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

// the inputs: s signed, u unsigned, of 8 and 12 bits; k, a shift; b, a bit
const IN = { s: [8, true], t: [8, true], sw: [12, true], u: [8, false], v: [8, false], uw: [12, false], k: [3, false], b: [1, false] };
// ------------------------------------------------------------------ the reference: a Verilog expression's text read and evaluated
const LEVELS = [['|'], ['^', '~^'], ['&'], ['==', '!='], ['<', '<=', '>', '>='], ['<<', '>>', '>>>'], ['+', '-'], ['*', '/', '%']];
function read(text) {
  const toks = text.match(/~\^|>>>|<<|>>|[<>=!]=|\d+|\w+|\S/g);
  let i = 0;
  const level = n => {
    if (n === LEVELS.length) return unary();
    let a = level(n + 1);
    while (LEVELS[n].includes(toks[i])) a = { o: toks[i++], a, b: level(n + 1) };
    return a;
  };
  const unary = () => {
    const t = toks[i++];
    if (t === '(') { const e = level(0); i++; return e; }
    if (t === '~' || t === '-') return { o: t, a: unary() };
    return /^\d/.test(t) ? { n: BigInt(t) } : { name: t };
  };
  return level(0);
}
const isRel = o => /^([<>]=?|[=!]=)$/.test(o), isShift = o => /^(<<|>>>?)$/.test(o);
function own(e) {
  if (e.name) return IN[e.name];
  if (e.n != null) return [32, true];
  if (!e.b || isShift(e.o)) return own(e.a);
  if (isRel(e.o)) return [1, false];
  const [a, b] = [own(e.a), own(e.b)];
  return [Math.max(a[0], b[0]), a[1] && b[1]];
}
// the value of e at the width w and the sign s of its context
function value(e, env, w, s) {
  const cut = x => (s ? BigInt.asIntN(w, x) : BigInt.asUintN(w, x));
  if (e.n != null) return cut(e.n);
  if (e.name) return s ? env[e.name] : BigInt.asUintN(IN[e.name][0], env[e.name]);
  if (!e.b) { const a = value(e.a, env, w, s); return cut(e.o === '~' ? ~a : -a); }
  if (isRel(e.o)) {
    const [x, y] = [own(e.a), own(e.b)], W = Math.max(x[0], y[0]), S = x[1] && y[1], a = value(e.a, env, W, S), b = value(e.b, env, W, S);
    return { '==': a === b, '!=': a !== b, '<': a < b, '<=': a <= b, '>': a > b, '>=': a >= b }[e.o] ? 1n : 0n;
  }
  const a = value(e.a, env, w, s);
  if (isShift(e.o)) {
    const n = BigInt.asUintN(own(e.b)[0], value(e.b, env, ...own(e.b)));
    return cut(e.o === '<<' ? a << n : e.o === '>>' ? BigInt.asUintN(w, a) >> n : a >> n);
  }
  const b = value(e.b, env, w, s);
  switch (e.o) {
    case '+': return cut(a + b);
    case '-': return cut(a - b);
    case '*': return cut(a * b);
    case '/': return cut(a / b);
    case '%': return cut(a % b);
    case '&': return cut(a & b);
    case '|': return cut(a | b);
    case '~^': return cut(~(a ^ b));
  }
  return cut(a ^ b);
}

// ------------------------------------------------------------------ the two texts simulated
/** Each [expression, the width it is given to, signed], in one module: what differs from the reference. */
function wrongOf(list, { runs = 40, seed = 9334 } = {}) {
  const decl = (dir, [w, s], n) => `${dir} ${s ? 'signed ' : ''}${w > 1 ? `[${w - 1}:0] ` : ''}${n}`;
  const text = `module m(${[...Object.entries(IN).map(([n, T]) => decl('input', T, n)), ...list.map(([, w, s], j) => decl('output', [w, s], `z${j}`))].join(',\n  ')});
${list.map(([f], j) => `  assign z${j} = ${f};`).join('\n')}
endmodule
`;
  const r = translateSource(text, { path: 'm.v', to: 'vhdl' });
  assert.deepEqual(r.errors, []);
  const sims = [['Verilog', 'm.v', 'verilog', text], ['VHDL', 'm.vhd', 'vhdl', r.text]].map(([name, path, lang, src]) => {
    const d = designOf([{ path, lang, text: src }], 'm');
    assert.deepEqual([...d.lib.errors, ...d.diags].map(m => `${m.line}: ${m.message}: ${src.split('\n')[m.line - 1]}`), [], `${name}: no warnings`);
    return { name, sim: new Simulator(d, {}), port: new Map(d.top.ports.map(p => [p.name.toLowerCase(), p.sig])) };
  });
  const trees = list.map(([f]) => read(f)), rnd = rng(seed), wrong = new Set();
  for (let run = 1; run <= runs; run++) {
    // (the first ones the extremes; never 0: a divisor)
    const env = Object.fromEntries(Object.entries(IN).map(([n, [w, s]], j) => {
      const M = 2 ** w, x = [M / 2, M - 1, M - 3, 1, M / 2 - 1][(run + j * (run > 5 ? 3 : 0)) % 5], bits = BigInt(run <= 10 ? x : 1 + Math.floor(rnd() * (M - 1)));
      return [n, s ? BigInt.asIntN(w, bits) : bits];
    }));
    for (const { name, sim, port } of sims) {
      for (const [n, [w]] of Object.entries(IN)) sim.force(port.get(n), V.fromInt(BigInt.asUintN(w, env[n]), w, false));
      sim.run(run * 1000);
      list.forEach(([f, w, s], j) => {
        const got = port.get(`z${j}`).val, [ow, os] = own(trees[j]), want = BigInt.asUintN(w, value(trees[j], env, Math.max(w, ow), os));
        if (got.x || BigInt(got.v) !== want) wrong.add(`${name}: ${s ? 'signed ' : ''}[${w - 1}:0] z = ${f}`);
      });
    }
  }
  for (const { name, sim } of sims) assert.deepEqual(sim.log.map(l => l.text), [], `${name}: no message`);
  return [...wrong];
}
// each expression given to a narrower, an equal and a wider vector, signed and unsigned
const everywhere = list => list.flatMap(f => [4, 8, 16, 40].flatMap(w => [[f, w, true], [f, w, false]]));

for (const [what, a, b, wide] of [['signed', 's', 't', 'sw'], ['unsigned', 'u', 'v', 'uw'], ['signed by unsigned', 's', 'u', 'uw'], ['unsigned by signed', 'u', 's', 'sw']]) {
  test(`#9334 >>, >>>, / and % in VHDL, ${what}: the values of the Verilog and of the reference, no warnings`, () => {
    assert.deepEqual(wrongOf(everywhere([
      `${a} >> 2`, `${a} >> k`, `${a} >>> 2`, `${a} >>> k`, `${a} << 2`, `${a} / 3`, `${a} % 3`, `${a} / ${b}`, `${a} % ${b}`,
      `${a} / ${wide}`, `${a} % ${wide}`, `${wide} / ${b}`, `${wide} % ${b}`, `${a} / 300`, `${a} % 300`, `1000 / ${b}`, `1000 % ${b}`, `${a} / ${b} / 2`,
    ])), []);
  });
  test(`#9334 the result of another operator divided or shifted in VHDL, ${what}`, () => {
    assert.deepEqual(wrongOf(everywhere([
      `(${a} | ${b}) / 3`, `(${a} & ${b}) % 3`, `(${a} ^ ${b}) / ${wide}`, `(${a} | ${wide}) % ${b}`, `(${a} | ${b}) >> 1`, `(${a} | ${b}) >>> 1`, `~${a} / 3`, `~(${a} | ${b}) % 5`, `~${a} >> 1`, `-${a} / 3`,
      `(${a} + ${b}) / 2`, `(${a} - ${b}) % 5`, `(${a} * ${b}) / 7`, `(${a} + ${b}) >> 1`, `(${a} - ${b}) >>> 1`, `(${a} << 1) / 3`, `(${a} >> 1) / 3`, `(${a} / 3) | ${b}`, `(${a} % 3) + ${wide}`, `${a} | ${wide}`, `(${a} | 300) / 3`, `(${a} & 200) >> 1`, `${a} ^ 300`, `~${a}`, `-${a}`,
    ])), []);
  });
}
test('#9334 compared: a shift, a quotient, a remainder of signed values', () => {
  assert.deepEqual(wrongOf(['s >> 2 > 5', 's >>> 2 < 0', 's % 3 == -1', '(s | t) / 3 < 5', '(s ^ t) % 3 < 0', 's / t <= sw', 'u >> 2 > 5', '(u | v) / 3 > 5', 's % 3 == t % 3', 's >> 1 == t >> 1', 's < u', '(s | t) == sw'].map(f => [f, 1, false])), []);
});
test('#9344 a sum, a difference, a product compared or joined: its carry and its borrow, at the width Verilog compares at', () => {
  const list = ['u + v > 255', 'u + v == 300', 'u - v < 0', 'u - v > 1000', 'u + v > uw', 'u - v == uw', 'u + v > v', 'u * v > 300', 'u * v == v', 's + t > 127', 's - t < -128', 's + t == sw', 's * t < t', '-u > 5', '~u > 255', '~u == v', '-s > 127', 's + u > 300', '(u + v) * 2 > 600', '(u << 1) > 255', 'u + v + 1 >= 256'];
  assert.deepEqual(wrongOf(list.map(f => [f, 1, false])), []);
});
test('#9344 ~ of a bit given to a vector: the bits above it set', () => {
  assert.deepEqual(wrongOf(everywhere(['~b', '~b & u', 'u & ~b', '~b | s', '(~b) + u', 'u ^ ~b', '~b & b', '(~b & u) >> 1', 'u & b', 'b | u']).concat([['~b', 1, false], ['~b == b', 1, false], ['~b == u', 1, false], ['(~b & b) == 0', 1, false], ['(u & ~b) == u', 1, false]])), []);
});
test('#9334 random expressions of these operators, signed and unsigned operands mixed', () => {
  const rnd = rng(93340), of = a => a[Math.floor(rnd() * a.length)], names = ['s', 't', 'sw', 'u', 'v', 'uw'];
  // (signed operands only in every other one: one unsigned operand makes the whole expression unsigned)
  // (a number only at an operator's right: ~ of an integer has no translation)
  const make = (depth, ns, right = false) => {
    if (!depth) return right && rnd() < 0.3 ? String(of([1, 2, 3, 7, 100, 300])) : of(ns);
    const o = of(['>>', '>>>', '<<', '/', '/', '%', '%', '&', '|', '^', '+', '-', '*', '~', '-u']), a = make(depth - 1, ns);
    if (o === '~') return `(~${a})`;
    if (o === '-u') return `(-${a})`;
    if (isShift(o)) return `(${a} ${o} ${of(['1', '3', 'k'])})`;
    return `(${a} ${o} ${o === '/' || o === '%' ? of([...ns, '3', '7', '300']) : make(Math.floor(rnd() * depth), ns, true)})`;
  };
  const list = Array.from({ length: 240 }, (_, i) => [make(1 + i % 3, i % 2 ? names : names.slice(0, 3)), of([4, 8, 12, 16, 40]), rnd() < 0.5]);
  assert.deepEqual(wrongOf(list, { runs: 25 }), []);
});
test('#9334 the VHDL written: a logical shift of the bits, rem, a signed value of a bitwise operation', () => {
  const vhdl = (f, s = 'signed ') => /\n {4}z <= ([^;]*);/.exec(translateSource(`module m(input ${s}[7:0] x, y, output ${s}[7:0] z);\n assign z = ${f};\nendmodule\n`, { path: 'm.v', to: 'vhdl' }).text)[1];
  assert.equal(vhdl('x >> 2'), 'signed(std_logic_vector(signed(shift_right(unsigned(x), 2))))');
  assert.equal(vhdl('x % 3'), 'signed(std_logic_vector(x rem 3))');
  assert.equal(vhdl('(x | y) / 3'), 'signed(std_logic_vector(signed(std_logic_vector(x) or std_logic_vector(y)) / 3))');
  assert.equal(vhdl('x >> 2', ''), 'std_logic_vector(shift_right(unsigned(x), 2))');
  assert.equal(vhdl('x >>> 2', ''), 'std_logic_vector(shift_right(unsigned(x), 2))');
  assert.equal(vhdl('x % 3', ''), 'std_logic_vector(unsigned(x) mod 3)');
});
test('#9690 a shift amount and an index read on their own, at their own width; ~^ and a number shifted at their context\'s', () => {
  assert.deepEqual(wrongOf(everywhere([
    'u >> (k + 1)', 'u << (k + 1)', 's >>> (k + 1)', 's >> (k + k)', 'u >> (k - 1)', 'uw >> (k * 2)', 'u << (k + b)', 's >>> (b + 1)', 'u >> (k << 1)', 'u >> s', '(u >> (k + 1)) + v',
    'u ~^ v', '(u ~^ 15) * b', 'b ~^ b', '(b ~^ k) + u', '(s ~^ t) / 3', '-b', 'u - (-b)', '1 << k', '1 << (k + 1)', '(1 << k) - 1', 'u * (1 << (k + 1))', '-1 >>> k', 'u & ~(1 << k)', '(u | (0 - 1)) + v',
  ])), []);
});
// a module's outputs, in the Verilog and in its translation, for the inputs given
function outputsOf(text, inputs) {
  const r = translateSource(text, { path: 'm.v', to: 'vhdl' });
  assert.deepEqual(r.errors, []);
  const got = [['m.v', 'verilog', text], ['m.vhd', 'vhdl', r.text]].map(([path, lang, src]) => {
    const d = designOf([{ path, lang, text: src }], 'm');
    assert.deepEqual([...d.lib.errors, ...d.diags].map(m => m.message), [], `${path}: no warnings`);
    const sim = new Simulator(d, {}), port = new Map(d.top.ports.map(p => [p.name.toLowerCase(), p.sig]));
    const out = inputs.map((row, i) => {
      for (const [n, v] of Object.entries(row)) sim.force(port.get(n), V.fromInt(BigInt(v), port.get(n).val.w, false));
      sim.run((i + 1) * 1000);
      return d.top.ports.filter(p => p.dir === 'out').map(p => (port.get(p.name).val.x ? 'x' : Number(port.get(p.name).val.v)));
    });
    assert.deepEqual(sim.log.map(l => l.text), [], `${path}: no message`);
    return out;
  });
  assert.deepEqual(got[1], got[0], 'the VHDL as the Verilog');
  return got[1];
}
test('#9690 an index, a part of a concatenation, an argument, a selector and the values of a ?: at Verilog\'s widths', () => {
  const text = `module m(input [7:0] a, b, input [2:0] h, input c, output i, output [15:0] j, output [8:0] f, output reg [3:0] s, output [15:0] q, output [15:0] g, output [8:0] n);
  function [8:0] same(input [8:0] x);
    same = x;
  endfunction
  assign i = a[h + 1];
  assign j = {a + b, 8'h01};
  assign f = same(a + b);
  assign q = c ? a + b : 8'sb1000_0000;
  assign g = $signed(a + b) + (c ? a + b : b);
  assign n = same(1 + 8'shff) + same(8'shff >>> 5) + $signed(0);
  always @* case (a + b)
    9'h100: s = 1;
    8'h2c: s = 2;
    9'h12c: s = 3;
    default: s = 0;
  endcase
endmodule
`;
  // (worked out by hand: 200 + 100 is 300, 44 in 8 bits; a[8] is past the vector;
  // 8'shff is -1: 1 + -1 is 0, -1 >>> 5 still -1, 511 in 9 bits)
  assert.deepEqual(outputsOf(text, [{ a: 200, b: 100, h: 2, c: 1 }, { a: 255, b: 1, h: 6, c: 0 }]),
    [[1, 0x2c01, 300, 3, 300, 344, 511], [1, 0x0001, 256, 1, 128, 1, 511]]);
});
test('#9690 a signed literal with its first bit set is a negative number: extended, shifted, compared', () => {
  const text = `module m(input signed [3:0] a, output [15:0] x, y, z, output lt);
  assign x = 8'shff >> 2;
  assign y = 8'shff >>> 2;
  assign z = a + 4'sb1000;
  assign lt = 8'shfe < a;
endmodule
`;
  assert.deepEqual(outputsOf(text, [{ a: 1 }, { a: 14 }]), [[0x3fff, 0xffff, 0xfff9, 1], [0x3fff, 0xffff, 0xfff6, 0]]);
});
test('#9720 a ?: whose last value is a condition keeps its other branches', () => {
  const text = 'module m(input s, e, b, d, output y);\n  assign y = s ? e : (b && d);\nendmodule\n';
  assert.match(translateSource(text, { path: 'm.v', to: 'vhdl' }).text, /y <= e when s = '1' else '1' when b = '1' and d = '1' else '0';/);
  assert.deepEqual(outputsOf(text, [{ s: 1, e: 0, b: 1, d: 1 }, { s: 1, e: 1, b: 0, d: 0 }, { s: 0, e: 0, b: 1, d: 1 }]), [[0], [1], [1]]);
});
test('#9690 the VHDL written: the amount resized to its greatest value\'s bits, and only where its sum needs it', () => {
  const vhdl = f => /\n {4}z <= ([^;]*);/.exec(translateSource(`module m(input [7:0] a, input [2:0] h, output [7:0] z);\n assign z = ${f};\nendmodule\n`, { path: 'm.v', to: 'vhdl' }).text)?.[1];
  assert.equal(vhdl('a >> (h + 1)'), 'std_logic_vector(shift_right(unsigned(a), to_integer(resize(unsigned(h), 4) + 1)))');
  assert.equal(vhdl('a >> h'), 'std_logic_vector(shift_right(unsigned(a), to_integer(unsigned(h))))');
  assert.equal(vhdl('1 << h'), 'std_logic_vector(shift_left(to_signed(1, 8), to_integer(unsigned(h))))');
});
