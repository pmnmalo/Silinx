// VHDL's shared variables that several processes write (#11513): one has no drivers, the last value written stays (IEEE 1076-1993,
// 4.3.1), whole, by an element, a field or a slice, in the process or by a procedure. The values are GHDL 6.1.0's
// (--std=93), but t's and tm's: written by two processes at one time, they keep the last to run, here the second in the text; GHDL runs
// the first one last (1001 1111,0110), an order that VHDL leaves open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { outW } from './lang-util.js';

const SOURCE = `library ieee; use ieee.std_logic_1164.all;
package p is
  type rec_t is record a : std_logic; d : std_logic_vector(3 downto 0); end record;
  type mem_t is array (0 to 1) of std_logic_vector(3 downto 0);
  type recs_t is array (0 to 1) of rec_t;
  function s(v : std_logic_vector) return string; function s(r : rec_t) return string; function s(m : mem_t) return string;
  shared variable pv : std_logic_vector(3 downto 0) := "0000"; shared variable pm : mem_t := (others => "0000");
end;
package body p is
  function s(v : std_logic_vector) return string is variable r : string(1 to v'length); variable j : integer := 1;
    begin for i in v'range loop r(j) := std_logic'image(v(i))(2); j := j + 1; end loop; return r; end;
  function s(r : rec_t) return string is begin return std_logic'image(r.a)(2) & "." & s(r.d); end;
  function s(m : mem_t) return string is begin return s(m(0)) & "," & s(m(1)); end;
end;
library ieee; use ieee.std_logic_1164.all; use work.p.all;
entity tb is end;
architecture a of tb is
  shared variable v : std_logic_vector(3 downto 0) := "0000"; shared variable b : std_logic := '0'; shared variable n : integer := 0;
  shared variable m : mem_t := (others => "0000"); shared variable r : rec_t := ('0', "0000"); shared variable q : recs_t := (others => ('0', "0000"));
  shared variable t : std_logic_vector(3 downto 0) := "0000"; shared variable tm : mem_t := (others => "0000");
  signal k : integer range 0 to 1 := 0; signal w : std_logic_vector(3 downto 0); signal wm : mem_t;
  procedure put(variable x : out std_logic_vector(3 downto 0); d : std_logic_vector(3 downto 0)) is begin x := d; end;
  procedure own(i : integer; d : std_logic_vector(3 downto 0)) is begin m(i) := d; v := d; r.d := d; end;
  procedure both(variable x : inout mem_t; d : std_logic_vector(3 downto 0)) is begin x(1) := d; x(0)(0) := '1'; end;
  impure function all_of return string is begin return s(v) & std_logic'image(b)(2) & integer'image(n) & " " & s(m) & " " & s(r) & " " & s(q(0)) & "," & s(q(1)) & " " & s(pv) & " " & s(pm); end;
begin
  process begin
    wait for 1 ns; v := "1100"; b := '1'; n := 3; m := ("1100", "0011"); r := ('1', "1100"); q := (('1', "1111"), ('0', "0101")); pv := "1001"; pm(0) := "1111";
    wait for 2 ns; v(3 downto 2) := "01"; m(k) := "0110"; r.d(1 downto 0) := "11"; q(k).d := "0000";
    wait for 2 ns; put(v, "1111"); put(m(0), "1010"); put(r.d, "0001"); own(1, "1001");
    wait for 2 ns; both(m, "1110");
    wait for 2 ns; k <= 1; wait for 0 ns; m(0) := "0000"; v := "0000"; r.a := '0'; wait;
  end process;
  process begin
    wait for 2 ns; v := "0011"; b := '0'; n := n + 1; m := ("0000", "1111"); r := ('0', "0011"); q(1) := ('1', "1010"); pv(0) := '0'; pm(0) := "0101";
    wait for 2 ns; v(0) := '0'; m(k)(3 downto 2) := "10"; m(1)(k) := '0'; r.a := '1'; q(1 - k).d(3) := '0';
    wait for 2 ns; put(v, "0101"); put(m(0), "0101"); put(r.d, "1000"); own(0, "0010");
    wait for 2 ns; both(m, "0111");
    wait for 1 ns; wait for 0 ns; wait for 0 ns; m(0) := "1111"; v(1) := '1'; r.a := '1'; wait;
  end process;
  process begin w <= "1Z10"; wm <= ("1100", "ZZZZ"); wait for 1 ns; t := "0001"; tm(1) := "0110"; t(3) := '1'; wait; end process;
  process begin w <= "0Z1Z"; wm <= ("1010", "0110"); wait for 1 ns; t(1) := '1'; tm(1)(0) := '1'; tm(0) := "1111"; wait; end process;
  process begin wait for 1500 ps; for i in 0 to 8 loop report all_of; wait for 1 ns; end loop; report s(t) & " " & s(tm) & " " & s(w) & " " & s(wm); wait; end process;
end;
`;

test('#11513 a shared variable that two processes write keeps the last value: a bit, a vector, an array, a record, an array of records, a package\'s; signals beside are resolved', () => {
  assert.deepEqual(outW(SOURCE), [
    '110013 1100,0011 1.1100 1.1111,0.0101 1001 1111,0000',
    '001104 0000,1111 0.0011 1.1111,1.1010 1000 0101,0000',
    '011104 0110,1111 0.0011 1.0000,1.1010 1000 0101,0000',
    '011004 1010,1110 1.0011 1.0000,1.0010 1000 0101,0000',
    '100104 1010,1001 1.1001 1.0000,1.0010 1000 0101,0000',
    '001004 0010,1001 1.0010 1.0000,1.0010 1000 0101,0000',
    '001004 0011,1110 1.0010 1.0000,1.0010 1000 0101,0000',
    '001004 0011,0111 1.0010 1.0000,1.0010 1000 0101,0000',
    '001004 1111,0111 1.0010 1.0000,1.0010 1000 0101,0000',
    '1011 1111,0111 XZ10 1XX0,0110']);
});

test('#11513 a shared variable has no drivers kept, a signal of the same type that two processes drive has', () => {
  const d = elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: SOURCE }]), 'tb');
  assert.deepEqual(d.diags, []);
  new Simulator(d);
  const kept = name => { const s = d.signals.find(x => x.name === name); return !!(s.res || s.parts); };
  assert.deepEqual(['v', 'b', 'm', 'r', 'q', 'w', 'wm'].map(kept), [false, false, false, false, false, true, true]);
});
