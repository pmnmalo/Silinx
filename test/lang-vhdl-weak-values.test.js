// VHDL's 'H', 'L' and 'W' kept where bits are joined, copied and moved (#11178): a concatenation, an aggregate, a sign extended, a shift.
// The expected values are GHDL 6.1.0's (--std=93) on the same sources.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { Simulator } from '../packages/silinx-hdl/src/simulator.js';
import { flowFrontEnd } from '../core/synth-front.js';

const run = (text) => {
  const r = simulate([{ path: 't.vhd', text }], 't', { until: 1e6 });
  assert.deepEqual([...(r.errors ?? []), ...(r.design?.diags ?? [])].map((d) => d.message), []);
  return r.sim.log.map((l) => l.text);
};

const PLACES = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity sub is port (i : in std_logic_vector(1 downto 0); o : out std_logic_vector(1 downto 0)); end;
architecture a of sub is begin o <= i; end;
library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is end;
architecture a of t is
  signal sh : std_logic := 'H'; signal sl : std_logic := 'L'; signal sw : std_logic := 'W'; signal sd : std_logic := '-';
  signal v8, g8 : std_logic_vector(7 downto 0) := (others => '0');
  signal po, pj : std_logic_vector(1 downto 0); signal c4 : std_logic_vector(3 downto 0);
  type rec is record a : std_logic; b : std_logic_vector(2 downto 0); end record;
  type arr is array (0 to 2) of std_logic_vector(1 downto 0);
  signal sr : rec; signal sa : arr;
  function img(v : std_logic_vector) return string is variable r : string(1 to v'length); variable k : integer := 1; variable s : string(1 to 3);
  begin for i in v'range loop s := std_logic'image(v(i)); r(k) := s(2); k := k + 1; end loop; return r; end;
  function imu(v : unsigned) return string is begin return img(std_logic_vector(v)); end;
  function ims(v : signed) return string is begin return img(std_logic_vector(v)); end;
  function idv(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'length - 1 downto 0); begin r := v; return r; end;
  function mk2(x, y : std_logic) return std_logic_vector is begin return x & y; end;
  function agg(x : std_logic) return std_logic_vector is variable r : std_logic_vector(3 downto 0) := (others => x); begin return r; end;
  procedure swp(signal o : out std_logic_vector(3 downto 0); i : in std_logic_vector(3 downto 0)) is begin o <= i(1 downto 0) & i(3 downto 2); end;
begin
  u1 : entity work.sub port map (i => c4(2 downto 1), o => po);
  u2 : entity work.sub port map (i(1) => sh, i(0) => sd, o => pj);
  c4 <= sh & sl & sw & sd;
  g : for i in 0 to 7 generate a : if i mod 2 = 0 generate g8(i) <= sh; end generate; b : if i mod 2 = 1 generate g8(i) <= sw; end generate; end generate;
  process
    variable v, w : std_logic_vector(3 downto 0); variable x : std_logic_vector(7 downto 0); variable r : rec; variable a : arr; variable u : unsigned(3 downto 0); variable s : signed(3 downto 0); variable k : integer := 2;
    variable up : std_logic_vector(0 to 3);
  begin
    wait for 1 ns;
    report "cat " & img(sh & sl & sw & sd) & " " & img(('Z' & sh) & (sl & 'X'));
    v := (sh, sl, sw, sd); report "pos " & img(v); v := (3 => sl, 1 => sh, others => sw); report "named " & img(v); v := (others => sh); report "others " & img(v);
    v := (2 downto 1 => sl, others => sd); report "range " & img(v); up := (0 => sh, 1 to 2 => sl, others => sw); report "up " & img(up);
    v := "HLW-"; w := v(1 downto 0) & v(3 downto 2); report "slices " & img(w); w(2 downto 1) := "HL"; report "sliceto " & img(w); w(k) := sw; report "index " & img(w); w(k downto k-1) := sd & sl; report "dyn " & img(w);
    r := (sh, "L-W"); report "rec " & img(r.a & r.b); r := (a => sl, b => (others => sh)); report "rec2 " & img(r.a & r.b); r.b(1) := sd; report "rec3 " & img(r.b); sr <= r; wait for 1 ns; report "srec " & img(sr.a & sr.b);
    a := ("HL", "W-", others => (others => sl)); report "arr " & img(a(0) & a(1) & a(2)); a(k)(1) := sh; report "arr2 " & img(a(k)); sa <= a; wait for 1 ns; report "sarr " & img(sa(0) & sa(1) & sa(k)); sa(1)(0) <= sh; wait for 1 ns; report "sarr2 " & img(sa(1));
    v := "HLW-"; u := unsigned(v); s := signed(v); report "conv " & imu(u) & ims(s) & img(std_logic_vector(u)) & " " & imu(unsigned(s));
    report "resu " & imu(resize(u, 7)) & " " & imu(resize(u, 2)); report "ress " & ims(resize(s, 7)) & " " & ims(resize(s, 2));
    s := "L-WH"; report "ress2 " & ims(resize(s, 7)) & " " & ims(resize(s, 3)); s := "-LHW"; report "ress3 " & ims(resize(s, 6)); s := "WLHW"; report "ress4 " & ims(resize(s, 6)); s := "ZLHW"; report "ress5 " & ims(resize(s, 6));
    u := "HLW-"; report "ucat " & imu(u(3 downto 2) & u(1 downto 0)) & imu('H' & u) & imu(u & 'L');
    report "shl " & imu(shift_left(u, 1)) & " " & imu(shift_right(u, 1)) & " " & imu(rotate_left(u, 1)) & " " & ims(shift_right(signed(v), 1)) & " " & ims(rotate_right(signed(v), 1));
    report "fun " & img(idv(v)) & img(mk2(sh, sl)) & img(agg(sw)) & img(agg(sh));
    report "port " & img(po) & " " & img(pj); report "gen " & img(g8);
    v8(k) <= sh; v8(7 downto 6) <= sl & sd; wait for 1 ns; report "sig " & img(v8); v8 <= (others => sl); wait for 1 ns; report "sigo " & img(v8); swp(v8(5 downto 2), "HLW-"); wait for 1 ns; report "proc " & img(v8);
    x := v8(3 downto 0) & "HLHL"; report "mix " & img(x); report "x01 " & img(to_X01(v));
    report "ops " & img(v and "1111") & img(v or "0000") & img(not v) & img(v xor "0000");
    report "qual " & img(std_logic_vector'(sh & sl)) & img(std_logic_vector'(sh, sl)); wait;
  end process;
end;`;

test('#11178 joined, sliced, indexed, in a record, an array, a port, a function, a procedure, a conversion: GHDL\'s values', () => {
  assert.deepEqual(run(PLACES), [
    'cat HLW- ZHLX',
    'pos HLW-',
    'named LWHW',
    'others HHHH',
    'range -LL-',
    'up HLLW',
    'slices W-HL',
    'sliceto WHLL',
    'index WWLL',
    'dyn W-LL',
    'rec HL-W',
    'rec2 LHHH',
    'rec3 H-H',
    'srec LH-H',
    'arr HLW-LL',
    'arr2 HL',
    'sarr HLW-HL',
    'sarr2 WH',
    'conv HLW-HLW-HLW- HLW-',
    'resu 000HLW- W-',
    'ress HHHHLW- H-',
    'ress2 LLLL-WH LWH',
    'ress3 ---LHW',
    'ress4 WWWLHW',
    'ress5 ZZZLHW',
    'ucat HLW-HHLW-HLW-L',
    'shl LW-0 0HLW LW-H HHLW -HLW',
    'fun HLW-HLWWWWHHHH',
    'port LW H-',
    'gen WHWHWHWH',
    'sig L-000H00',
    'sigo LLLLLLLL',
    'proc LLW-HLLL',
    'mix HLLLHLHL',
    'x01 10XX',
    'ops 10XX10XX01XX10XX',
    'qual HLHL',
  ]);
});

const SHIFTS = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is end;
architecture a of t is
  function img(v : unsigned) return string is variable r : string(1 to v'length); variable k : integer := 1; variable s : string(1 to 3);
  begin for i in v'range loop s := std_logic'image(v(i)); r(k) := s(2); k := k + 1; end loop; return r; end;
begin process
  type tab is array (natural range <>) of unsigned(4 downto 0);
  constant T1 : tab := ("HLW-1", "LH-WZ", "-10LH", "WHHL0", "01XZH"); variable u : unsigned(4 downto 0); begin
  for i in T1'range loop for k in 0 to 6 loop u := T1(i);
    report integer'image(i) & integer'image(k) & " " & img(shift_left(u,k)) & " " & img(shift_right(u,k)) & " " & img(rotate_left(u,k)) & " " & img(rotate_right(u,k)) & " " & img(unsigned(shift_right(signed(u),k))) & " " & img(unsigned(shift_left(signed(u),k))) & " " & img(u sll k) & " " & img(u srl k) & " " & img(u rol k) & " " & img(u ror k);
  end loop; end loop; wait; end process; end;`;

test('#11178 shifted and rotated, by numeric_std\'s functions and by the operators: GHDL\'s values', () => {
  assert.deepEqual(run(SHIFTS), [
    '00 HLW-1 HLW-1 HLW-1 HLW-1 HLW-1 HLW-1 HLW-1 HLW-1 HLW-1 HLW-1',
    '01 LW-10 0HLW- LW-1H 1HLW- HHLW- LW-10 LW-10 0HLW- LW-1H 1HLW-',
    '02 W-100 00HLW W-1HL -1HLW HHHLW W-100 W-100 00HLW W-1HL -1HLW',
    '03 -1000 000HL -1HLW W-1HL HHHHL -1000 -1000 000HL -1HLW W-1HL',
    '04 10000 0000H 1HLW- LW-1H HHHHH 10000 10000 0000H 1HLW- LW-1H',
    '05 00000 00000 HLW-1 HLW-1 HHHHH 00000 00000 00000 HLW-1 HLW-1',
    '06 00000 00000 LW-1H 1HLW- HHHHH 00000 00000 00000 LW-1H 1HLW-',
    '10 LH-WZ LH-WZ LH-WZ LH-WZ LH-WZ LH-WZ LH-WZ LH-WZ LH-WZ LH-WZ',
    '11 H-WZ0 0LH-W H-WZL ZLH-W LLH-W H-WZ0 H-WZ0 0LH-W H-WZL ZLH-W',
    '12 -WZ00 00LH- -WZLH WZLH- LLLH- -WZ00 -WZ00 00LH- -WZLH WZLH-',
    '13 WZ000 000LH WZLH- -WZLH LLLLH WZ000 WZ000 000LH WZLH- -WZLH',
    '14 Z0000 0000L ZLH-W H-WZL LLLLL Z0000 Z0000 0000L ZLH-W H-WZL',
    '15 00000 00000 LH-WZ LH-WZ LLLLL 00000 00000 00000 LH-WZ LH-WZ',
    '16 00000 00000 H-WZL ZLH-W LLLLL 00000 00000 00000 H-WZL ZLH-W',
    '20 -10LH -10LH -10LH -10LH -10LH -10LH -10LH -10LH -10LH -10LH',
    '21 10LH0 0-10L 10LH- H-10L --10L 10LH0 10LH0 0-10L 10LH- H-10L',
    '22 0LH00 00-10 0LH-1 LH-10 ---10 0LH00 0LH00 00-10 0LH-1 LH-10',
    '23 LH000 000-1 LH-10 0LH-1 ----1 LH000 LH000 000-1 LH-10 0LH-1',
    '24 H0000 0000- H-10L 10LH- ----- H0000 H0000 0000- H-10L 10LH-',
    '25 00000 00000 -10LH -10LH ----- 00000 00000 00000 -10LH -10LH',
    '26 00000 00000 10LH- H-10L ----- 00000 00000 00000 10LH- H-10L',
    '30 WHHL0 WHHL0 WHHL0 WHHL0 WHHL0 WHHL0 WHHL0 WHHL0 WHHL0 WHHL0',
    '31 HHL00 0WHHL HHL0W 0WHHL WWHHL HHL00 HHL00 0WHHL HHL0W 0WHHL',
    '32 HL000 00WHH HL0WH L0WHH WWWHH HL000 HL000 00WHH HL0WH L0WHH',
    '33 L0000 000WH L0WHH HL0WH WWWWH L0000 L0000 000WH L0WHH HL0WH',
    '34 00000 0000W 0WHHL HHL0W WWWWW 00000 00000 0000W 0WHHL HHL0W',
    '35 00000 00000 WHHL0 WHHL0 WWWWW 00000 00000 00000 WHHL0 WHHL0',
    '36 00000 00000 HHL0W 0WHHL WWWWW 00000 00000 00000 HHL0W 0WHHL',
    '40 01XZH 01XZH 01XZH 01XZH 01XZH 01XZH 01XZH 01XZH 01XZH 01XZH',
    '41 1XZH0 001XZ 1XZH0 H01XZ 001XZ 1XZH0 1XZH0 001XZ 1XZH0 H01XZ',
    '42 XZH00 0001X XZH01 ZH01X 0001X XZH00 XZH00 0001X XZH01 ZH01X',
    '43 ZH000 00001 ZH01X XZH01 00001 ZH000 ZH000 00001 ZH01X XZH01',
    '44 H0000 00000 H01XZ 1XZH0 00000 H0000 H0000 00000 H01XZ 1XZH0',
    '45 00000 00000 01XZH 01XZH 00000 00000 00000 00000 01XZH 01XZH',
    '46 00000 00000 1XZH0 H01XZ 00000 00000 00000 00000 1XZH0 H01XZ',
  ]);
});

test('#11178 Verilog\'s concatenation and replication of a net pulled up drive as before', () => {
  const lib = compile([{ path: 'h.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity h is port (o : out std_logic_vector(1 downto 0)); end; architecture a of h is begin o <= "HL"; end;` },
  { path: 't.v', lang: 'verilog', text: `module t; wire [1:0] a; h u(a); wire [1:0] c, r, s; reg [1:0] e = 2'b01, q;
  assign c = {a[1], a[0]}; assign c = e; assign r = {2{a[1]}}; assign r = 2'b00; assign s = a >> 1; assign s = 2'b11;
  initial #1 begin q = {a[1], a[0]}; $display("%b %b %b %b", c, r, s, q); $display("%b %b", q === 2'b10, {a} == 2'b10); end endmodule` }]);
  const design = elaborate(lib, 't'), sim = new Simulator(design);
  sim.run(1e4);
  assert.deepEqual([lib.errors, design.diags, sim.log.map((l) => l.text)], [[], [], ['xx xx x1 10', '1 1']]);
});

test('#11178 the synthesis: H and L in a constant are 1 and 0, no warning', () => {
  const text = (k) => {
    const r = flowFrontEnd([{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity top is port (a : in std_logic; y : out std_logic_vector(3 downto 0); z : out std_logic_vector(7 downto 0)); end;
architecture r of top is begin
  y <= '${k[0]}' & "${k}" when a = '1' else ('${k[0]}', '${k[1]}', others => '${k[2]}'); z <= std_logic_vector(resize(signed'("${k}"), 8));
end;` }], 'top');
    assert.deepEqual([r.errors, r.warnings ?? []], [[], []]);
    return r.input().text;
  };
  assert.equal(text('LHH'), text('011'));
  assert.equal(text('HLH'), text('101'));
});
