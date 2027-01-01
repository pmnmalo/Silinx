// VHDL to Verilog: an integer that may be negative beside one that never is (#12233). Verilog reads an expression as unsigned when one of its
// operands is, and extends the signed ones with zeros: i / 3 - (a + j), (i mod 7) + abs c, i + c in more bits than both. Each form's text, its
// values against numbers worked out here, for the VHDL, for its Verilog in the simulator and in Yosys; every pair of two operands of 4 bits; a chip of the user's own (a part package),
// whose VHDL a circuit in Verilog takes translated; a random sweep of + - * / mod rem abs and the comparisons. No message in any.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rng } from './compiled-diff.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';
import { checkPart } from '../core/part-check.js';
import { partProblem } from '../core/part-package.js';
import { logicCore } from '../core/part-logic.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

// the inputs: bits, signed, their range
const IN = { i: [4, 0, 0, 15], m: [2, 0, 0, 3], j: [4, 1, -8, 7], h: [2, 1, -2, 1], o: [6, 1, -32, 31], k: [32, 1, -300, 300], a: [4, 0, 0, 15], c: [4, 1, -8, 7] };
const vhdl = (type, x) => `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;
entity t is
  port (i : in integer range 0 to 15; m : in integer range 0 to 3; j : in integer range -8 to 7; h : in integer range -2 to 1; o : in integer range -32 to 31;
    k : in integer; a : in unsigned(3 downto 0); c : in signed(3 downto 0); y : out ${type});
end t;
architecture r of t is
begin
  y <= ${x};
end r;\n`;
const BIT = 'std_logic', WIDE = 'integer range -2048 to 2047', width = t => (t === BIT ? 1 : t === WIDE ? 12 : 6);
const bitsOf = (x, w) => BigInt.asUintN(w, BigInt(x)).toString(2).padStart(w, '0');
const verilogOf = text => { const r = translateSource(text, { path: 't.vhd', to: 'verilog' }); assert.deepEqual(r.errors, []); return r.text; };
function simulated(path, text, top, names, inputs) {
  const lib = compile([{ path, text }]), d = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...d.diags].map(m => m.message), [], text);
  const sim = new Simulator(d, {}), port = new Map(d.top.ports.map(p => [p.name.toLowerCase(), p.sig]));
  const got = inputs.map((v, t) => {
    for (const [n, x] of Object.entries(v)) sim.force(port.get(n), V.fromInt(BigInt(x), IN[n]?.[0] ?? 1, !!IN[n]?.[1]));
    sim.run((t + 1) * 1000);
    return names.map(n => V.toBin(port.get(n).val));
  });
  assert.deepEqual(sim.log.map(l => l.text), [], text);
  return got;
}

const quo = (a, b) => Math.trunc(a / b);
// [the output's type, its VHDL, its Verilog, its value]
const CASES = [
  ['integer range -32 to 31', 'i / 3 - (to_integer(a) + j)', "$signed(i / 3) - ($signed({1'b0, a}) + j)", v => quo(v.i, 3) - (v.a + v.j)],
  [WIDE, '(i mod 7) + abs to_integer(c)', "$signed(i % 7) + (c < 0 ? -c : c)", v => v.i % 7 + Math.abs(v.c)],
  [WIDE, 'i + to_integer(c)', "$signed({1'b0, i}) + c", v => v.i + v.c],
  ['integer range -32 to 31', 'i + j when m > 1 else i', null, v => (v.m > 1 ? v.i + v.j : v.i)],
  [WIDE, '-j when i > 3 else m', null, v => (v.i > 3 ? -v.j : v.m)],
  [WIDE, 'o / to_integer(c)', null, v => (v.c ? quo(v.o, v.c) : null)],   // (-32 / -1: 32, a bit more than o has)
  [WIDE, '(i - j) * (abs j + m)', null, v => (v.i - v.j) * (Math.abs(v.j) + v.m)],
  [WIDE, '(i + j) mod 5', null, v => mod(v.i + v.j, 5)],
  [WIDE, '(i + j) rem 5', null, v => (v.i + v.j) % 5],
  [BIT, "'1' when h = m else '0'", "h == $signed({1'b0, m}) ? 1'b1 : 1'b0", v => +(v.h === v.m)],   // (-1 and 3 are both 11)
  [BIT, "'1' when i + j < k else '0'", null, v => +(v.i + v.j < v.k)],
  [BIT, "'1' when c /= i else '0'", null, v => +(v.c !== v.i)],
];
function mod(a, b) { const q = a % b; return q !== 0 && (q < 0) !== (b < 0) ? q + b : q; }
const r0 = rng(12233), among = (r, [lo, hi]) => lo + Math.floor(r() * (hi - lo + 1));
const inputsOf = (r, n) => Array.from({ length: n }, () => Object.fromEntries(Object.entries(IN).map(([x, [, , lo, hi]]) => [x, r() < 0.3 ? (r() < 0.5 ? lo : hi) : among(r, [lo, hi])])));

