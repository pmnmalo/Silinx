// The bounds that a VHDL expression gives to what has no range of its own (#11339, packages/silinx-hdl/src/elab-bounds.js): a parameter, a
// generic, a port, a constant, a function's result; as IEEE 1076 has them, every expected value GHDL 6.1's but a logic operator's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outW, sim, warningsOf } from './lang-util.js';
import { compiledOf } from './compiled-diff.js';
import { compile, elaborate } from '../core/compile.js';
import { toVerilog } from '../core/synth-verilog.js';
import { translateSource } from '../core/translate.js';

const S = 'std_logic_vector', H = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const CONSTANTS = `constant C : ${S}(3 downto 0) := "0110"; constant Z : ${S}(1 to 4) := "1101";`;
const show = (x) => `report integer'image(${x}'left) & " " & integer'image(${x}'right) & " " & std_logic'image(${x}(${x}'left));`;

// [expression, the bounds a parameter given it has]
function bounds(cases) {
  const text = `${H}entity tb is end;
architecture t of tb is
  signal s : ${S}(3 downto 0) := "1100"; signal z : ${S}(1 to 4) := "0110"; signal a, b : std_logic := '1';
  constant KL : ${S} := "1010";
  function id(x : ${S}) return ${S} is begin return x; end;
  function renamed(x : ${S}) return ${S} is variable r : ${S}(x'length + 1 downto 2); begin r := x; return r; end;
  function show(x : ${S}) return string is begin
    if x'ascending then return integer'image(x'left) & " to " & integer'image(x'right); else return integer'image(x'left) & " downto " & integer'image(x'right); end if; end;
begin process begin wait for 1 ns;
${cases.map(([e]) => `report show(${e});`).join('\n')}
wait; end process; end;`;
  const got = outW(text);
  assert.deepEqual(cases.map(([e], i) => [e, got[i]]), cases);
}
test('#11339 a parameter with no range has the bounds of its actual, those of the standard for an expression', () => bounds([
    ['"1010"', '0 to 3'], ['x"a5"', '0 to 7'], [`${S}'("1010")`, '0 to 3'], ['s', '3 downto 0'], ['z', '1 to 4'], ['s(2 downto 1)', '2 downto 1'], ['z(1 to 2)', '1 to 2'],
    ['s & s', '0 to 7'], ['z & z', '0 to 7'], ["'1' & s", '0 to 4'], ['s & "10"', '0 to 5'], ['a & b', '0 to 1'], ["(s(3), '1')", '0 to 1'],
    [`${S}(unsigned(s) + 1)`, '3 downto 0'], [`${S}(unsigned(z) + 1)`, '3 downto 0'], [`${S}(unsigned(z))`, '1 to 4'], [`${S}(unsigned(s(2 downto 1)))`, '2 downto 1'],
    [`${S}(resize(unsigned(z), 6))`, '5 downto 0'], [`${S}(to_unsigned(5, 4))`, '3 downto 0'], [`${S}(-signed(z))`, '3 downto 0'], [`${S}(unsigned(z) * unsigned(z))`, '7 downto 0'],
    ['id(z)', '1 to 4'], ['id("10")', '0 to 1'], ['renamed(z)', '5 downto 2'], ['KL', '0 to 3']]));
// (as XST for the Spartan-6 has them; for the Spartan-3E, a literal on the left differs: `not "0011"` is 0 to 3, `"0011" and z` and
// `"01" and s(2 downto 1)` have the right operand's. GHDL's std_logic_1164 gives 1 to n)
test("#11339 a logic operator's result has its left operand's own bounds, n - 1 down to 0 when that is a literal or an &", () => bounds([
    ['not z', '1 to 4'], ['not s(2 downto 1)', '2 downto 1'], ['s and z', '3 downto 0'], ['z and s', '1 to 4'], ['s and "0011"', '3 downto 0'], ['"0011" and s', '3 downto 0'],
    ["not (a & b & a & b)", '3 downto 0'], ["(a & b & a & b) or s", '3 downto 0'], ['"0011" and z', '3 downto 0'], ['(a & b & a & b) and z', '3 downto 0'], ['"01" and s(2 downto 1)', '1 downto 0'],
    // (one of one, a parameter's, a conversion's; numeric_std's are n - 1 downto 0)
    ['not s', '3 downto 0'], ['not (z xor s)', '1 to 4'], ['z nand s', '1 to 4'], ['id(not z)', '1 to 4'], [`not ${S}(unsigned(z))`, '1 to 4'], [`${S}(not unsigned(z))`, '3 downto 0'], [`${S}(unsigned(z) and unsigned(s))`, '3 downto 0']]));

