// VHDL translated to Verilog: each expression at the width and the sign VHDL gives it (#9688). numeric_std (IEEE 1076.3):
// a sum is as long as its longest operand, an integer beside a vector takes its length, a product is as long as both
// operands; Verilog (IEEE 1364-2005 5.4, 5.5) reads an operand at its context's width and an integer at 32 bits. The text
// written, a cast only where the value would change; the values, against numbers worked out by hand; random expressions
// against a reference written here with BigInt; and the same Verilog read by Yosys. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from './compiled-diff.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const IN = { a: [8, 'unsigned'], b: [8, 'unsigned'], c: [8, 'signed'], d: [8, 'signed'], h: [3, 'unsigned'], g: [4, 'signed'] };
const ports = Object.entries(IN).map(([n, [w, t]]) => `${n} : in ${t}(${w - 1} downto 0)`).join('; ');
const vhdl = outs => `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\nentity t is\n  generic (N : integer := 8);\n  port (${ports}; p : in unsigned(N-1 downto 0); ${outs.map((o, i) => `y${i} : out ${o.type}`).join('; ')});\nend t;\n`
  + `architecture r of t is\n  signal i : integer range 0 to 7;\n  signal k : integer range -8 to 7;\nbegin\n  i <= to_integer(h);\n  k <= to_integer(g);\n${outs.map((o, i) => `  y${i} <= ${o.text};`).join('\n')}\nend r;\n`;
const bool = c => ({ type: 'std_logic', text: `'1' when ${c} else '0'` });
const verilogOf = outs => {
  const r = translateSource(vhdl(outs), { path: 't.vhd', to: 'verilog' });
  assert.deepEqual(r.errors, []);
  return r.text;
};
// the outputs' values (binary) for each set of inputs; every message of its compilation and its lint
function valuesOf(path, text, inputs, n) {
  const lib = compile([{ path, text }]), design = elaborate(lib, 't');
  const messages = [...lib.errors, ...design.diags, ...designChecks(lib, elaborate(lib, 't'))].filter(m => m.severity !== 'info').map(m => m.message);
  const sim = new Simulator(design, {}), port = new Map(design.top.ports.map(p => [p.name.toLowerCase(), p.sig]));
  return { messages, values: inputs.map((v, t) => {
    for (const [name, x] of Object.entries({ ...v, p: v.a })) sim.force(port.get(name), V.fromInt(BigInt(x), port.get(name).val.w, IN[name]?.[1] === 'signed'));
    sim.run((t + 1) * 1000);
    return Array.from({ length: n }, (_, i) => V.toBin(port.get(`y${i}`).val));
  }) };
}

// [the VHDL's output, its Verilog, its inputs, its value]
const u = w => `unsigned(${w - 1} downto 0)`, s = w => `signed(${w - 1} downto 0)`;
const CASES = [
  // a sum compared: its carry is not VHDL's
  [bool('a + b > 100'), "low_8(a + b) > 100 ? 1'b1 : 1'b0", { a: 200, b: 100 }, 0],
  [bool('a + 1 = 0'), "low_8(a + 1) == 0 ? 1'b1 : 1'b0", { a: 255 }, 1],
  [bool('not a = 0'), "low_8(~a) == 0 ? 1'b1 : 1'b0", { a: 255 }, 1],
  [bool('p + 1 = 0'), "(p + 1 & {N{1'b1}}) == 0 ? 1'b1 : 1'b0", { a: 255 }, 1],
  // divided, converted, resized
  [{ type: u(8), text: '(a + b) / 2' }, 'low_8(a + b) / 2', { a: 200, b: 100 }, 22],
  [{ type: s(16), text: 'signed(a * b)' }, '$signed(low_16(a) * b)', { a: 200, b: 100 }, 20000],
  [{ type: s(9), text: 'resize(c + d, 9)' }, 'low_9_signed($signed(c + d))', { c: -5, d: -6 }, -11],
  // (its carry lost at its own 8 bits, before the resize: #11197)
  [{ type: s(9), text: 'resize(c + c, 9)' }, 'low_9_signed($signed(c + c))', { c: -92 }, 72],
  [{ type: s(13), text: 'resize(shift_left(g, to_integer(h)), 13)' }, 'low_13_signed($signed(g << h))', { g: -1, h: 4 }, 0],
  [{ type: s(16), text: 'resize(c, 16) + 1' }, "{{8{c[7]}}, c} + 1", { c: -3 }, -2],
  // (a unary operator's operand is a primary: #11198)
  [{ type: u(8), text: 'not (not a)' }, '~(~a)', { a: 5 }, 5],
  [{ type: s(8), text: '-(not c)' }, '-(~c)', { c: 5 }, 6],
  [{ type: s(8), text: '-(-c)' }, '-(-c)', { c: 5 }, 5],
  [{ type: s(4), text: 'resize(c, 4)' }, '{c[7], c[2:0]}', { c: -121 }, -1],
  // signs: a vector read as unsigned, a literal beside a signed one, mod (of the divisor's sign)
  [bool('unsigned(c) > 5'), "$unsigned(c) > 5 ? 1'b1 : 1'b0", { c: -1 }, 1],
  [bool('c > "00000101"'), "c > $signed(8'h05) ? 1'b1 : 1'b0", { c: -1 }, 0],
  [{ type: s(8), text: 'c mod 3' }, '(c % 3 + 3) % 3', { c: -1 }, 2],
  // integers, of the few bits of their range
  [bool('i - 1 < 0'), "$signed(i - 1) < 0 ? 1'b1 : 1'b0", { h: 0 }, 1],
  [bool('k < i'), "k < $signed({1'b0, i}) ? 1'b1 : 1'b0", { h: 1, g: -1 }, 1],
  [bool('i * i > i + i'), "low_32(i) * i > low_32(i) + i ? 1'b1 : 1'b0", { h: 4 }, 1],
  // nothing to change: no cast
  [{ type: u(8), text: 'a + b + 1' }, 'a + b + 1', { a: 200, b: 100 }, 45],
  [{ type: u(16), text: 'a * b' }, 'a * b', { a: 200, b: 100 }, 20000],
  [{ type: u(8), text: 'shift_right(a + b, 1)' }, 'a + b >> 1', { a: 200, b: 100 }, 22],
  [bool('a + b < a'), "a + b < a ? 1'b1 : 1'b0", { a: 200, b: 100 }, 1],
  [bool('c < -5'), "c < -5 ? 1'b1 : 1'b0", { c: -6 }, 1],
  [bool('p > N - 1'), "p > N - 1 ? 1'b1 : 1'b0", { a: 8 }, 1],
];
const outsOf = () => CASES.map(([o]) => o);
const inputOf = v => ({ a: 0, b: 0, c: 0, d: 0, h: 0, g: 0, ...v });
const wanted = (i, bits) => { const [o, , , want] = CASES[i]; return bits.length === 1 ? Number(bits) === want : (o.type.startsWith('signed') ? BigInt.asIntN(bits.length, BigInt(`0b${bits}`)) : BigInt(`0b${bits}`)) === BigInt(want); };

