// A VHDL function written as a Verilog one (#11615): what it declares starts at its value in each call, and its loops' variables are its own.
// The Verilog simulates as the VHDL and as the values written here, with no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

const S = 'std_logic_vector', H = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const unit = (functions, body, signals = '') => `${H}entity t is port (s : in ${S}(3 downto 0); y, z : out integer range 0 to 255); end;\narchitecture a of t is\n${signals}${functions}\nbegin\n${body}\nend;`;
const ones = `function ones(x : ${S}(3 downto 0)) return integer is
  variable r : integer := 0;
begin
  for i in x'range loop if x(i) = '1' then r := r + 1; end if; end loop;
  return r;
end;`;

// y and z of s, 0 to 15, in the VHDL and in its Verilog
function values(vhdl) {
  const r = translateSource(vhdl, { path: 't.vhd', to: 'verilog' });
  assert.deepEqual([r.errors, r.warnings ?? []], [[], []]);
  const got = [['t.vhd', 'vhdl', vhdl], ['t.v', 'verilog', r.text]].map(([path, lang, text]) => {
    const d = designOf([{ path, lang, text }], 't');
    assert.deepEqual([...d.lib.errors, ...d.diags].map((m) => `${m.line}: ${m.message}`), [], lang);
    const sim = new Simulator(d, {}), port = Object.fromEntries(d.top.ports.map((p) => [p.name.toLowerCase(), p.sig])), out = [];
    for (let s = 0; s < 16; s++) {
      sim.force(port.s, V.fromInt(BigInt(s), 4, false));
      sim.run((s + 1) * 1000);
      out.push([port.y, port.z].map((p) => (p.val.x ? 'x' : Number(p.val.v))));
    }
    assert.deepEqual(sim.log.map((l) => l.text), [], `${lang}: no message`);
    return out;
  });
  return { vhdl: got[0], verilog: got[1], text: r.text };
}
const count = (s) => [0, 1, 2, 3].filter((i) => s >> i & 1).length;
const each = (f) => Array.from({ length: 16 }, (_, s) => f(s));
const check = (vhdl, f) => { const { text, ...got } = values(vhdl); assert.deepEqual(got, { vhdl: each(f), verilog: each(f) }); return text; };

