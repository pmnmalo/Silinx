// VHDL's < <= > >= of two arrays of a type the design declares (#11321, IEEE 1076-1993 7.2.2): the first elements that differ, from the
// left, in the order of their type; a shorter array first. The values are GHDL 6.1.0's. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';

const bench = (cond) => `library ieee; use ieee.std_logic_1164.all;
entity tb is end; architecture a of tb is
 type m_t is array (0 to 2) of std_logic; type d_t is array (2 downto 0) of std_logic; type u_t is array (natural range <>) of std_logic; type i_t is array (0 to 1) of integer;
 type e_t is (p, q, r); type et_t is array (0 to 1) of e_t; type s_t is array (0 to 1) of std_logic_vector(1 downto 0); type b_t is array (0 to 2) of bit; type ch_t is array (0 to 1) of character;
 type bo_t is array (0 to 1) of boolean; type rec_t is record x : integer; end record; type ra_t is array (0 to 1) of rec_t;
 signal m, m2 : m_t := ('0', '1', '1'); signal d : d_t := ('0', '1', '1'); signal d2 : d_t := ('1', '0', '0'); signal u : u_t(4 to 5) := ('1', '0'); signal i1 : i_t := (3, 4); signal i2 : i_t := (3, -4);
 signal e1 : et_t := (p, r); signal e2 : et_t := (q, p); signal b1, b2 : b_t := ('1', '0', '0'); signal c1 : ch_t := ('a', 'B'); signal c2 : ch_t := ('a', 'b');
 signal t1 : bo_t := (false, true); signal t2 : bo_t := (true, false); signal s1 : s_t := ("01", "10"); signal x1 : ra_t := (others => (x => 1));
begin process begin wait for 1 ns; report boolean'image(${cond}); wait; end process; end;`;

test('#11321 the order of two arrays: std_logic, bit, integer, character, boolean and enumeration elements; no warning', () => {
  const TRUE = ['m <= m2', 'm >= m2', 'm < "1"', 'm < "0111"', 'm > "01"', '"01" < m', 'd < d2', 'd2 >= d', 'i1 > i2', 'i2 < i1', 'e1 < e2', 'b1 >= b2', 'c1 < c2', 't1 < t2', 'm < "0Z1"', 'm < "01H"', 'u(4 to 4) < u'];
  const FALSE = ['m < m2', 'm > m2', 'm < "000"', 'i1 < i2', 'e2 <= e1', 'b1 < b2', 'd > d2'];
  for (const c of TRUE) assert.deepEqual(outW(bench(c)), ['true'], c);
  for (const c of FALSE) assert.deepEqual(outW(bench(c)), ['false'], c);
});

test('#11321 arrays whose elements have no order, or are not of one type: an error at Check Syntax, not during the run', () => {
  for (const [c, o] of [['s1 < s1', '<'], ['x1 >= x1', '>='], ['m > i1', '>']]) {
    assert.deepEqual(diags(bench(c)).map((x) => `${x.severity}: ${x.message}`), [`error: operator '${o}' is not defined for these arrays: their elements are not of one discrete type`], c);
  }
});
