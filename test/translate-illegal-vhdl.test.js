// Verilog translated to legal VHDL where Silinx's own front end took illegal text (found by the type pass of #9697):
// a concatenation with a vector in it converted, unsigned(a & '0'), one of bits and literals only qualified,
// unsigned'(x & '0') (#9736); a port, a generic or a module named as a reserved word of VHDL renamed in the instances as
// in its entity (#9737). Each text exactly, then compiled with no warning and simulated as the Verilog is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { translateSource } from '../core/translate.js';

const vhdl = (text, path = 'src/top.v', sources = []) => {
  const r = translateSource(text, { path, to: 'vhdl', sources });
  assert.deepEqual(r.errors, []);
  return r.text;
};
// the report of a VHDL test bench of `top`, with no error or warning
function run(sources, tb) {
  const all = [...sources, { path: 'tb.vhd', text: tb }];
  const lib = compile(all);
  assert.deepEqual([...lib.errors, ...elaborate(lib, 'tb').diags].map(d => `${d.severity}: ${d.message}`), []);
  return simulate(all, 'tb', { until: 1e9 }).sim.log.map(l => l.text);
}

// [the Verilog's expression, its VHDL, its value of a (4 bits), x and z (a bit each), at 8 bits]
const u8 = v => ((v % 256) + 256) % 256;
const s = (v, w) => (v >= 2 ** (w - 1) ? v - 2 ** w : v);
const SUMS = [
  ["{a[2:0], 1'b0} + 5'd1", "std_logic_vector(resize(unsigned(a(2 downto 0) & '0'), 8) + 1)", (a) => (a % 8) * 2 + 1],
  ['{x, a} + 5\'d3', "std_logic_vector(resize(unsigned(x & a), 8) + 3)", (a, x) => x * 16 + a + 3],
  ['{x, z} + 5\'d1', "std_logic_vector(resize(unsigned'(x & z), 8) + 1)", (a, x, z) => x * 2 + z + 1],
  ["{x, 2'b01} + 5'd1", "std_logic_vector(resize(unsigned'(x & \"01\"), 8) + 1)", (a, x) => x * 4 + 2],
  ['{x, {z, x}} + 5\'d1', "std_logic_vector(resize(unsigned'(x & (z & x)), 8) + 1)", (a, x, z) => x * 5 + z * 2 + 1],
  ['{x, {z, a}} + 5\'d1', "std_logic_vector(resize(unsigned(x & (z & a)), 8) + 1)", (a, x, z) => x * 32 + z * 16 + a + 1],
  ['{2{a}} + 5\'d1', 'std_logic_vector(unsigned(a & a) + 1)', (a) => u8(a * 17 + 1)],
  ['{2{x, z}} + 5\'d1', "std_logic_vector(resize(unsigned'((x & z) & (x & z)), 8) + 1)", (a, x, z) => (x * 2 + z) * 5 + 1],
  ['$signed({a, x})', "std_logic_vector(resize(signed(a & x), 8))", (a, x) => u8(s(a * 2 + x, 5))],
  ['$signed({x, z})', "std_logic_vector(resize(signed'(x & z), 8))", (a, x, z) => u8(s(x * 2 + z, 2))],
];
test('#9736 a concatenation used as a number: converted with a vector in it, qualified of bits and literals only', () => {
  for (const [e, want, value] of SUMS) {
    const v = `module top(input [3:0] a, input x, input z, output [7:0] y);\nassign y = ${e};\nendmodule\n`;
    const vh = vhdl(v);
    assert.equal(/y <= (.*);/.exec(vh)[1], want, e);
    const tb = (() => {
      const cases = [];
      for (let i = 0; i < 64; i++) cases.push(`    a <= "${(i >> 2).toString(2).padStart(4, '0')}"; x <= '${(i >> 1) & 1}'; z <= '${i & 1}'; wait for 1 ns;\n    if to_integer(unsigned(y)) /= ${value(i >> 2, (i >> 1) & 1, i & 1)} then bad := bad + 1; end if;`);
      return `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end;
architecture s of tb is
  signal a : std_logic_vector(3 downto 0); signal x, z : std_logic; signal y : std_logic_vector(7 downto 0);
begin
  u : entity work.top port map (a => a, x => x, z => z, y => y);
  process
    variable bad : integer := 0;
  begin
${cases.join('\n')}
    report "wrong " & integer'image(bad);
    wait;
  end process;
end;`;
    })();
    assert.deepEqual(run([{ path: 'src/top.v', text: v }], tb), ['wrong 0'], `${e} in Verilog`);
    assert.deepEqual(run([{ path: 'src/top.vhd', text: vh }], tb), ['wrong 0'], `${e} in VHDL`);
  }
});