test("#11615 a function's variable starts at its value in each call, and its loop's integer is declared in it", () => {
  const text = check(unit(ones, 'y <= ones(s); z <= ones(not s);'), (s) => [count(s), 4 - count(s)]);
  const at = (t) => text.indexOf(t);
  assert.ok(at('function') < at('integer i;') && at('integer i;') < at('r = 0;') && at('r = 0;') < at('endfunction'), text);
  assert.equal(text.match(/integer i;/g).length, 1);
});
test("#11615 a constant of a function, of a parameter's value, and a variable that starts at it", () => {
  const f = `function f(x : ${S}(3 downto 0)) return integer is
  constant n : integer := to_integer(unsigned(x)); constant k : integer := 3; variable v : integer := n + k; variable b : ${S}(1 downto 0) := x(3 downto 2);
begin if b = "11" then v := v + 100; end if; return v; end;`;
  check(unit(f, 'y <= f(s); z <= f("1100");'), (s) => [s + 3 + (s >= 12 ? 100 : 0), 115]);
});
test("#11615 a process's loop that calls a function with a loop of the same variable, and two functions with one: each its own", () => {
  const twice = `function twice(x : ${S}(3 downto 0)) return integer is variable r : integer := 1;
begin for i in 0 to 3 loop if x(i) = '1' then r := r + 2; end if; end loop; return r; end;`;
  const body = `process (s) variable t : integer range 0 to 255; begin t := 0; for i in 0 to 2 loop t := t + ones(s) + i; end loop; y <= t; end process;
z <= twice(s);`;
  check(unit(`${ones}\n${twice}`, body), (s) => [3 * count(s) + 3, 1 + 2 * count(s)]);
});
test('#11615 two loops of one variable in a function, of different ranges, and one in the other', () => {
  const f = `function f(x : ${S}(3 downto 0)) return integer is variable r : integer := 0;
begin
  for i in 0 to 1 loop if x(i) = '1' then r := r + 1; end if; end loop;
  for i in 3 downto 2 loop for j in 0 to i loop if x(i) = '1' then r := r + 10; end if; end loop; end loop;
  return r; end;`;
  check(unit(f, 'y <= f(s); z <= 0;'), (s) => [(s & 1) + (s >> 1 & 1) + (s & 8 ? 40 : 0) + (s & 4 ? 30 : 0), 0]);
});
test("#11615 a function's array starts at its elements, by position and by others", () => {
  const f = (kind, value) => `type m_t is array (0 to 3) of integer range 0 to 9;
function f(x : ${S}(3 downto 0)) return integer is ${kind} m : m_t := ${value}; begin return m(to_integer(unsigned(x(1 downto 0)))); end;`;
  for (const kind of ['variable', 'constant']) {
    check(unit(f(kind, '(1, 2, 3, 4)'), 'y <= f(s); z <= 0;'), (s) => [(s & 3) + 1, 0]);
    check(unit(f(kind, '(2 => 7, others => 5)'), 'y <= f(s); z <= 0;'), (s) => [(s & 3) === 2 ? 7 : 5, 0]);
  }
});
test("#11615 a loop's variable hides a variable or a signal of its name, which keeps its value", () => {
  const f = `function f(x : ${S}(3 downto 0)) return integer is variable i : integer := 7; variable r : integer := 0;
begin for i in 0 to 3 loop if x(i) = '1' then r := r + i; end if; end loop; return r * 10 + i; end;`;
  const body = `i <= 9; process (s, i) variable t : integer range 0 to 255; begin t := 0; for i in 1 to 2 loop t := t + i; end loop; z <= t + i; end process;
y <= f(s);`;
  check(unit(f, body, 'signal i : integer range 0 to 15;\n'), (s) => [10 * [0, 1, 2, 3].reduce((n, i) => n + (s >> i & 1) * i, 0) + 7, 12]);
});