test('#12233 the text: what may be negative beside what never is, both signed where they are extended', () => {
  for (const [type, x, text] of CASES) if (text) assert.equal(/\n {4}assign y = (.*);/.exec(verilogOf(vhdl(type, x)))[1], text, x);
});

test('#12233 the values: the VHDL\'s and its Verilog\'s, in the simulator and in Yosys', async () => {
  const mods = [], evals = [], wants = [];
  CASES.forEach(([type, x, , f], n) => {
    const w = width(type), all = inputsOf(r0, 400).filter(v => f(v) !== null), want = all.map(v => bitsOf(f(v), w)), v = verilogOf(vhdl(type, x));
    const low = got => got.map(([b]) => b.slice(-w));
    assert.deepEqual(low(simulated('t.vhd', vhdl(type, x), 't', ['y'], all)), want, `${x}: the VHDL`);
    assert.deepEqual(low(simulated('t.v', v, 't', ['y'], all)), want, `${x}: the Verilog`);
    mods.push(v.replace(/\bmodule t\b/, `module t${n}`));
    all.slice(0, 20).forEach((e, i) => { evals.push(`eval ${Object.entries(e).map(([p, q]) => `-set ${p} ${IN[p][0]}'b${bitsOf(q, IN[p][0])}`).join(' ')} -show y t${n}`); wants.push([x, want[i]]); });
  });
  let log = '';
  await yosysNode(['-p', `read_verilog t.v; proc; ${evals.join('; ')}`], { 't.v': mods.join('\n') }, l => { log += `${l}\n`; });
  const got = [...log.matchAll(/Eval result: \\y = (?:\d+'([01]+)|(\d+))/g)].map(m => m[1] ?? m[2]);
  assert.deepEqual(got.map((b, i) => [wants[i][0], b.padStart(wants[i][1].length, '0')]), wants);
});

test('#12233 a chip of the user\'s own, a module of VHDL: the core that a circuit in Verilog takes gives what the VHDL does', () => {
  const source = `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n\nentity neg is\n  port (a, b : in std_logic; q0, q1 : out std_logic);\nend entity neg;\n
architecture rtl of neg is\n  signal i : integer range 0 to 3;\n  signal j : integer range -2 to 1;\n  signal v : signed(4 downto 0);\nbegin\n  i <= to_integer(unsigned'(b & a));\n  j <= to_integer(signed'(b & a));
  v <= to_signed(i / 2 - (i + j), 5);\n  q0 <= v(2);\n  q1 <= v(4);\nend architecture rtl;\n`;
  const part = checkPart({ ...JSON.parse(fs.readFileSync(new URL('./fixtures/parts/toggle.silinx-part.json', import.meta.url), 'utf8')), id: 'neg', name: 'Neg', number: 'NEG', description: 'A sum',
    pins: [{ n: 1, name: 'A', dir: 'in' }, { n: 2, name: 'B', dir: 'in' }, { n: 4, name: 'GND', dir: 'gnd' }, { n: 5, name: 'Q0', dir: 'out' }, { n: 6, name: 'Q1', dir: 'out' }, { n: 8, name: 'VCC', dir: 'vcc' }],
    behaviour: { kind: 'hdl', delay: 12, language: 'vhdl', module: 'neg', source } });
  assert.equal(partProblem(part), null);
  const core = logicCore(part), inputs = [0, 1, 2, 3].map(n => ({ a: n & 1, b: n >> 1 }));
  // 0 - 0, 0 - 2, 1 - 0, 1 - 2: bits 4 and 2
  const want = [0, -2, 1, -1].map(x => bitsOf(x, 5)).map(b => b[0] + b[2]);
  const one = (path, text) => {
    const d = elaborate(compile([{ path, text }]), 'neg'), sim = new Simulator(d, {}), port = new Map(d.top.ports.map(p => [p.name.toLowerCase(), p.sig]));
    assert.deepEqual(d.diags.map(m => m.message), []);
    return inputs.map((v, t) => { for (const [n, x] of Object.entries(v)) sim.force(port.get(n), V.fromInt(BigInt(x), 1, false)); sim.run((t + 1) * 1000); return V.toBin(port.get('q1').val) + V.toBin(port.get('q0').val); });
  };
  assert.deepEqual([one('neg.vhd', core.vhdl), one('neg.v', core.verilog)], [want, want]);
  const lib = compile([{ path: 'neg.v', text: core.verilog }]);
  assert.deepEqual([...lib.errors, ...designChecks(lib, elaborate(lib, 'neg'))].filter(m => m.severity !== 'info').map(m => m.message), []);
});

// ------------------------------------------------------------------ i, of 0 to 15, and j, of -8 to 7: every pair
const pairs = [['i', 'j'], ['j', 'i'], ['to_integer(a)', 'to_integer(c)'], ['to_integer(c)', 'to_integer(a)']];
const OPS = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': quo, mod, rem: (a, b) => a % b };
const CMP = { '=': (a, b) => a === b, '/=': (a, b) => a !== b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b };
const value = (v, x) => v[x.replace(/to_integer\((.)\)/, '$1')];
const FORMS = pairs.flatMap(([x, y]) => [
  ...Object.entries(OPS).map(([o, f]) => [WIDE, `${x} ${o} ${y}`, v => f(value(v, x), value(v, y)), /^[/mr]/.test(o) ? y : null]),
  ...Object.entries(CMP).map(([o, f]) => [BIT, `'1' when ${x} ${o} ${y} else '0'`, v => +f(value(v, x), value(v, y))]),
  [WIDE, `abs ${x} + ${y}`, v => Math.abs(value(v, x)) + value(v, y)], [WIDE, `${x} - abs ${y}`, v => value(v, x) - Math.abs(value(v, y))],
  [WIDE, `${x} when m > 1 else ${y}`, v => (v.m > 1 ? value(v, x) : value(v, y))], [WIDE, `${x} when ${x} < ${y} else -${y}`, v => (value(v, x) < value(v, y) ? value(v, x) : -value(v, y))],
]);
test('#12233 every pair of a number of 0 to 15 and one of -8 to 7: + - * / mod rem, abs, a choice and the six comparisons', async () => {
  // (a division by 0 is an error of the VHDL's simulation: each divisor has a design of its own, its 0 left out)
  for (const zero of [null, 'i', 'j', 'to_integer(a)', 'to_integer(c)']) {
    const forms = FORMS.filter(f => (f[3] ?? null) === zero), names = forms.map((_, n) => `y${n}`);
    const text = vhdl(BIT, "'0'").replace('y : out std_logic', forms.map(([t], n) => `y${n} : out ${t}`).join('; ')).replace("  y <= '0';", forms.map(([, x], n) => `  y${n} <= ${x};`).join('\n'));
    const inputs = [];
    for (let i = 0; i < 16; i++) for (let j = -8; j < 8; j++) { const v = { i, j, a: i, c: j, m: i + j & 3, h: 0, o: 0, k: 0 }; if (!zero || value(v, zero)) inputs.push(v); }
    const want = inputs.map(v => forms.map(([t, , f]) => bitsOf(f(v), width(t)))), cut = got => got.map(l => l.map((b, n) => b.slice(-width(forms[n][0]))));
    const v = verilogOf(text);
    assert.deepEqual(cut(simulated('t.vhd', text, 't', names, inputs)), want, text);
    assert.deepEqual(cut(simulated('t.v', v, 't', names, inputs)), want, v);
    let log = '';
    const evals = inputs.map(e => `eval ${Object.entries(e).map(([p, q]) => `-set ${p} ${IN[p][0]}'b${bitsOf(q, IN[p][0])}`).join(' ')} ${names.map(n => `-show ${n}`).join(' ')}`);
    await yosysNode(['-s', 'run.ys'], { 't.v': v, 'run.ys': `read_verilog t.v\nproc\n${evals.join('\n')}\n` }, l => { log += `${l}\n`; });
    const got = [...log.matchAll(/Eval result: \\y\d+ = (?:\d+'([01]+)|(\d+))/g)].map(m => m[1] ?? m[2]);
    assert.deepEqual(got.map((b, n) => b.padStart(width(forms[n % forms.length][0]), '0')), want.flat(), v);
  }
});

test('#12233 what is right as it is keeps its text: both never negative, both signed, a target no longer than they are', () => {
  for (const [type, x, text] of [
    [WIDE, 'i + m', 'i + m'], [WIDE, 'i - m', 'i - m'], [WIDE, 'i * m', 'i * m'], [WIDE, 'i / m', 'i / m'], [BIT, "'1' when i > m else '0'", "i > m ? 1'b1 : 1'b0"], [BIT, "'1' when i = m else '0'", "i == m ? 1'b1 : 1'b0"],
    [WIDE, 'j + o', 'j + o'], [WIDE, 'j - o', 'j - o'], [WIDE, 'j * o', 'j * o'], [WIDE, 'j rem o', 'j % o'], [WIDE, 'abs j', 'j < 0 ? -j : j'], [BIT, "'1' when j < o else '0'", "j < o ? 1'b1 : 1'b0"], [BIT, "'1' when j = 3 else '0'", "j == 3 ? 1'b1 : 1'b0"],
    ['integer range -8 to 7', 'i + j', 'i + j'], ['integer range -8 to 7', 'j - i', 'j - i'], ['integer range -8 to 7', 'i when m > 1 else j', 'm > 1 ? i : j'],
  ]) assert.equal(/\n {4}assign y = (.*);/.exec(verilogOf(vhdl(type, x)))[1], text, x);
});

// a module with a signal y of more bits than i + j, and what else it has: its generics, its declarations, its statements, another source
const KID = (generic, p) => ({ path: 'kid.vhd', text: `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\nentity kid is\n  ${generic}port (p : in signed(${p} downto 0); q : out std_logic);\nend kid;\narchitecture r of kid is\nbegin\n  q <= p(0);\nend r;\n` });
const PACK = { path: 'p.vhd', text: `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\npackage p is\n  constant K : integer := 8;\nend package;\n` };
const PACK4 = { path: 'p.vhd', text: PACK.text.replace('  constant K : integer := 8;', '  function low(v : signed(3 downto 0)) return std_logic;').replace(/$/, 'package body p is\n  function low(v : signed(3 downto 0)) return std_logic is\n  begin\n    return v(0);\n  end function;\nend package body;\n') };
function sumOf({ generic = '', decl = '', also = '', use = '', port = '3', other = [] }) {
  const text = `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n${use}entity t is\n  ${generic}port (i : in integer range 0 to 15; j : in integer range -8 to 7; c : in signed(${port} downto 0); y : out ${WIDE}; b : out std_logic);\nend t;
architecture r of t is\n${decl}begin\n  y <= i + j;\n  ${also || 'b <= c(0);'}\nend r;\n`;
  const r = translateSource(text, { path: 't.vhd', to: 'verilog', sources: [{ path: 't.vhd', text }, ...other] });
  assert.deepEqual(r.errors, [], text);
  return /\n {4}assign y = (.*);/.exec(r.text)[1];
}
test('#12233 a module with a width that is not a plain number keeps its text of before, whole; one whose every width is a number is corrected', () => {
  const G = 'generic (N : positive := 4);\n  ', fn = range => `  function low(v : signed${range}) return std_logic is\n  begin\n    return v(0);\n  end function;\n`, call = 'b <= low(c);', kid = 'u : entity work.kid port map (p => c, q => b);', use = 'use work.p.all;\n';
  for (const [what, m] of Object.entries({
    'a generic, in a port': { generic: G, port: 'N - 1' },
    'a generic, in a signal that nothing reads': { generic: G, decl: '  signal s : unsigned(N - 1 downto 0);\n' },
    'a constant made from a generic': { generic: G, decl: '  constant K : integer := N * 2;\n  signal s : unsigned(K - 1 downto 0);\n' },
    'a constant': { decl: '  constant K : integer := 8;\n  signal s : unsigned(K - 1 downto 0);\n' },
    'an integer whose range has a generic': { generic: G, decl: '  signal s : integer range 0 to N;\n' },
    'a function\'s parameter with no range': { decl: fn(''), also: call },
    'a function\'s parameter of a generic\'s width': { generic: G, decl: fn('(N - 1 downto 0)'), also: call },
    'a package\'s constant': { use, decl: '  signal s : unsigned(K - 1 downto 0);\n', other: [PACK] },
    'an instance whose port has a generic\'s width': { also: kid, other: [KID('generic (M : integer := 4);\n  ', 'M - 1')] },
    'an instance of an entity that is not there': { decl: '  component kid is\n    port (p : in signed(3 downto 0); q : out std_logic);\n  end component;\n', also: 'u : kid port map (p => c, q => b);' },
  })) assert.equal(sumOf(m), 'i + j', what);
  for (const [what, m] of Object.entries({
    'numbers only': {},
    'a generic that is no width': { generic: G },
    'a function of numbers': { decl: fn('(3 downto 0)'), also: call },
    'a package\'s function of numbers': { use, also: call, other: [PACK4] },
    'an instance whose ports are numbers': { also: kid, other: [KID('', '3')] },
  })) assert.equal(sumOf(m), "$signed({1'b0, i}) + j", what);
});

// ------------------------------------------------------------------ random expressions of integers, worked out here
const OUT = Symbol('no value');
const fits = x => { if (Math.abs(x) > 2147483647) throw OUT; return x; };
function random(r, d) {
  const pick = l => l[Math.floor(r() * l.length)];
  if (!d || r() < 0.15) {
    const n = pick([...Object.keys(IN), 'lit', 'neg']), k = among(r, [1, 9]);
    return n === 'lit' ? { t: `${k}`, f: () => k } : n === 'neg' ? { t: `(-${k})`, f: () => -k } : { t: /[ac]/.test(n) ? `to_integer(${n})` : n, f: v => v[n] };
  }
  const x = random(r, d - 1), o = pick([...Object.keys(OPS), 'abs', 'neg']);
  if (o === 'abs') return { t: `(abs ${x.t})`, f: v => Math.abs(x.f(v)) };
  if (o === 'neg') return { t: `(-${x.t})`, f: v => -x.f(v) };
  const y = random(r, d - 1);
  return { t: `(${x.t} ${o} ${y.t})`, f: v => { const q = y.f(v); if (!q && /[/dm]/.test(o) && o !== '-') throw OUT; return fits(OPS[o](x.f(v), q)) + 0; } };
}
test('#12233 300 random expressions of + - * / mod rem abs and the comparisons: the VHDL and its Verilog give their values', () => {
  const r = rng(300);
  let values = 0;
  for (let n = 0; n < 300; n++) {
    const d = 1 + n % 3, x = random(r, d), y = random(r, d), o = Object.keys(CMP)[n % 6], cmp = n % 3 === 0;
    const text = vhdl(cmp ? BIT : WIDE, cmp ? `'1' when ${x.t} ${o} ${y.t} else '0'` : x.t), w = cmp ? 1 : 12;
    const inputs = [], want = [];
    for (const v of inputsOf(r, 30)) {
      try { const z = cmp ? +CMP[o](x.f(v), y.f(v)) : x.f(v); if (cmp || Math.abs(z) < 2048) { inputs.push(v); want.push(bitsOf(z, w)); } } catch (e) { if (e !== OUT) throw e; }
    }
    values += want.length;
    const v = verilogOf(text), low = got => got.map(([b]) => b.slice(-w));
    assert.deepEqual(low(simulated('t.vhd', text, 't', ['y'], inputs)), want, text);
    assert.deepEqual(low(simulated('t.v', v, 't', ['y'], inputs)), want, `${text}\n${v}`);
  }
  assert.ok(values > 5000, `${values} values`);
});