const FORMS = [['"1101"', "0 3 '1'"], ['C & "1"', "0 4 '0'"], ['C', "3 0 '0'"], ['Z', "1 4 '1'"], ['not "0011"', "3 0 '1'"], ['not Z', "1 4 '0'"], ['Z and C', "1 4 '0'"], ['C and Z', "3 0 '0'"], ['Z(2 to 3)', "2 3 '1'"],
  [`${S}(unsigned(Z))`, "1 4 '1'"], [`${S}(unsigned(Z) + 1)`, "3 0 '1'"], ["(C(3), '1')", "0 1 '0'"]];
const top = (decls, body) => `${H}entity tb is end;\narchitecture a of tb is ${CONSTANTS} ${decls}\nbegin ${body} end;`;
const KINDS = {
  'a generic': (e) => `${H}entity e is generic (x : ${S}); end;\narchitecture a of e is begin process begin ${show('x')} wait; end process; end;\n${top('', `u : entity work.e generic map (x => ${e});`)}`,
  "a generic's default": (e) => `${H}package p is ${CONSTANTS} end;\n${H}use work.p.all;\nentity e is generic (x : ${S} := ${e}); end;\narchitecture a of e is begin process begin ${show('x')} wait; end process; end;\n${top('', 'u : entity work.e;')}`,
  'a port': (e) => `${H}entity e is port (x : in ${S}); end;\narchitecture a of e is begin process begin wait for 1 ns; ${show('x')} wait; end process; end;\n${top('', `u : entity work.e port map (x => ${e});`)}`,
  'a constant': (e) => top(`constant x : ${S} := ${e};`, `process begin ${show('x')} wait; end process;`),
  "a procedure's parameter": (e) => top(`procedure q(x : ${S}) is begin ${show('x')} end;`, `process begin q(${e}); wait; end process;`),
};
for (const [kind, text] of Object.entries(KINDS)) {
  test(`#11339 ${kind} with no range: the bounds, and the bits at them, of what it is given`, () => {
    for (const [e, want] of FORMS) assert.deepEqual([e, outW(text(e))], [e, [want]]);
  });
}

const entity = (functions, y, w = 4) => `${H}entity t is port (s : in ${S}(3 downto 0); z : in ${S}(1 to 4); y : out ${S}(${w - 1} downto 0)); end;
architecture a of t is
${functions}
begin y <= ${y}; end;`;
const LEFT = `function f(v : ${S}) return ${S} is begin return v(v'left) & ${S}(to_unsigned(v'left, 3)); end;`;

test('#11339 the synthesis builds what the simulation computes: the netlist, for every value', async () => {
  // [expression, the bit on the left, 'left]
  const cases = [['s & "1"', (s) => s >> 3, 0], ['z and s', (s, z) => (s & z) >> 3, 1], ['not z', (s, z) => ~z >> 3 & 1, 1], ['not (z and "1010")', (s, z) => ~(z & 10) >> 3 & 1, 1], [`${S}(unsigned(z) + 1)`, (s, z) => (z + 1 & 15) >> 3, 3], ['z', (s, z) => z >> 3, 1], ['s', (s) => s >> 3, 3]];
  for (const [e, bit, left] of cases) {
    const text = entity(LEFT, `f(${e})`), net = await compiledOf([{ path: 't.vhd', lang: 'vhdl', text }], 't'), wrong = [];
    for (let s = 0; s < 16; s++) for (let z = 0; z < 16; z++) {
      net.set('s', s); net.set('z', z); net.cycle(1);
      const want = bit(s, z) << 3 | left;
      if (Number(net.get('y')) !== want) wrong.push(`${e}, s = ${s}, z = ${z}: ${net.get('y')}, not ${want}`);
    }
    assert.deepEqual(wrong.slice(0, 3), []);
    const tb = `${text}\n${H}entity tb is end;\narchitecture a of tb is signal s : ${S}(3 downto 0) := "1010"; signal z : ${S}(1 to 4) := "1101"; signal y : ${S}(3 downto 0);
begin u : entity work.t port map (s, z, y); process begin wait for 1 ns; report integer'image(to_integer(unsigned(y))); wait; end process; end;`;
    assert.deepEqual([e, outW(tb)], [e, [String(bit(10, 13) << 3 | left)]]);
  }
});

