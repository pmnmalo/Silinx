// A process that waits for a part of a signal (#11318): a record's field, an array's element, a slice, a memory's word, a packed
// struct's member. It runs when that part changes, not when another does (IEEE 1076-1993 8.1, IEEE 1800-2017 9.4.2). The times
// are GHDL 6.1.0's; the counts, Icarus Verilog 13.0's, and one more: Silinx runs an always @(signals) once at the start.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const CLAUSES = {
  field: ['process (s.c) begin', '0 2 6 10'], element: ['process (m(1)) begin', '0 2 6 10'], bit: ['process (v(1)) begin', '0 2 6 10'],
  'an element\'s field, and a field that is a record': ['process (ra(2).c, b.r) begin', '0 2 6 10'], 'a bit of a field': ['process (b.v(1)) begin', '0 2 6 10'],
  'wait on a field': ['process begin wait on s.c;', '2 6 10'], 'wait on a slice': ['process begin wait on v(1 downto 1);', '2 6 10'],
  'wait on a field, both of its bits': ['process begin wait on b.v;', '1 2 3 5 6 7 9 10 11'],
  'wait until a field': ['process begin wait until s.c = \'1\';', '2 10'], 'wait until a bit': ['process begin wait until v(1) = \'1\';', '2 10'],
  'wait until, two parts': ['process begin wait until s.c = \'1\' and m(1) = \'1\';', '2 10'], 'wait until, by a function': ['process begin wait until f(s.c) = \'1\';', '2 10'],
  'all of it': ['process (s) begin', '0 1 2 3 5 6 7 9 10 11'],
};
test('#11318 VHDL: a sensitivity list, wait on and wait until, of a part of a signal; no warning', () => {
  for (const [name, [head, times]] of Object.entries(CLAUSES)) {
    assert.deepEqual(outW(`library ieee; use ieee.std_logic_1164.all;
entity tb is end; architecture a of tb is
  type r_t is record c, d : std_logic; end record; type m_t is array (0 to 1) of std_logic; type ra_t is array (1 to 2) of r_t;
  type big_t is record v : std_logic_vector(1 downto 0); n : integer; r : r_t; end record;
  signal s : r_t := ('0', '0'); signal m : m_t := ('0', '0'); signal v : std_logic_vector(1 downto 0) := "00";
  signal ra : ra_t := (others => ('0', '0')); signal b : big_t := ("00", 0, ('0', '0'));
  function f(x : std_logic) return std_logic is begin return x; end;
begin
  process begin
    for i in 1 to 6 loop
      wait for 1 ns; s.d <= not s.d; m(0) <= not m(0); v(0) <= not v(0); ra(1).c <= not ra(1).c; b.n <= i; b.v(0) <= not b.v(0);
      wait for 1 ns;
      if i mod 2 = 1 then s.c <= not s.c; m(1) <= not m(1); v(1) <= not v(1); ra(2).c <= not ra(2).c; b.v(1) <= not b.v(1); b.r.d <= not b.r.d; end if;
    end loop;
    wait;
  end process;
  ${head} report integer'image(now / 1 ns); end process;
end;`, [], 'tb', { until: 30000 }), times.split(' '), name);
  }
});

// what each concurrent statement says and when, s.d, v(0) and m(0) changing at 1, 3, 5… ns, s.c, v(1) and m(1) at 2 and 6 ns
test('#11318 VHDL: a concurrent assertion and a concurrent procedure call, of a part of a signal; no warning', () => {
  for (const [statement, times] of [
    ['lg(s.c);', '0 2 6'], ['lg(v(1));', '0 2 6'], ['lg(m(1));', '0 2 6'], ['ls(s.c);', '0 2 6'], ['ls(m(1));', '0 2 6'], ['lr(s);', '0 1 2 3 5 6 7'], ['lg(v(k));', '0 1 2 3 5 6 7'],
    ["assert s.c = '0' report integer'image(now / 1 ns) severity note;", '2'], ["assert f(m(1)) = '0' report integer'image(now / 1 ns) severity note;", '2'], ["assert s.c = s.c and s.d = 'Z' report integer'image(now / 1 ns) severity note;", '0 1 2 3 5 6 7'],
  ]) {
    assert.deepEqual(outW(`library ieee; use ieee.std_logic_1164.all;
entity tb is end; architecture a of tb is
  type r_t is record c, d : std_logic; end record; type m_t is array (0 to 1) of std_logic;
  signal s : r_t := ('0', '0'); signal m : m_t := ('0', '0'); signal v : std_logic_vector(1 downto 0) := "00"; signal k : integer range 0 to 1 := 1;
  function f(x : std_logic) return std_logic is begin return x; end;
  procedure lg(x : std_logic) is begin report integer'image(now / 1 ns); end;
  procedure ls(signal x : in std_logic) is begin report integer'image(now / 1 ns); end;
  procedure lr(signal x : in r_t) is begin report integer'image(now / 1 ns); end;
begin
  process begin
    for i in 1 to 4 loop
      wait for 1 ns; s.d <= not s.d; m(0) <= not m(0); v(0) <= not v(0);
      wait for 1 ns; if i mod 2 = 1 then s.c <= not s.c; m(1) <= not m(1); v(1) <= not v(1); end if;
    end loop;
    wait;
  end process;
  ${statement}
end;`, [], 'tb', { until: 30000 }), times.split(' '), statement);
  }
});

test('#11318 Verilog: a part select, a memory\'s word, a packed struct\'s member, an unpacked one\'s, two parts in a list', () => {
  const src = (lists) => `module tb; reg [7:0] v; reg [7:0] m [0:1]; typedef struct packed { logic [3:0] a; logic [3:0] b; } s_t; s_t s; typedef struct { logic [3:0] a; logic [3:0] b; } u_t; u_t u; function f(input [1:0] x); f = ^x; endfunction
${lists.map((l, i) => `integer n${i} = 0; always @(${l}) n${i} = n${i} + 1;`).join('\n')}
initial begin #1 m[0] = 0; m[1] = 0; s = 0; u.a = 0; u.b = 0; #1 v = 1; #1 v = 2; #1 v = 4; #1 v = 5; #1 m[0] = 3; #1 m[1] = 3; #1 s.b = 1; u.b = 1; #1 s.a = 1; u.a = 1; #1 v = 8'h22; #1 v = 8'h21;
#1 $display("${lists.map(() => '%0d').join(' ')}", ${lists.map((l, i) => `n${i}`).join(', ')}); end endmodule`;
  assert.deepEqual(outW(src(['v[3:2]', 'm[1]', 's.a', 'v[0]', 'v[7:4], s.b', 'u.a', 'm[0] or v[3:2]', 'v[2+:2]', 'v[3-:2]', 'm[1][0+:2]', 'f(v[3:2])', 'f(v[2+:2]) or m[1][1-:2]'])), ['4 3 3 6 5 3 6 4 4 3 4 6']);
});

test('#11318 a memory written word by word: the process of one word runs for its writes, a new value or not', () => {
  assert.deepEqual(outW(`module tb; reg [7:0] m [0:255]; integer i, n = 0, all = 0; always @(m[7]) n = n + 1; always @(posedge m[9][0]) all = all + 1;
initial begin for (i = 0; i < 256; i = i + 1) #1 m[i] = i; #1 m[7] = 7; #1 m[7] <= 8; m[8] <= 7; #1 $display("%0d", n); end endmodule`,
  ['1: edge on a complex expression: treated as any change']), ['3']);
});
