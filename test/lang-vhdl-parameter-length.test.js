// A function or procedure given a slice whose length is known at run time only (#10694, packages/silinx-hdl/src/elab-length.js):
// its parameter has the slice's length and bounds, 'length, 'range, its indexes and what is made of it; on the event simulator
// and on the netlist, each value against the one worked out here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { compiledOf, designOf } from './compiled-diff.js';

const ones = (n) => (n > 0 ? 2 ** n - 1 : 0), signed = (x, n) => (x >> (n - 1) & 1 ? x - 2 ** n : x);
const pop = (x) => x.toString(2).replaceAll('0', '').length;
const turned = (x, n) => Array.from({ length: n }, (_, i) => (x >> i & 1) << (n - 1 - i)).reduce((a, b) => a | b, 0);
const low = (c, k) => c & ones(k + 1);   // c(k downto 0)

// the functions F(v), of what they return, and the value of each: of the slice's bits x, its length n, its bounds l and r
const OF_SLICE = [
  ['integer', "return v'length;", (x, n) => n],
  ['integer', "return v'left * 8 + v'right;", (x, n, l, r) => l * 8 + r],
  ['integer', "return v'high * 8 + v'low;", (x, n, l, r) => l * 8 + r],
  ['integer', 'if v = "011" then return 1; end if; return 0;', (x, n) => Number(n === 3 && x === 3)],
  ['integer', "for i in v'range loop if v(i) = '1' then r := r + i; end if; end loop; return r;", (x, n, l, r) => Array.from({ length: n }, (_, i) => (x >> i & 1) * (i + r)).reduce((a, b) => a + b, 0)],
  ['integer', "for i in v'reverse_range loop r := r * 2; if v(i) = '1' then r := r + 1; end if; end loop; return r;", (x, n) => turned(x, n)],
  ['integer', "if v(v'left) = '1' then return 1; end if; return 0;", (x, n) => x >> (n - 1) & 1],
  ['integer', 'return to_integer(signed(v)) + 16;', (x, n) => signed(x, n) + 16],
  ['integer', "case v'length is when 1 => return 7; when 3 => return 9; when others => return 0; end case;", (x, n) => ({ 1: 7, 3: 9 })[n] ?? 0],
  ['integer', 'return h(v);', (x, n) => n * 2],
  ['integer', "return h(v(v'left downto v'right));", (x, n) => n * 2],
  ['std_logic_vector', 'return v;', (x) => x],
  ['std_logic_vector', "return '1' & v;", (x, n) => x | 1 << n],
  ['std_logic_vector', 'return not v;', (x, n) => ~x & ones(n)],
  ['std_logic_vector', 'return std_logic_vector(unsigned(v) + 1);', (x, n) => (x + 1) & ones(n)],
  // (the length needed as a constant: bound for each)
  ['std_logic_vector', "return turn(v);", (x, n) => turned(x, n)],
  ['integer', "return first(v);", (x, n) => (x >> (n - 1) & 1 ? n : 0)],
];
const SLICES = [['c(k downto 0)', (k) => [k, 0]], ['c(k + 1 downto 1)', (k) => [k + 1, 1]], ['c(4 downto k)', (k) => [4, k]]];
const HELPERS = `function h(v : std_logic_vector) return integer is begin return v'length * 2; end h;
function turn(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range);
begin for i in v'range loop r(v'left + v'right - i) := v(i); end loop; return r; end turn;
function first(v : std_logic_vector) return integer is alias a : std_logic_vector(1 to v'length) is v;
begin if a(1) = '1' then return v'length; end if; return 0; end first;
`;

