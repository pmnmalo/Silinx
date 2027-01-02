// Copyright 2026 Pedro Maló. SPDX-License-Identifier: AGPL-3.0-only
// VHDL-2008's numeric_std_unsigned (#12267): a std_logic_vector is a number to its operators. The values are GHDL's (--std=08).
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { diffSynth } from './diff-synth.js';

const PACKAGES = ['ieee.numeric_std_unsigned.all', 'ieee.numeric_std_unsigned.all, ieee.numeric_std.all'];
const said = (uses, e) => {
  const r = simulate([{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: `library ieee; use ieee.std_logic_1164.all; use ${uses};
entity t is end; architecture r of t is begin process
  variable a : std_logic_vector(1 downto 0) := "10"; variable b : std_logic_vector(3 downto 0) := "0111"; variable d : std_logic_vector(3 downto 0) := "0010";
  variable x : std_logic_vector(3 downto 0) := "0X10"; variable bv : bit_vector(1 downto 0) := "10"; variable bw : bit_vector(3 downto 0) := "0010"; variable n : integer := 2;
begin report ${e}; wait; end process; end;
` }], 't', { until: 10 });
  return r.sim?.log.map(m => m.text) ?? r.errors.map(m => m.message);
};
const bool = e => `boolean'image(${e})`, bits = e => `to_string(${e})`;

test('#12267 = and /= of two lengths compare the numbers; a literal, a slice and a sum too', () => {
  for (const uses of PACKAGES) for (const [e, value] of Object.entries({
    'a = d': 'true', 'a /= d': 'false', 'd = a': 'true', 'a = b': 'false', 'a = "0010"': 'true', '"10" = d': 'true', 'b(n downto 0) = b': 'true', 'd(n downto 0) /= a': 'false',
    'a + 0 = d': 'true', '(not a) = "0001"': 'true', 'a = 2': 'true', 'd = 18': 'false', 'd = x': 'false', 'x = x': 'false', 'x /= x': 'true', 'a < b': 'true', 'b < a': 'false',
  })) assert.deepEqual(said(uses, bool(e)), [value], `${uses}: ${e}`);
});

test('#12267 minimum and maximum of two lengths, and a division by an integer that does not fit', () => {
  for (const uses of PACKAGES) for (const [e, value] of Object.entries({
    'minimum(a, b)': '0010', 'maximum(a, b)': '0111', 'minimum(b, a)': '0010', 'maximum(a, d)': '0010', 'maximum(b, 2)': '0111', 'minimum(20, b)': '0100',
    '20 / b': '0010', 'b / 20': '0000', 'b mod 20': '0111', 'a + b': '1001', 'b + 1': '1000', 'a * b': '001110',
  })) assert.deepEqual(said(uses, bits(e)), [value], `${uses}: ${e}`);
});

test('#12267 a bit_vector is no number to it, nor to std_logic_unsigned: two lengths are never equal', () => {
  for (const uses of [...PACKAGES, 'ieee.std_logic_unsigned.all']) {
    assert.deepEqual(said(uses, bool('bv = bw')), ['false'], uses);
    assert.deepEqual(said(uses, bool('bv /= bw')), ['true'], uses);
    // (a slice whose length is known at run time only)
    for (const [e, value] of [['bw(n downto 0) = bw', 'false'], ['bw(n downto 0) /= bw', 'true'], ['bw = bw(n downto 0)', 'false'], ['bw(n + 1 downto 0) = bw', 'true'], ['bw(n - 1 downto 0) = bv', 'true']])
      assert.deepEqual(said(uses, bool(e)), [value], `${uses}: ${e}`);
  }
});

test('#12267 shl is std_logic_unsigned\'s, not numeric_std_unsigned\'s; with no package two lengths are never equal', () => {
  assert.deepEqual(said(PACKAGES[0], bits('shl(b, a)')), ["'shl' is not declared"]);
  assert.deepEqual(said('ieee.numeric_std.all', bool('a = d')), ['false']);
});

test('#12267 the circuit is the simulation\'s, no warnings', { timeout: 120000 }, async () => {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std_unsigned.all;
entity t is port (clk : in std_logic; a : in std_logic_vector(1 downto 0); b : in std_logic_vector(3 downto 0); y : out std_logic_vector(5 downto 0)); end;
architecture r of t is begin
  y(0) <= '1' when a = b else '0'; y(1) <= '1' when b /= a else '0'; y(5 downto 2) <= maximum(a, b);
end;
`;
  const r = await diffSynth({ name: 't', sources: [{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text }], top: 't', sim: { cycles: 80 }, seed: 5 });
  assert.deepEqual([r.status, r.reason ?? null, r.warnings], ['pass', null, []]);
});
