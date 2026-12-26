// VHDL: a vector of std_logic_arith, std_logic_unsigned or std_logic_signed compared with an integer that may not fit it
// (#11156, #11152), as ISE 14.7's XST builds it: the integer cut to the vector's width (one bit more beside an unsigned), and
// compared as signed with a signed or when its subtype has a negative value. For every value of a 4-bit vector: on the
// simulator, and on the synthesis Verilog through Yosys. The warnings; unknown bits; numeric_std by value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { designOf, compiledOf } from './compiled-diff.js';
import { outW } from './lang-util.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import * as V from '../core/values.js';

const OPS = { '=': (a, b) => a === b, '/=': (a, b) => a !== b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b };
const FORMS = {   // the vector's expression, whether it is signed
  'std_logic_arith unsigned': ['unsigned(v)', false], 'std_logic_arith signed': ['signed(v)', true],
  std_logic_unsigned: ['v', false], std_logic_signed: ['v', true],
};
const cut = (n, w, signed) => { const m = ((n % 2 ** w) + 2 ** w) % 2 ** w; return signed && m >= 2 ** (w - 1) ? m - 2 ** w : m; };
const taken = (n, signed, negative) => (signed ? cut(n, 4, true) : cut(n, 5, negative));
const valueOf = (v, signed) => (signed ? cut(v, 4, true) : v);
const CONSTANTS = [0, 6, 7, 8, 15, 16, 17, 20, 23, 31, 32, 33, 38, 47, 48, 63, 64, 70, 100, -1, -2, -8, -9, -16, -17, -24, -31, -32, -33];
const LEFT = [32, 38, -1, 16, 8];
const RANGES = { i: [0, 63], j: [-32, 31], k: [0, 15] };

function source(form) {
  const x = FORMS[form][0], outs = [], body = [];
  const all = (l, r) => { const y = `y${outs.length}`; outs.push(y); body.push(`  ${y} <= ${Object.keys(OPS).map(o => `is_true(${l} ${o} ${r})`).join(' & ')};`); };
  for (const n of CONSTANTS) all(x, `(${n})`);
  for (const n of LEFT) all(`(${n})`, x);
  for (const n of Object.keys(RANGES)) all(x, n);
  return { count: outs.length, text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.std_logic_arith.all;${/^std_logic_(un)?signed$/.test(form) ? ` use ieee.${form}.all;` : ''}
entity t is port (v : in std_logic_vector(3 downto 0); i : in integer range 0 to 63; j : in integer range -32 to 31; k : in integer range 0 to 15${outs.map(y => `; ${y} : out std_logic_vector(5 downto 0)`).join('')}); end t;
architecture a of t is
  function is_true(b : boolean) return std_logic is begin if b then return '1'; end if; return '0'; end;
begin
${body.join('\n')}
end a;
` };
}
// the outputs, the comparisons' six bits each
function wanted(form, v, ints) {
  const signed = FORMS[form][1], a = valueOf(v, signed), bits = (l, r) => parseInt(Object.values(OPS).map(f => +f(l, r)).join(''), 2);
  return [...CONSTANTS.map(n => bits(a, taken(n, signed, n < 0))), ...LEFT.map(n => bits(taken(n, signed, n < 0), a)),
    ...Object.entries(RANGES).map(([n, [lo]]) => bits(a, taken(ints[n], signed, lo < 0)))];
}
const INPUTS = Array.from({ length: 1024 }, (_, n) => ({ v: n & 15, i: n >> 4, j: (n >> 4) - 32, k: (n >> 4) & 15 }));

for (const form of Object.keys(FORMS)) {
  const { text, count } = source(form), sources = [{ path: 't.vhd', lang: 'vhdl', text }];
  test(`#11156 ${form}: constant integers and integers of a range, every value: the simulator`, () => {
    const d = designOf(sources, 't'), sim = new Simulator(d, {}), ports = new Map(d.top.ports.map(p => [p.name, p.sig]));
    INPUTS.forEach((x, n) => {
      for (const [name, value] of Object.entries(x)) { const { t } = ports.get(name); sim.force(ports.get(name), V.fromInt(BigInt(value), t.w, !!t.s)); }
      sim.run((n + 1) * 1000);
      assert.deepEqual(Array.from({ length: count }, (_, k) => parseInt(V.toBin(ports.get(`y${k}`).val), 2)), wanted(form, x.v, x), JSON.stringify(x));
    });
  });
  test(`#11156 ${form}: the same, the synthesis Verilog through Yosys; synthesized whole with no warning of its own`, { timeout: 300000 }, async () => {
    const e = await compiledOf(sources, 't');
    for (const x of INPUTS) {
      for (const [name, value] of Object.entries(x)) e.set(name, value);
      e.cycle(1);
      assert.deepEqual(Array.from({ length: count }, (_, k) => Number(e.get(`y${k}`))), wanted(form, x.v, x), JSON.stringify(x));
    }
    assert.deepEqual((await synthesizeOpen(designOf(sources, 't'), { family: 'spartan3e', run: yosysNode, effort: 'normal' })).warnings, []);
  });
}