// each case { decl, expr (an integer or a std_logic_vector), want(c, k), from: the least k }, as an output of 6 bits
async function check(cases) {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (c : in std_logic_vector(4 downto 0); k : in integer range 0 to 3${cases.map((_, i) => `; y${i} : out std_logic_vector(5 downto 0)`).join('')}); end t;
architecture a of t is
${HELPERS}${cases.map((x) => x.decl).join('\n')}
signal d : std_logic_vector(0 to 4); signal s : signed(4 downto 0);
begin d <= c; s <= signed(c);
${cases.map((x, i) => x.stmt?.(`y${i}`) ?? `y${i} <= ${x.vector ? `std_logic_vector(resize(unsigned(${x.expr}), 6))` : `std_logic_vector(to_unsigned(${x.expr}, 6))`};`).join('\n')}
end a;
`;
  const files = [{ path: 't.vhd', lang: 'vhdl', text }], d = designOf(files, 't'), wrong = [];
  assert.deepEqual(d.diags.map((x) => x.message), []);
  const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((p) => [p.name, p.sig])), e = await compiledOf(files, 't');
  for (let k = 0; k < 4; k++) for (let c = 0; c < 32; c++) {
    sim.force(ports.get('c'), V.fromInt(BigInt(c), 5, false));
    sim.force(ports.get('k'), V.fromInt(BigInt(k), ports.get('k').t.w, !!ports.get('k').t.s));
    sim.run((k * 32 + c + 1) * 1000);
    e.set('c', c);
    e.set('k', k);
    e.cycle(1);
    cases.forEach((x, i) => {
      if (k < (x.from ?? 0)) return;
      const want = (x.want(c, k) & 63).toString(2).padStart(6, '0');
      const got = { simulator: V.toBin(ports.get(`y${i}`).val), netlist: Number(e.get(`y${i}`)).toString(2).padStart(6, '0') };
      for (const on in got) if (got[on] !== want) wrong.push(`${x.expr ?? x.decl} on the ${on}: ${got[on]}, not ${want}, for c = ${c}, k = ${k}`);
    });
  }
  assert.deepEqual(wrong.slice(0, 5), []);
}

for (const [slice, bounds] of SLICES) {
  test(`#10694 a function given ${slice}: its parameter has its length and bounds`, () => check(OF_SLICE.map(([of, body, want], i) => ({
    decl: `function f${i}(v : std_logic_vector) return ${of} is variable r : integer := 0; begin ${body} end f${i};`,
    expr: `f${i}(${slice})`, vector: of !== 'integer',
    want: (c, k) => { const [l, r] = bounds(k), n = l - r + 1; return want(c >> r & ones(n), n, l, r); },
  }))));
}

test('#10694 two slices, an ascending one, a signed one, a value made of one, a function in the function, a procedure', () => check([
  { decl: "function f0(a, b : std_logic_vector) return integer is begin return a'length * 8 + b'length; end f0;", expr: 'f0(c(k downto 0), c(4 downto k))', want: (c, k) => (k + 1) * 8 + 5 - k },
  { decl: `function f1(a, b : std_logic_vector) return integer is variable r : std_logic_vector(a'length + b'length - 1 downto 0) := (others => '1'); variable n : integer := 0;
begin for i in r'range loop if r(i) = '1' then n := n + 1; end if; end loop; return n; end f1;`, expr: 'f1(c(k downto 0), c(k downto 1))', want: (c, k) => 2 * k + 1 },
  { decl: "function f2(v : std_logic_vector) return integer is begin if v'ascending and v(v'left) = '1' then return v'left * 8 + v'right; end if; return 0; end f2;", expr: 'f2(d(k to 4))', want: (c, k) => (c >> (4 - k) & 1 ? k * 8 + 4 : 0) },
  { decl: "function f3(v : signed) return integer is begin return to_integer(v) + 16 + v'length; end f3;", expr: 'f3(s(k downto 0))', want: (c, k) => signed(low(c, k), k + 1) + 17 + k },
  { decl: "function f4(v : std_logic_vector) return integer is begin return v'length * 8 + v'left; end f4;", expr: "f4(c(k downto 0) & '1')", want: (c, k) => (k + 2) * 8 },
  { decl: "function f5(v : std_logic_vector) return integer is function g(n : integer) return integer is begin return v'length + n; end g; begin return g(1); end f5;", expr: 'f5(c(k downto 0))', want: (c, k) => k + 2 },
  { decl: "function f6(v : std_logic_vector) return std_logic_vector is begin return v; end f6;", expr: "'1' & f6(c(k downto 0))", vector: true, want: (c, k) => 1 << (k + 1) | low(c, k) },
  { decl: "function f7(v : std_logic_vector) return integer is begin return h(v(v'left downto v'right + 1)); end f7;", expr: 'f7(c(k downto 0))', from: 1, want: (c, k) => 2 * k },
  { decl: `procedure p8(v : in std_logic_vector; variable r : out integer) is variable w : std_logic_vector(v'range); variable n : integer := 0;
begin w := not v; for i in w'range loop if w(i) = '1' then n := n + 1; end if; end loop; r := n * 8 + v'length; end p8;`,
  stmt: (y) => `process (c, k) variable r : integer; begin p8(c(k downto 0), r); ${y} <= std_logic_vector(to_unsigned(r, 6)); end process;`, want: (c, k) => (k + 1 - pop(low(c, k))) * 8 + k + 1 },
  { decl: "function f9(v : std_logic_vector) return integer is variable r : integer := 0; begin for i in v'range loop exit when v(i) = '1'; r := r + 1; end loop; return r; end f9;", expr: 'f9(c(k downto 0))', want: (c, k) => k + 1 - low(c, k).toString(2).replace(/^0$/, '').length },
  { decl: "function f10(v : std_logic_vector) return integer is begin for i in v'reverse_range loop if v(i) = '1' then return i; end if; end loop; return v'length; end f10;", expr: 'f10(c(4 downto k))', want: (c, k) => { for (let i = k; i < 5; i++) if (c >> i & 1) return i; return 5 - k; } },
]));