const SUB = 'module block #(parameter range = 1)(input next, input [1:0] in, output y, output open);\nassign y = next ^ in[0];\nassign open = (range == 2) & in[1];\nendmodule\n';
const TB = `library ieee; use ieee.std_logic_1164.all;
entity tb is end;
architecture s of tb is
  signal i : std_logic_vector(2 downto 0) := "000"; signal y, z : std_logic;
begin
  u : entity work.top port map (a => i(0), b => i(2 downto 1), y => y, z => z);
  process
    variable bad : integer := 0;
  begin
    for k in 0 to 7 loop
      i <= (others => '0');
      if k mod 2 = 1 then i(0) <= '1'; end if;
      if (k / 2) mod 2 = 1 then i(1) <= '1'; end if;
      if k / 4 = 1 then i(2) <= '1'; end if;
      wait for 1 ns;
      if y /= (i(0) xor i(1)) or z /= i(2) then bad := bad + 1; end if;
    end loop;
    report "wrong " & integer'image(bad);
    wait;
  end process;
end;`;
test('#9737 ports, generics and a module named as VHDL\'s reserved words: one name in the entity and its instances, by name and by position', () => {
  for (const inst of ['block #(.range(2)) u(.next(a), .in(b), .y(y), .open(z));', 'block #(2) u(a, b, y, z);']) {
    const top = `module top(input a, input [1:0] b, output y, output z);\n${inst}\nendmodule\n`;
    for (const together of [true, false]) {
      const sub = { path: 'src/block.v', text: SUB };
      const files = together ? [{ path: 'src/top.vhd', text: vhdl(`${SUB}${top}`) }]
        : [{ path: 'src/block.vhd', text: vhdl(SUB, sub.path) }, { path: 'src/top.vhd', text: vhdl(top, 'src/top.v', [sub]) }];
      const text = files.map(f => f.text).join('\n');
      assert.match(text, /entity block_v is\s+generic \(\s+range_v : integer := 1\s+\);\s+port \(\s+next_v : in std_logic;\s+in_v : in [^;]*;\s+y : out std_logic;\s+open_v : out std_logic\s+\);/);
      assert.match(text, /u: entity work\.block_v\s+generic map \(range_v => 2\)\s+port map \(\s+next_v => a,\s+in_v => b,\s+y => y,\s+open_v => z\s+\);/);
      // (each renamed name said once)
      for (const f of files) assert.equal(f.text.split('next -> next_v').length, 2, f.path);
      assert.deepEqual(run(files, TB), ['wrong 0']);
      assert.deepEqual(run([{ path: 'src/all.v', text: `${SUB}${top}` }], TB), ['wrong 0']);
    }
  }
});

test('#9737 a port left open, and one with the name of a signal renamed in the module around it: the port\'s own name', () => {
  const t = vhdl('module sub(input next, input Mem, output y, output out);\nassign y = next & Mem;\nassign out = next;\nendmodule\nmodule top(input a, output y);\nwire mem, Mem;\nassign mem = a;\nassign Mem = ~mem;\nsub u(.next(a), .Mem(mem), .y(y), .out());\nendmodule\n');
  assert.match(t, /port map \(\s+next_v => a,\s+Mem => mem,\s+y => y,\s+out_v => open\s+\);/);
});