// the cases of the three tests below: GHDL 6.1 and Icarus Verilog give the same values
const fn = (decls, body) => `function f(x : ${S}(3 downto 0)) return integer is ${decls} begin ${body} end;`;
test("#11615 a function's variable with no value of its own starts at its type's left in each call, not at the last call's", () => {
  const add = "if x(0) = '1' then r := r + 9; end if; return r;", odd = (a, b) => (s) => [s & 1 ? b : a, 0];
  const cases = [
    [fn('variable r : integer range 0 to 255;', add), 0, 9], [fn('variable r : integer range 5 to 255;', add), 5, 14], [fn('variable r : natural;', add), 0, 9], [fn('variable r : positive;', add), 1, 10],
    [fn('variable r : integer range 40 downto 0;', "if x(0) = '1' then r := 9; end if; return r;"), 40, 9],
    [`subtype s_t is integer range 6 to 20;\n${fn('variable r : s_t;', add)}`, 6, 15],
    [fn('variable r : integer;', "if x(0) = '1' then r := 9; end if; if r < 0 then return 200; else return r; end if;"), 200, 9],
    [fn('variable r : boolean;', "if x(0) = '1' then r := true; end if; if r then return 1; else return 2; end if;"), 2, 1],
    [`type e_t is (red, green, blue);\n${fn('variable r : e_t;', "if x(0) = '1' then r := blue; end if; if r = red then return 1; elsif r = blue then return 3; else return 2; end if;")}`, 1, 3],
    [fn('variable r : bit; variable v : bit_vector(1 downto 0);', "if x(0) = '1' then r := '1'; v := \"10\"; end if; if r = '0' and v = \"00\" then return 1; else return 2; end if;"), 1, 2],
    [`type m_t is array (0 to 3) of integer range 3 to 9;\n${fn('variable m : m_t;', "if x(0) = '1' then m(1) := 8; end if; return m(1) + m(2);")}`, 6, 11],
    // (std_logic: 'U', x in Verilog, equal to nothing)
    [fn(`variable r : ${S}(1 downto 0);`, "if x(0) = '1' then r := \"10\"; end if; if r = \"10\" then return 1; else return 2; end if;"), 2, 1],
  ];
  for (const [f, even, one] of cases) check(unit(f, 'y <= f(s); z <= 0;'), odd(even, one));
});
test('#11615 a loop in a loop of the same variable: the inner one has an integer of its own, in a function and in a process', () => {
  const f = fn('variable r : integer := 0;', "for i in 0 to 2 loop r := r + 10; for i in 0 to 3 loop if x(i) = '1' then r := r + 1; end if; end loop; r := r + i; end loop; return r;");
  const body = `y <= f(s); process (s) variable t : integer range 0 to 255; begin t := 0;
for i in 0 to 2 loop for i in 0 to 1 loop for i in 3 downto 3 loop if s(i) = '1' then t := t + 1; end if; end loop; t := t + i; end loop; t := t + 10 * i; end loop; z <= t; end process;`;
  const text = check(unit(f, body), (s) => [33 + 3 * count(s), 33 + (s & 8 ? 6 : 0)]);
  assert.deepEqual(text.match(/integer i\w*;/g), ['integer i;', 'integer i_loop;', 'integer i;', 'integer i_loop;', 'integer i_loop_2;']);
});
test("#11615 the name of a loop's integer is one that nothing else has", () => {
  const loop = "t := 0; for i in 0 to 2 loop t := t + i; end loop;", sig = 'signal i : integer range 0 to 15;\n';
  check(unit('', `i <= 3; i_loop <= 4; process (s, i, i_loop) variable t : integer range 0 to 255; begin ${loop} y <= t * 10 + i + i_loop + to_integer(unsigned(s)); end process; z <= 0;`, 'signal i, i_loop : integer range 0 to 15;\n'), (s) => [37 + s, 0]);
  check(unit(fn('variable i : integer := 5; variable i_loop : integer := 6;', 'for i in 0 to 2 loop i_loop := i_loop + i; end loop; return i * 10 + i_loop;'), 'y <= f(s); z <= 0;'), () => [59, 0]);
  // (a variable of the process; one of another process, after it)
  check(unit('', `i <= 3; process (s, i) variable i_loop, t : integer range 0 to 255; begin i_loop := 7; ${loop} y <= t * 10 + i + i_loop; end process; z <= 0;`, sig), () => [40, 0]);
  check(unit('', `i <= 3; process (s, i) variable t : integer range 0 to 255; begin ${loop} y <= t * 10 + i; end process;
process (s) variable i_loop, i : integer range 0 to 255; begin i := to_integer(unsigned(s)); i_loop := i + 1; z <= i_loop; end process;`, sig), (s) => [33, s + 1]);
});

test("#11615 a variable that is surely assigned before it is read has no start written; in doubt it has one", () => {
  const text = (body, decls = 'variable r : integer range 0 to 255;') => translateSource(unit(fn(decls, body), 'y <= f(s); z <= 0;'), { path: 't.vhd', to: 'verilog' }).text;
  const start = /^\s*r = 0;$/m;
  assert.doesNotMatch(text('r := to_integer(unsigned(x)); return r;'), start);
  assert.doesNotMatch(text("if x = \"0000\" then null; end if; r := 3; if x(0) = '1' then r := r + 1; end if; return r;"), start);
  for (const body of ['r := r + 1; return r;', "if x(0) = '1' then r := 3; end if; return r;", "if x(0) = '1' then r := 3; else r := 4; end if; r := r + 1; return r;",
    'for k in 0 to 1 loop r := k; end loop; return r;']) assert.match(text(body), start, body);
  // (read by another's start; a value written in the VHDL stays)
  assert.match(text('r := 3; return r + q;', 'variable r : integer range 0 to 255; variable q : integer := r;'), start);
  assert.match(text('r := 3; return r;', 'variable r : integer range 0 to 255 := 0;'), start);
  // (a part of a vector is not the whole)
  assert.match(text("r(0) := '1'; return to_integer(unsigned(r));", `variable r : ${S}(1 downto 0);`), /r = 2'bx;/);
});