// (XST takes `not z(1 to k)` for both: its left bound is 1; its right one is a constant, 4, for the Spartan-3E, and was not traced for
// the Spartan-6)
test("#11339 a logic operator's left operand of a length known when it runs: its bounds, in the simulation and in the netlist", async () => {
  const first = `function f(v : ${S}) return ${S} is begin return ${S}(to_unsigned(v'left, 3)) & v(v'left); end;`;
  const ports = (k) => `s : in ${S}(3 downto 0); z : in ${S}(1 to 4); k : in integer range 1 to 4;${k}`;
  // [expression, the bit on the left, 'left]
  const cases = [['not s(k - 1 downto 0)', (s, z, k) => ~s >> (k - 1) & 1, (k) => k - 1], ['not z(1 to k)', (s, z) => ~z >> 3 & 1, () => 1], ['z(1 to k) and s(k - 1 downto 0)', (s, z, k) => z >> 3 & s >> (k - 1) & 1, () => 1]];
  for (const [e, bit, left] of cases) {
    const text = `${H}entity t is port (${ports(` y : out ${S}(3 downto 0)`)}); end;\narchitecture a of t is\n${first}\nbegin y <= f(${e}); end;`;
    const net = await compiledOf([{ path: 't.vhd', lang: 'vhdl', text }], 't'), wrong = [], values = [];
    for (let k = 1; k < 5; k++) for (const [s, z] of [[5, 10], [10, 13], [15, 0], [6, 7]]) {
      net.set('s', s); net.set('z', z); net.set('k', k); net.cycle(1);
      const want = left(k) << 1 | bit(s, z, k);
      if (Number(net.get('y')) !== want) wrong.push(`${e}, s = ${s}, z = ${z}, k = ${k}: ${net.get('y')}, not ${want}`);
      values.push([s, z, k, want]);
    }
    assert.deepEqual(wrong, []);
    const tb = `${text}\n${H}entity tb is end;\narchitecture a of tb is signal s : ${S}(3 downto 0) := "0000"; signal z : ${S}(1 to 4) := "0000"; signal k : integer range 1 to 4 := 1; signal y : ${S}(3 downto 0);
begin u : entity work.t port map (s, z, k, y); process begin
${values.map(([s, z, k]) => `s <= ${S}(to_unsigned(${s}, 4)); z <= ${S}(to_unsigned(${z}, 4)); k <= ${k}; wait for 1 ns; report integer'image(to_integer(unsigned(y)));`).join('\n')}
wait; end process; end;`;
    assert.deepEqual([e, ...outW(tb)], [e, ...values.map((v) => String(v[3]))]);
  }
});

const against = (functions, y) => {
  const text = entity(functions, y);
  const r = sim(`${text}\n${H}entity tb is end;\narchitecture a of tb is signal s : ${S}(3 downto 0) := "0110"; signal z : ${S}(1 to 4) := "1101"; signal y : ${S}(3 downto 0);
begin u : entity work.t port map (s, z, y); process begin wait for 1 ns; report "end"; wait; end process; end;`, 'tb', { allowErrors: true });
  let synthesis = null;
  try { toVerilog(elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text }]), 't')); } catch (e) { synthesis = e.message; }
  assert.deepEqual(warningsOf(r), []);
  return { log: r.log.filter((l) => l.kind === 'error').map((l) => l.text.replace(/ \(in .*/, '')), synthesis };
};
test('#11339 a part of a parameter taken against the direction it was given is an error, in the simulation and in the synthesis', () => {
  const low = `function f(v : ${S}) return ${S} is begin return v(3 downto 0); end;`;
  const written = `function f(v : ${S}) return ${S} is variable r : ${S}(v'range); begin r(3 downto 0) := "1100"; return r; end;`;
  for (const [f, e, what] of [[low, 's(3 downto 2) & "01"', "slice 3 downto 0 of 'v' against its direction (0 to 3)"], [written, 's(3 downto 2) & "01"', "slice 3 downto 0 of 'r' against its direction (0 to 3)"]]) {
    assert.deepEqual(against(f, `f(${e})`), { log: [what], synthesis: what });
  }
  // (of a loop's index: the simulation says its value, the synthesis what is written)
  const loop = `function f(v : ${S}) return ${S} is variable r : ${S}(3 downto 0); begin for i in 0 to 1 loop r(2 * i + 1 downto 2 * i) := v(2 * i + 1 downto 2 * i); end loop; return r; end;`;
  assert.deepEqual(against(loop, 'f(s(3 downto 2) & "01")'), { log: ["slice 1 downto 0 of 'v' against its direction (0 to 3)"], synthesis: "slice 2 * i + 1 downto 2 * i of 'v' against its direction (0 to 3)" });
  assert.deepEqual(against(loop, 'f(s)'), { log: [], synthesis: null });
  // (a parameter of a length known when it runs, z(1 to 3): by bounds that are constant and by a loop's index)
  const part = (body) => `function g(v : ${S}) return ${S} is variable r : ${S}(3 downto 0) := "0000"; begin ${body} return r; end;
function f(v : ${S}) return ${S} is variable n : integer range 1 to 4 := 3; begin if v(v'left) = '0' then n := 2; end if; return g(v(1 to n)); end;`;
  assert.deepEqual(against(part('r(1 downto 0) := v(2 downto 1);'), 'f(z)'), { log: ["slice 2 downto 1 of 'v' against its direction (1 to 3)"], synthesis: "slice 2 downto 1 of 'v' against its direction (to)" });
  assert.deepEqual(against(part('for i in 1 to 1 loop r(1 downto 0) := v(i + 1 downto i); end loop;'), 'f(z)'), { log: ["slice 2 downto 1 of 'v' against its direction (1 to 3)"], synthesis: "slice i + 1 downto i of 'v' against its direction (to)" });
  assert.deepEqual(against(part('for i in 1 to 1 loop r(1 downto 0) := v(i to i + 1); end loop;'), 'f(z)'), { log: [], synthesis: null });
  assert.deepEqual(against(low, 'f(s)'), { log: [], synthesis: null });
});
test("#11339 a function that asks 'ascending takes both directions: the branch not taken says nothing", () => {
  const f = `function f(v : ${S}) return ${S} is begin if v'ascending then return v(0 to 3); else return v(3 downto 0); end if; end;`;
  for (const e of ['s', 's(3 downto 2) & s(1 downto 0)', 'not s', 's and z']) assert.deepEqual([e, against(f, `f(${e})`)], [e, { log: [], synthesis: null }]);
});

test('#11339 a chain of elsif: what a constant condition never reaches says nothing, what is reached is an error', () => {
  const chain = (...branches) => `function f(v : ${S}) return ${S} is begin ${branches.map(([c, e], i) => (c ? `${i ? 'elsif' : 'if'} ${c} then return ${e};` : `else return ${e};`)).join(' ')} end if; end;`;
  const up = 'v(0 to 3)', down = 'v(3 downto 0)', no = "v'length = 9", yes = "v'length = 4";
  const quiet = { log: [], synthesis: null }, said = (text) => ({ log: [text], synthesis: text });
  assert.deepEqual(against(chain([no, up], ["not v'ascending", down], [null, up]), 'f(s)'), quiet);
  assert.deepEqual(against(chain([no, up], [no, up], [yes, down], [yes, up], [no, up], [null, up]), 'f(s)'), quiet);
  assert.deepEqual(against(chain([yes, down], [no, down], [yes, down], [null, up]), 'f(s)'), quiet);
  // (a condition that changes, between two that do not)
  assert.deepEqual(against(chain([no, up], ["v(0) = 'U'", down], [yes, down], [null, up]), 'f(s)'), quiet);
  assert.deepEqual(against(chain([no, down], [yes, up], [null, down]), 'f(s)'), said("slice 0 to 3 of 'v' against its direction (3 downto 0)"));
  assert.deepEqual(against(chain([no, down], [no, up], [null, up]), 'f(s)'), said("slice 0 to 3 of 'v' against its direction (3 downto 0)"));
});

const verilog = (y, functions = LEFT) => translateSource(entity(functions, y), { path: 't.vhd', to: 'verilog' });
test('#11339 the translation to Verilog declares the parameter with the bounds it is given, where the function reads them', () => {
  for (const [e, range] of [['s & "1"', '[0:4]'], ['z', '[1:4]'], ['s', '[3:0]'], ['z and s', '[1:4]'], ['s and z', '[3:0]'], ['"0011" and z', '[3:0]'], ['s(2 downto 1) or z(1 to 2)', '[2:1]'], [`${S}(unsigned(z) and unsigned(s))`, '[3:0]'], [`${S}(unsigned(z) + 1)`, '[3:0]'], [`${S}(unsigned(z))`, '[1:4]'], ['z(2 to 3)', '[2:3]']]) {
    const r = verilog(`f(${e})`);
    assert.deepEqual(r.errors, []);
    assert.equal(/ f\(input (\[\S+\]) v\)/.exec(r.text)?.[1], range, e);
  }
  // (a function that reads none of them: as wide as what it is given, as before)
  assert.match(verilog('f(s & "1")', `function f(v : ${S}) return ${S} is begin return v; end;`).text, /f\(input \[4:0\] v\)/);
});
test('#11339 the translation refuses a function that reads bounds which differ from one call to another', () => {
  const r = verilog('f(s) xor f(z)');
  assert.deepEqual(r.errors.map((e) => e.message), ["the function 'f' (it reads the bounds of its parameter 'v', which are not the same in all of its calls) cannot be translated to Verilog"]);
  assert.deepEqual(verilog('f(s) xor f(z)', `function f(v : ${S}) return ${S} is begin return v; end;`).errors, []);
});