test('#9871 $signed and $unsigned of a bit in a wider expression, 1 | e: resized to its 32 bits, no aggregate with others', () => {
  for (const [e, want, value] of [
    ['$signed(1 | x)', "std_logic_vector(resize(unsigned(signed(resize(unsigned'(0 => '1' or x), 32))), 8))", () => 1],
    ['$unsigned(x & 1) + a', "std_logic_vector(resize(resize(unsigned'(0 => x and '1'), 32) + unsigned(a), 8))", (a, x) => x + a],
    ["$signed(1'b1 & x)", "std_logic_vector(resize(signed'(0 => '1' and x), 8))", (a, x) => (x ? 255 : 0)],
  ]) {
    const v = `module top(input [3:0] a, input x, output [7:0] y);\nassign y = ${e};\nendmodule\n`, vh = vhdl(v);
    assert.equal(/y <= (.*);/.exec(vh)[1], want, e);
    const checks = Array.from({ length: 32 }, (_, i) => `    a <= "${(i >> 1).toString(2).padStart(4, '0')}"; x <= '${i & 1}'; wait for 1 ns;\n    if to_integer(unsigned(y)) /= ${value(i >> 1, i & 1)} then bad := bad + 1; end if;`).join('\n');
    const tb = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end;
architecture s of tb is
  signal a : std_logic_vector(3 downto 0); signal x : std_logic; signal y : std_logic_vector(7 downto 0);
begin
  u : entity work.top port map (a => a, x => x, y => y);
  process
    variable bad : integer := 0;
  begin
${checks}
    report "wrong " & integer'image(bad);
    wait;
  end process;
end;`;
    assert.deepEqual(run([{ path: 'src/top.v', text: v }], tb), ['wrong 0'], `${e} in Verilog`);
    assert.deepEqual(run([{ path: 'src/top.vhd', text: vh }], tb), ['wrong 0'], `${e} in VHDL`);
  }
});

// [y's width, the statement in Verilog, its VHDL, y of h (3 bits) and c (5 bits, signed)]: bits i to i + n - 1 of c
const part = (c, i, n) => (c >> i) & (2 ** n - 1);
const SLICES = [
  [1, 'assign y = h != c[3:1];', "y <= '1' when h /= std_logic_vector(c(3 downto 1)) else '0';", (h, c) => +(h !== part(c, 1, 3))],
  [1, 'assign y = {h, c[3:1]} == 5;', "y <= '1' when unsigned(h & std_logic_vector(c(3 downto 1))) = 5 else '0';", (h, c) => +(h * 8 + part(c, 1, 3) === 5)],
  [3, 'assign y = h & c[3:1];', 'y <= h and std_logic_vector(c(3 downto 1));', (h, c) => h & part(c, 1, 3)],
  [3, 'assign y = c[3:1];', 'y <= std_logic_vector(c(3 downto 1));', (h, c) => part(c, 1, 3)],
  [2, 'assign y = c[4:1];', 'y <= std_logic_vector(c(2 downto 1));', (h, c) => part(c, 1, 2)],
  [8, 'assign y = c[3:1] + h;', 'y <= std_logic_vector(resize(unsigned(c(3 downto 1)), 8) + unsigned(h));', (h, c) => part(c, 1, 3) + h],
  [1, 'assign y = &c[3:1];', "y <= '1' when c(3 downto 1) = (c(3 downto 1)'range => '1') else '0';", (h, c) => +(part(c, 1, 3) === 7)],
  [5, 'reg signed [4:0] r; always @* begin r[4:3] = h[1:0]; r[2:0] = c[3:1]; end assign y = r;', 'r(2 downto 0) <= c(3 downto 1);', (h, c) => part(h, 0, 2) * 8 + part(c, 1, 3)],
  [3, 'reg [2:0] r; always @* case (c[3:1]) 3\'d1: r = h; 3\'d6: r = 2; default: r = 0; endcase assign y = r;', "case case3_t'(std_logic_vector(c(3 downto 1))) is", (h, c) => ({ 1: h, 6: 2 }[part(c, 1, 3)] ?? 0)],
];
test('#9886 a part-select of a signed vector: a std_logic_vector where one is needed, the signed slice in a conversion and as a target', () => {
  for (const [w, item, want, value] of SLICES) {
    const v = `module top(input [2:0] h, input signed [4:0] c, output ${w > 1 ? `[${w - 1}:0] ` : ''}y);\n${item}\nendmodule\n`, vh = vhdl(v);
    assert.ok(vh.includes(want), `${item}: ${want} in\n${vh}`);
    const checks = [];
    for (let i = 0; i < 256; i++) {
      const c = i >> 3, h = i & 7, bin = (x, n) => x.toString(2).padStart(n, '0');
      const y = bin(value(h, c > 15 ? c - 32 : c), w);
      checks.push(`    h <= "${bin(h, 3)}"; c <= "${bin(c, 5)}"; wait for 1 ns;\n    if y /= ${w > 1 ? `"${y}"` : `'${y}'`} then bad := bad + 1; end if;`);
    }
    const tb = t => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end;
architecture s of tb is
  signal h : std_logic_vector(2 downto 0); signal c : ${t}(4 downto 0); signal y : ${w > 1 ? `std_logic_vector(${w - 1} downto 0)` : 'std_logic'};
begin
  u : entity work.top port map (h => h, c => c, y => y);
  process
    variable bad : integer := 0;
  begin
${checks.join('\n')}
    report "wrong " & integer'image(bad);
    wait;
  end process;
end;`;
    assert.deepEqual(run([{ path: 'src/top.v', text: v }], tb('signed')), ['wrong 0'], `${item} in Verilog`);
    assert.deepEqual(run([{ path: 'src/top.vhd', text: vh }], tb('signed')), ['wrong 0'], `${item} in VHDL\n${vh}`);
  }
});

test('#9728 an instance\'s port, parameter or module with a name VHDL cannot write: refused with its line', () => {
  const no = (inst, what) => assert.deepEqual(translateSource(`module t(input a, output y);\n  ${inst}\nendmodule\n`, { path: 't.v', to: 'vhdl' }).errors,
    [{ line: 2, message: `the ${what[0]} '${what[1]}' of 'u' (not a VHDL name: rename ${what[2]}) cannot be translated to VHDL` }], inst);
  no('sub u(.\\B[0] (a), .y(y));', ['port', 'B[0]', "it in the module 'sub'"]);
  no('sub u(.b__0(), .y(y));', ['port', 'b__0', "it in the module 'sub'"]);
  no('sub #(.W_(2)) u(.b(a), .y(y));', ['parameter', 'W_', "it in the module 'sub'"]);
  no('\\sub.1 u(.b(a), .y(y));', ['module', 'sub.1', 'the module']);
});