test('#10694 a function that calls itself with a part of the slice it was given', async () => {
  // (index -1: the call its last turn does not make, bound all the same)
  const text = `library ieee; use ieee.std_logic_1164.all;
entity t is port (c : in std_logic_vector(4 downto 0); k : in integer range 0 to 3; y : out std_logic); end t;
architecture a of t is
function f(v : std_logic_vector) return std_logic is
begin if v'length = 1 then return v(v'left); else return v(v'left) and f(v(v'left - 1 downto v'right)); end if; end f;
begin y <= f(c(k downto 0)); end a;
`;
  const files = [{ path: 't.vhd', lang: 'vhdl', text }], e = await compiledOf(files, 't'), d = designOf(files, 't'), sim = new Simulator(d, {});
  const [c0, k0, y0] = ['c', 'k', 'y'].map((n) => d.top.ports.find((p) => p.name === n).sig), wrong = [];
  for (let i = 0; i < 128; i++) {
    const c = i & 31, k = i >> 5, want = String(Number(low(c, k) === ones(k + 1)));
    sim.force(c0, V.fromInt(BigInt(c), 5, false));
    sim.force(k0, V.fromInt(BigInt(k), k0.t.w, !!k0.t.s));
    sim.run((i + 1) * 1000);
    e.set('c', c);
    e.set('k', k);
    e.cycle(1);
    if (V.toBin(y0.val) !== want || String(e.get('y')) !== want) wrong.push([c, k]);
  }
  assert.deepEqual(wrong, []);
});

test('#10694 an element of a null slice: the error VHDL gives, with the index and the bounds of the parameter', () => {
  const text = `library ieee; use ieee.std_logic_1164.all;
entity t is port (c : in std_logic_vector(4 downto 0); k : in integer range 0 to 3; y : out std_logic); end t;
architecture a of t is
function f(v : std_logic_vector) return std_logic is begin return v(v'left); end f;
begin y <= f(c(k downto 1)); end a;
`;
  const sim = new Simulator(designOf([{ path: 't.vhd', lang: 'vhdl', text }], 't'), {});
  sim.run(1000);
  assert.deepEqual(sim.log.map((m) => [m.kind, m.text]), [['error', 'index 0 out of range 0 downto 1 (in t/assign_5)'], ['note', 'simulation finished ($error) at 0 ns']]);
});