test('#11156 the values read from XST\'s gates, of a 4-bit unsigned and a signed', () => {
  const which = (signed, op, n) => Array.from({ length: 16 }, (_, v) => valueOf(v, signed)).filter(a => OPS[op](a, taken(n, signed, n < 0))).sort((a, b) => a - b).join(' ');
  const all = '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15';
  const XST = [['=', -1, ''], ['=', -17, '15'], ['=', -31, '1'], ['=', -32, '0'], ['=', -33, ''], ['>', -2, all], ['>', -17, ''], ['<', -17, '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14'],
    ['<', 16, all], ['>=', 31, ''], ['<=', 32, '0'], ['>=', 32, all], ['<', 32, ''], ['<', 38, '0 1 2 3 4 5'], ['=', 47, '15'], ['<', 48, all], ['=', 64, '0'], ['<', 70, '0 1 2 3 4 5']];
  for (const [op, n, want] of XST) assert.equal(which(false, op, n), want, `u ${op} ${n}`);
  for (const [op, n, want] of [['=', 16, '0'], ['=', -9, '7'], ['=', 15, '-1'], ['<', 8, ''], ['=', -17, '-1'], ['>', -9, ''], ['=', 23, '7'], ['=', -24, '-8'], ['<', 23, '-8 -7 -6 -5 -4 -3 -2 -1 0 1 2 3 4 5 6']]) assert.equal(which(true, op, n), want, `s ${op} ${n}`);
});

const bench = (use, decls, body, more = '') => `library ieee; use ieee.std_logic_1164.all; use ieee.${use}.all; ${more}
entity tb is end;
architecture sim of tb is begin process
  ${decls}
begin
  ${body.join('\n  ')}
  wait;
end process; end;`;

test('#11156 the warning: once a line, for a constant that does not fit; none for one that fits, nor for an integer of a range', () => {
  assert.deepEqual(outW(bench('std_logic_arith', 'constant N : integer := 38; variable u : unsigned(3 downto 0) := "0110"; variable s : signed(3 downto 0) := "0111"; variable b : unsigned(0 downto 0) := "1"; variable i : integer := 40;', [
    'report boolean\'image(u < 16) & " " & boolean\'image(u < N);',
    'report boolean\'image(s = -9) & " " & boolean\'image(8 > s) & " " & boolean\'image(s = -9);',
    'report boolean\'image(u > -1) & " " & boolean\'image(b = 5);',
    'report boolean\'image(u = 15) & " " & boolean\'image(s >= -8) & " " & boolean\'image(u < i);',
  ]), [
    '6: integer 16 compared with an unsigned vector of 4 bits, which has no such value',
    '6: integer 38 compared with an unsigned vector of 4 bits: it does not fit, and is taken as 6',
    '7: integer -9 compared with a signed vector of 4 bits: it does not fit, and is taken as 7',
    '7: integer 8 compared with a signed vector of 4 bits: it does not fit, and is taken as -8',
    '8: integer -1 compared with an unsigned vector of 4 bits, which has no such value',
    '8: integer 5 compared with an unsigned vector of 1 bit: it does not fit, and is taken as 1',
  ]), ['true false', 'true false true', 'true true', 'false true true']);
});

