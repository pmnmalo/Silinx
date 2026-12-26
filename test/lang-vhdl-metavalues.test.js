// VHDL: the unknown bits ('U', 'X', 'Z', 'W', '-') of an unsigned or a signed compared, and made an integer (#11109), as
// ieee.numeric_std says (IEEE 1076-2008 16.8): =, <, <=, > and >= false, /= true, to_integer 0. std_logic_vector's own = compares
// value by value. std_logic_arith, std_logic_unsigned and std_logic_signed have a rule of their own, below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { out, outW, vproc } from './lang-util.js';

const VALUES = ['0110', '1010', '0010', '0X10', 'UUUU', '01Z0', 'W010', '011-', '1111'];
const OPS = { '=': (a, b) => a === b, '/=': (a, b) => a !== b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b };
const known = s => /^[01]+$/.test(s), number = (s, signed) => parseInt(s, 2) - (signed && s[0] === '1' ? 16 : 0);

for (const T of ['unsigned', 'signed']) {
  test(`#11109 ${T}: every comparison of known and unknown values, two vectors and a vector with an integer, as numeric_std's`, () => {
    const signed = T === 'signed', want = [], body = [];
    for (const a of VALUES) {
      for (const b of VALUES) {
        body.push(`a := "${a}"; b := "${b}"; report ${Object.keys(OPS).map(o => `boolean'image(a ${o} b)`).join(' & " " & ')};`);
        want.push(Object.entries(OPS).map(([o, f]) => (known(a) && known(b) ? f(number(a, signed), number(b, signed)) : o === '/=')).join(' '));
      }
      body.push(`report ${Object.keys(OPS).map(o => `boolean'image(a ${o} 6)`).join(' & " " & ')} & " " & boolean'image(6 = a);`);
      want.push([...Object.entries(OPS).map(([o, f]) => (known(a) ? f(number(a, signed), 6) : o === '/=')), known(a) && number(a, signed) === 6].join(' '));
      body.push(`report integer'image(to_integer(a));`);
      want.push(String(known(a) ? number(a, signed) : 0));
    }
    assert.deepEqual(outW(vproc(body.join('\n'), `variable a, b : ${T}(3 downto 0);`)), want);
  });
}

test('#11109 a condition is taken or not, never neither; slices, sums, constants and signals too', () => {
  const r = out(vproc(`
    if not (x < n) then report "taken"; else report "not taken"; end if;
    if x < n then report "less"; elsif x >= n then report "not less"; else report "neither"; end if;
    report boolean'image(x(3 downto 2) = x(3 downto 2)) & " " & boolean'image(x(1 downto 0) = x(1 downto 0)) & " " & boolean'image(x + 1 = x + 1) & " " & boolean'image((x and x) = x);
    report boolean'image(unsigned(v) = unsigned(v)) & " " & boolean'image(K = K) & " " & boolean'image(K /= n) & " " & boolean'image(x(2) = x(2));
    report integer'image(to_integer(unsigned(v))) & " " & integer'image(to_integer(K)) & " " & integer'image(to_integer(signed(v)) + 3);`,
  `variable x : unsigned(3 downto 0) := "0X10"; variable n : unsigned(3 downto 0) := "0110"; variable v : std_logic_vector(3 downto 0) := "1X10"; constant K : unsigned(3 downto 0) := "00X0";`));
  assert.deepEqual(r, ['taken', 'neither', 'false true false false', 'false false true true', '0 0 3']);
});

test('#11109 a memory read at an unknown address gives its element 0', () => {
  assert.deepEqual(out(vproc('report to_string(m(to_integer(unsigned(a))));', 'type mem is array (0 to 3) of std_logic_vector(3 downto 0); variable m : mem := ("1001", "0001", "0010", "0011"); variable a : std_logic_vector(1 downto 0);')), ['1001']);
});

test('#11109 std_logic_vector\'s = and /= are as they were: value by value, an & and a logical operator of them too', () => {
  const r = out(vproc(`
    report boolean'image(x = x) & " " & boolean'image(x /= x) & " " & boolean'image(x = "0X10") & " " & boolean'image(x = "0110") & " " & boolean'image((not x) = (not x));
    report boolean'image((x & x) = (x & x)) & " " & boolean'image((x(3) & x(2)) = "0X") & " " & boolean'image(x(2 downto 1) = "X1");`,
  'variable x : std_logic_vector(3 downto 0) := "0X10";'));
  assert.deepEqual(r, ['true false true false true', 'true true true']);
});

// std_logic_arith's comparisons, and std_logic_unsigned / _signed's, as GHDL answers them: of two known operands by their
// values; two unknown ones are equal and in no order; of one, = is false and /= true, an unsigned's <= and >= are true when they
// are for each value that it could have, and a signed's order is true when it says that a negative known one is the lesser
const EVERY = Array.from({ length: 16 }, (_, k) => k);
function arith(a, b, signed) {
  const A = known(a), B = known(b), n = s => number(s, signed);
  return Object.entries(OPS).map(([o, f]) => {
    if (A && B) return f(n(a), n(b));
    if (!A && !B) return o === '=';
    if (o === '=' || o === '/=') return o === '/=';
    if (signed) return A ? n(a) < 0 && o[0] === '<' : n(b) < 0 && o[0] === '>';
    return o.length === 2 && EVERY.every(v => (A ? f(n(a), v) : f(v, n(b))));
  }).join(' ');
}
const all = (a, b) => Object.keys(OPS).map(o => `boolean'image(${a} ${o} ${b})`).join(' & " " & ');

for (const [T, uses] of [['unsigned', ''], ['signed', ''], ['std_logic_vector', 'use ieee.std_logic_unsigned.all;'], ['std_logic_vector', 'use ieee.std_logic_signed.all;']]) {
  test(`#11109 std_logic_arith, ${T} ${uses}: two unknown operands are equal, an unknown one is not a known one; every operator`, () => {
    const signed = T === 'signed' || /_signed/.test(uses), values = ['0000', ...VALUES], want = [], body = [];
    for (const a of values) {
      for (const b of values) { body.push(`a := "${a}"; b := "${b}"; report ${all('a', 'b')};`); want.push(arith(a, b, signed)); }
      body.push(`report ${all('a', '6')};`, 'report integer\'image(conv_integer(a));');
      want.push(arith(a, '0110', signed), String(number(a.replace(/[^01]/g, '0'), signed)));
    }
    assert.deepEqual(outW(`library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_arith.all; ${uses}\nentity tb is end;
architecture sim of tb is begin process variable a, b : ${T}(3 downto 0); begin ${body.join('\n')} wait; end process; end;`), want);
  });
}

test('#11109 the reported case: std_logic_arith\'s "0X10" is equal to itself, and 6 is 6', () => {
  assert.deepEqual(outW(`library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_arith.all;\nentity tb is end;
architecture sim of tb is begin process variable x : unsigned(3 downto 0) := "0X10"; variable n : unsigned(3 downto 0) := "0110"; begin
  report boolean'image(x = x) & " " & boolean'image(x /= x) & " " & boolean'image(n = 6) & " " & boolean'image(x = "1X01"); wait; end process; end;`), ['true false true true']);
});

test('#11109 both packages in one design: each unit\'s unsigned by the package it uses', () => {
  const unit = (name, pkg) => `library ieee; use ieee.std_logic_1164.all; use ieee.${pkg}.all;\nentity ${name} is port (v : in std_logic_vector(3 downto 0)); end;
architecture a of ${name} is signal n : unsigned(3 downto 0) := "0110"; begin process begin wait for 1 ns; report "${pkg} " & ${all('unsigned(v)', 'unsigned(v)')} & " " & boolean'image(n = 6) & " " & boolean'image(n = unsigned(v)); wait; end process; end;\n`;
  assert.deepEqual(outW(`${unit('u1', 'numeric_std')}${unit('u2', 'std_logic_arith')}library ieee; use ieee.std_logic_1164.all;\nentity tb is end;
architecture sim of tb is signal x : std_logic_vector(3 downto 0) := "0X10"; begin a : entity work.u1 port map (x); b : entity work.u2 port map (x); end;`).sort(),
  ['numeric_std false true false false false false true false', 'std_logic_arith true false false false false false true false']);
});

test('#11109 std_logic_unsigned beside numeric_std: a std_logic_vector by the first, an unsigned by the second', () => {
  assert.deepEqual(outW(`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all; use ieee.std_logic_unsigned.all;\nentity tb is end;
architecture sim of tb is begin process variable v : std_logic_vector(3 downto 0) := "0X10"; variable u : unsigned(3 downto 0) := "0X10"; begin report boolean'image(v = v) & " " & boolean'image(u = u) & " " & boolean'image(v /= v) & " " & boolean'image(u /= u); wait; end process; end;`), ['true false false true']);
});

test('#11109 std_logic_unsigned: conv_integer takes an unknown bit as a 0; < and > with one are false', () => {
  const r = out(`library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_arith.all; use ieee.std_logic_unsigned.all;
entity tb is end;
architecture sim of tb is begin
  process
    variable v : std_logic_vector(3 downto 0) := "1X10"; variable n : std_logic_vector(3 downto 0) := "0110";
  begin
    report integer'image(conv_integer(v)) & " " & boolean'image(v < n) & " " & boolean'image(not (v > n)) & " " & boolean'image(n < 7);
    wait;
  end process;
end;`);
  assert.deepEqual(r, ['10 false true true']);
});