// (c(k + 1 downto 0), d(0 to k + 1): of 2 bits at least; a body bound for each length is bound for 1 bit and for none too, where the index is outside)
const INSIDE = `function w1(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; begin r(1) := '0'; return r; end w1;
function w2(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; begin r(1 downto 0) := "01"; return r; end w2;
function w3(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; begin for i in 0 to 1 loop r(i) := '1'; end loop; return r; end w3;
function w4(v, w : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; variable s : std_logic_vector(w'range) := w; begin r(1) := '0'; if s(0) = '1' then return r; end if; return s; end w4;
procedure p1(v : in std_logic_vector; signal o : out std_logic_vector(5 downto 0)) is variable r : std_logic_vector(v'range) := v; begin r(1) := '0'; o <= std_logic_vector(resize(unsigned(r), 6)); end p1;
`;

test("#12310 an index that the lengths a slice has do not put outside a variable of its range is taken: it is outside in some of the lengths the body is bound for", async () => {
  const s = 'c(k + 1 downto 0)', of = (c, k) => low(c, k + 1), vector = true;
  await check([
    { decl: INSIDE, expr: `w1(${s})`, vector, want: (c, k) => of(c, k) & ~2 },
    { decl: '', expr: `w2(${s})`, vector, want: (c, k) => (of(c, k) & ~3) | 1 },
    { decl: '', expr: `w3(${s})`, vector, want: (c, k) => of(c, k) | 3 },
    { decl: '', expr: 'w1(d(0 to k + 1))', vector, want: (c, k) => (c >> (3 - k)) & ~(1 << k) },
    { decl: '', expr: `w4(${s}, ${s})`, vector, want: (c, k) => (c & 1 ? of(c, k) & ~2 : of(c, k)) },
    { decl: '', stmt: (y) => `process (c, k) begin p1(${s}, ${y}); end process;`, want: (c, k) => of(c, k) & ~2 },
  ]);
});

test('#12310 an index outside the variable with every length is an error, and so is one with a length that is known', () => {
  const said = (expr) => elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (c : in std_logic_vector(4 downto 0); k : in integer range 0 to 3; y : out std_logic_vector(5 downto 0)); end t;
architecture a of t is
function w9(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; begin r(9) := '0'; return r; end w9;
function w3(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; begin r(3) := '0'; return r; end w3;
function r9(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; begin r(0) := v(9); return r; end r9;
function n1(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; begin for i in v'range loop r(i + 1) := v(i); end loop; return r; end n1;
function n2(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; begin for i in v'range loop r(i) := v(i + 1); end loop; return r; end n2;
function n3(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; begin if v'length > 0 then r(v'length) := '0'; end if; return r; end n3;
function n5(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'range) := v; begin for i in v'range loop r(i) := v(v'left + v'right - i); end loop; return r; end n5;
begin y <= ${expr}; end a;` }]), 't').diags.map((d) => `${d.severity} ${d.line}: ${d.message}`);
  const wide = (x) => `std_logic_vector(resize(unsigned(${x}), 6))`;
  assert.deepEqual(said(wide('w9(c(k downto 0))')), ["error 4: index 9 out of range for 'r'"]);
  assert.deepEqual(said(wide('r9(c(k downto 0))')), ["error 6: index 9 out of range for 'v'"]);   // (not r(0), outside with no bits alone)
  // (a null slice has none of them outside: its loop has no turn)
  assert.deepEqual(said(wide('n1(c(k downto 0))')), ["error 7: index 5 out of range for 'r'"]);
  assert.deepEqual(said(wide('n2(c(k downto 0))')), ["error 8: index 5 out of range for 'v'"]);
  assert.deepEqual(said(wide('n3(c(k downto 0))')), ["error 9: index 5 out of range for 'r'"]);
  assert.deepEqual(said(wide('n5(c(k downto 0))')), []);
  assert.deepEqual(said(wide('w3(c(k downto 0))')), []);
  assert.deepEqual(said(wide('w3(c(k downto 0)) & w3(c(1 downto 0))')), ["error 5: index 3 out of range for 'r'"]);
});