// every turn's value counts as a constant: XST's gates for i in -1 to 16 at i = 16 are those of `u < 16`
const LOOPS = [['i', -1, 16], ['i', 14, 17], ['i', -3, -1], ['i', -40, 40], ['i', 0, 15], ['i + 1', -2, 33], ['i - 2', 0, 19], ['40 - i', 0, 70], ['2 * i', -9, 9]];
const LOOP_VALUE = { i: i => i, 'i + 1': i => i + 1, 'i - 2': i => i - 2, '40 - i': i => 40 - i, '2 * i': i => 2 * i };
test('#11156 a loop\'s index, up and down, and what is made of it and constants: a constant in each turn, whatever the loop\'s other values; no warning', () => {
  for (const [T, signed] of [['unsigned', false], ['signed', true]]) {
    for (const [x, lo, hi] of LOOPS) {
      for (const range of [`${lo} to ${hi}`, `${hi} downto ${lo}`, `${lo} to m`]) {
        const turns = Array.from({ length: hi - lo + 1 }, (_, k) => lo + k), want = [];
        if (/downto/.test(range)) turns.reverse();
        for (const v of [0, 1, 6, 15]) for (const i of turns) { const n = LOOP_VALUE[x](i); want.push(Object.values(OPS).map(f => f(valueOf(v, signed), taken(n, signed, n < 0))).join(' ')); }
        assert.deepEqual(outW(bench('std_logic_arith', `variable u : ${T}(3 downto 0); variable m : integer := ${hi};`, [0, 1, 6, 15].flatMap(v => [`u := conv_${T}(${v}, 4);`,
          `for i in ${range} loop report ${Object.keys(OPS).map(o => `boolean'image(u ${o} ${x})`).join(' & " " & ')}; end loop;`]))), want, `${T} ${x} ${range}`);
      }
    }
  }
  const row = 'report boolean\'image(x < i) & " " & boolean\'image(x >= i) & " " & boolean\'image(i < x);';
  assert.deepEqual(outW(bench('std_logic_arith', 'variable x : unsigned(3 downto 0) := "0X10";', [`for i in -1 to 15 loop if i < 1 or i = 15 then ${row} end if; end loop;`])), ['false true true', 'false false false', 'false false false']);
});

test('#11156 the same in the synthesis: a loop unrolled, and a generate\'s index; no warning', { timeout: 300000 }, async () => {
  const lo = -1, hi = 34, w = hi - lo + 1;
  const sources = [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_unsigned.all;
entity t is port (v : in std_logic_vector(3 downto 0); a, b, c, g, h : out std_logic_vector(${w - 1} downto 0)); end t;
architecture r of t is begin
  process (v) begin
    a <= (others => '0'); b <= (others => '0'); c <= (others => '0');
    for i in ${lo} to ${hi} loop
      if v < i then a(i + 1) <= '1'; end if;
      if v = i then b(i + 1) <= '1'; end if;
      if v >= i + 1 then c(i + 1) <= '1'; end if;
    end loop;
  end process;
  n : for i in ${lo} to ${hi} generate g(i + 1) <= '1' when v < i else '0'; h(i + 1) <= '1' when v = i + 1 else '0'; end generate;
end r;
` }];
  const d = designOf(sources, 't');
  assert.deepEqual(d.diags.map(x => x.message), []);
  const e = await compiledOf(sources, 't'), bits = f => Array.from({ length: w }, (_, k) => (f(k + lo) ? 1n << BigInt(k) : 0n)).reduce((p, q) => p | q);
  const as = n => taken(n, false, n < 0);
  for (let v = 0; v < 16; v++) {
    e.set('v', v); e.cycle(1);
    assert.deepEqual(['a', 'b', 'c', 'g', 'h'].map(o => BigInt(e.get(o))), [bits(i => v < as(i)), bits(i => v === as(i)), bits(i => v >= as(i + 1)), bits(i => v < as(i)), bits(i => v === as(i + 1))], `v = ${v}`);
  }
});

test('#11156 the synthesis gives the same warnings, once whatever the instances', () => {
  const d = designOf([{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_unsigned.all;
entity c is port (v : in std_logic_vector(3 downto 0); y : out std_logic); end;
architecture a of c is begin y <= '1' when v < 32 else '0'; end;
library ieee; use ieee.std_logic_1164.all;
entity t is port (v, w : in std_logic_vector(3 downto 0); y, z : out std_logic); end;
architecture a of t is begin p : entity work.c port map (v, y); q : entity work.c port map (w, z); end;` }], 't');
  assert.deepEqual(d.diags.map(x => `${x.line} ${x.severity}: ${x.message}`), ['3 warning: integer 32 compared with an unsigned vector of 4 bits: it does not fit, and is taken as 0']);
});

test('#11156 an unknown vector: with an integer as signed at the width it is cut to; two vectors at the wider one\'s', () => {
  const is = x => `boolean'image(${x})`, row = (...xs) => `report ${xs.map(is).join(' & " " & ')};`;
  assert.deepEqual(outW(bench('std_logic_arith', 'variable x : unsigned(3 downto 0) := "0X10"; variable s : signed(3 downto 0) := "0X10"; variable w : unsigned(7 downto 0) := "00001111"; variable z : unsigned(7 downto 0) := x"00";', [
    row('x <= 15', 'x >= 0', '15 >= x', '0 <= x', 'x = 15', 'x /= 15'), row('s <= 7', 's > -8', '-8 < s', 's >= 0'),
    row('x <= w', 'w >= x', 'z <= x', 'x < w'), 'w := x"FF";', row('x <= w', 'w >= x', 'w <= x', 'x = w'),
  ])), ['false false false false false true', 'false true true false', 'false false true false', 'true true false false']);
  assert.deepEqual(outW(bench('std_logic_arith', 'variable x : unsigned(3 downto 0) := "0X10";', [row('x > -1', 'x >= -1', 'x < -1')]),
    ['6: integer -1 compared with an unsigned vector of 4 bits, which has no such value']), ['true true false']);
});

test('#11156 numeric_std by value, with no warning; beside std_logic_unsigned only the std_logic_vector is cut', () => {
  assert.deepEqual(outW(bench('numeric_std', 'variable u : unsigned(3 downto 0) := "0000"; variable s : signed(3 downto 0) := "0000";', ['report boolean\'image(u = 32) & " " & boolean\'image(s = 16) & " " & boolean\'image(u < 32) & " " & boolean\'image(s < 8);'])), ['false false true true']);
  assert.deepEqual(outW(bench('numeric_std', 'variable u : unsigned(3 downto 0) := "0000"; variable v : std_logic_vector(3 downto 0) := "0000";', ['report boolean\'image(u = 32);', 'report boolean\'image(v = 32);'], 'use ieee.std_logic_unsigned.all;'),
    ['7: integer 32 compared with an unsigned vector of 4 bits: it does not fit, and is taken as 0']), ['false', 'true']);
});

test('#11156 Check Syntax\'s elaboration has the warning, of a package\'s constant too', () => {
  const lib = compile([{ path: 'p.vhd', lang: 'vhdl', text: `package p is constant LAST : natural := 40; end;
library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_unsigned.all; use work.p.all;
entity t is port (v : in std_logic_vector(3 downto 0); y : out std_logic); end;
architecture a of t is begin
  y <= '1' when v = LAST else '0';
end;` }]);
  assert.deepEqual([...lib.errors, ...elaborate(lib, 't').diags].map(x => `${x.line} ${x.message}`), ['5 integer 40 compared with an unsigned vector of 4 bits: it does not fit, and is taken as 8']);
});