test('#9688 the Verilog written: a cast where the value would change, none elsewhere', () => {
  const lines = verilogOf(outsOf()).split('\n').filter(l => /assign y\d+ =/.test(l)).map(l => l.trim().replace(/^assign y\d+ = |;$/g, ''));
  assert.deepEqual(lines, CASES.map(c => c[1]));
});

test('#9688 its values are the VHDL\'s, and the numbers worked out by hand; no warning', () => {
  const inputs = CASES.map(c => inputOf(c[2]));
  const from = valuesOf('t.vhd', vhdl(outsOf()), inputs, CASES.length), to = valuesOf('t.v', verilogOf(outsOf()), inputs, CASES.length);
  assert.deepEqual([from.messages, to.messages], [[], []]);
  CASES.forEach(([o], i) => {
    assert.ok(wanted(i, from.values[i][i]), `VHDL: ${o.text}: ${from.values[i][i]}`);
    assert.ok(wanted(i, to.values[i][i]), `Verilog: ${o.text}: ${to.values[i][i]}`);
  });
  assert.deepEqual(to.values, from.values);
});

test('#9688 Yosys reads the same values in that Verilog', async () => {
  const script = ['read_verilog -sv t.v', 'prep -top t', ...CASES.map(([, , v], i) => {
    const x = inputOf(v);
    return `eval ${Object.entries({ ...x, p: x.a }).map(([n, q]) => { const w = IN[n]?.[0] ?? 8; return `-set ${n} ${w}'b${BigInt.asUintN(w, BigInt(q)).toString(2).padStart(w, '0')}`; }).join(' ')} -show y${i}`;
  })];
  let log = '';
  await yosysNode(['-p', script.join('; ')], { 't.v': verilogOf(outsOf()) }, l => { log += `${l}\n`; });
  const got = [...log.matchAll(/Eval result: \\y(\d+) = (?:\d+'([01]+)|(\d+))/g)].map(m => [Number(m[1]), m[2] ?? m[3]]);
  assert.deepEqual(got.map(g => g[0]), CASES.map((_, i) => i));
  for (const [i, bits] of got) assert.ok(wanted(i, bits), `${CASES[i][0].text}: ${bits}`);
});

// ------------------------------------------------------------------ random expressions, and numeric_std's rules in BigInt
const cut = (k, w, v) => (k === 's' ? BigInt.asIntN(w, v) : BigInt.asUintN(w, v));
const kind = k => (k === 's' ? 'signed' : 'unsigned');
// an expression of the kind k ('u', 's'), d operators deep: { t: its text, k, w: its width, f: its value }
function expression(r, k, d) {
  const pick = l => l[Math.floor(r() * l.length)];
  if (d === 0) { const n = pick(k === 's' ? ['c', 'd', 'g'] : ['a', 'b', 'h']); return { t: n, k, w: IN[n][0], f: e => BigInt(e[n]) }; }
  const x = expression(r, k, d - 1), y = expression(r, k, Math.floor(r() * d)), w = Math.max(x.w, y.w), n = 1 + Math.floor(r() * 9);
  const of = (t, z, g) => ({ t, k, w: z, f: e => cut(k, z, g(e)) });
  const resized = (z, to) => ({ t: `resize(${z.t}, ${to})`, k, w: to, f: e => { const v = z.f(e); return k === 's' && to < z.w ? BigInt.asUintN(to - 1, v) - (v < 0n ? 1n << BigInt(to - 1) : 0n) : cut(k, to, v); } });
  switch (pick(['+', '-', '+n', '*', '/', 'mod', 'not', 'xor', 'shr', 'shl', 'resize', 'as', ...(k === 's' ? ['neg', 'abs'] : [])])) {
    case '+': return of(`(${x.t} + ${y.t})`, w, e => x.f(e) + y.f(e));
    case '-': return of(`(${x.t} - ${y.t})`, w, e => x.f(e) - y.f(e));
    case '+n': return of(`(${x.t} + ${x.w > 4 ? n : 1})`, x.w, e => x.f(e) + BigInt(x.w > 4 ? n : 1));
    case '*': return x.w + y.w > 40 ? x : of(`(${x.t} * ${y.t})`, x.w + y.w, e => x.f(e) * y.f(e));
    case '/': return x.w < 6 ? x : of(`(${x.t} / ${n})`, x.w, e => x.f(e) / BigInt(n));
    case 'mod': return x.w < 6 ? x : of(`(${x.t} mod ${n})`, x.w, e => { const q = x.f(e) % BigInt(n); return q < 0n ? q + BigInt(n) : q; });
    case 'not': return of(`(not ${x.t})`, x.w, e => ~x.f(e));
    case 'xor': { const [p, q] = [resized(x, w), resized(y, w)]; return of(`(${p.t} xor ${q.t})`, w, e => p.f(e) ^ q.f(e)); }
    case 'shr': return of(`shift_right(${x.t}, to_integer(h) + 1)`, x.w, e => x.f(e) >> (BigInt(e.h) + 1n));
    case 'shl': return of(`shift_left(${x.t}, to_integer(h))`, x.w, e => x.f(e) << BigInt(e.h));
    case 'resize': return resized(x, 3 + Math.floor(r() * 16));
    case 'as': { const z = expression(r, k === 's' ? 'u' : 's', d - 1); return of(`${kind(k)}(${z.t})`, z.w, z.f); }
    case 'neg': return of(`(-${x.t})`, x.w, e => -x.f(e));
    default: return of(`(abs ${x.t})`, x.w, e => (x.f(e) < 0n ? -x.f(e) : x.f(e)));
  }
}
const RELATIONS = { '<': (x, y) => x < y, '>=': (x, y) => x >= y, '=': (x, y) => x === y, '/=': (x, y) => x !== y };

test('#9688 random expressions, signed and unsigned, compared, divided, shifted, resized: numeric_std\'s values', () => {
  const r = rng(9688);
  for (let m = 0; m < 40; m++) {
    const outs = Array.from({ length: 8 }, (_, i) => {
      const k = r() < 0.5 ? 's' : 'u', x = expression(r, k, 1 + Math.floor(r() * 3));
      if (i % 2) return { type: `${kind(k)}(${x.w - 1} downto 0)`, text: x.t, want: e => BigInt.asUintN(x.w, x.f(e)).toString(2).padStart(x.w, '0') };
      const y = expression(r, k, 1), o = Object.keys(RELATIONS)[Math.floor(r() * 4)];
      return { ...bool(`${x.t} ${o} ${y.t}`), want: e => (RELATIONS[o](x.f(e), y.f(e)) ? '1' : '0') };
    });
    // (each input at random, or one of its ends)
    const inputs = Array.from({ length: 12 }, () => Object.fromEntries(Object.entries(IN).map(([n, [w, t]]) => {
      const q = r(), v = q < 0.15 ? 0 : q < 0.3 ? 2 ** w - 1 : q < 0.4 ? 2 ** (w - 1) : Math.floor(r() * 2 ** w);
      return [n, t === 'signed' ? Number(BigInt.asIntN(w, BigInt(v))) : v];
    })));
    const text = verilogOf(outs), got = valuesOf('t.v', text, inputs, outs.length);
    // (what an expression does not read is unused: no other message)
    assert.deepEqual(got.messages.filter(x => !/^(Input|Signal) <\w+> is (never used|assigned but never used)/.test(x)), []);
    inputs.forEach((e, t) => outs.forEach((o, i) => assert.equal(got.values[t][i], o.want(e), `${o.text}\n${text.split('\n').find(l => l.includes(`assign y${i} =`))}\n${JSON.stringify(e)}`)));
  }
});
