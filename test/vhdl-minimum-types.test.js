// VHDL-2008's minimum and maximum of two values of a scalar type, and of an array of one, beside those that numeric_std, numeric_bit and
// numeric_std_unsigned declare (#12256): no error in Check Syntax, the value simulated; a wrong argument said as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hdlCheck } from '../core/hdl-check.js';
import { simulate } from '../core/compile.js';
import { diffSynth } from './diff-synth.js';

const USES = { numeric_std: 'use ieee.numeric_std.all;', numeric_bit: 'use ieee.numeric_bit.all;', numeric_std_unsigned: 'use ieee.numeric_std_unsigned.all;', 'no package': '' };
const source = (uses, decl, type, e) => ({ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: `library ieee; use ieee.std_logic_1164.all; ${uses}
entity t is port (a, b : in std_logic_vector(3 downto 0); y : out ${type}); end;
architecture r of t is ${decl} begin y <= ${e}; end;
` });
const errors = (...of) => { const s = source(...of); return hdlCheck({ path: s.path, sources: [s], top: 't' }).diags.filter(d => d.severity === 'error').map(d => d.message); };

// the declarations, the type of y, the expression
const RIGHT = [
  ['', 'integer', 'minimum(4, 3)'], ['', 'integer', 'maximum(l => 4, r => 3)'], ['constant n : integer := 5; signal m : natural := 2;', 'integer', 'minimum(n, minimum(m, 3)) + 1'],
  ['', 'integer', "maximum(a'length, 3)"], ['signal v : std_logic_vector(maximum(3, 2) downto 0);', 'std_logic_vector(3 downto 0)', 'v'],
  ['type st is (i, j); signal s, u : st;', 'boolean', 'minimum(s, u) = i'], ['type my is range 0 to 9; signal m : my;', 'boolean', 'minimum(m, 3) = 2'],
  ['', 'real', 'maximum(1.0, 2.5)'], ['signal d : time;', 'boolean', 'maximum(d, 3 ns) > 1 ns'], ['', 'std_logic', "minimum(a(0), '1')"],
  ['', 'std_logic_vector(3 downto 0)', 'minimum(a, b)'],
  ['constant maximum : integer := 7;', 'integer', 'maximum'],
  ['function minimum(l, r : integer) return integer is begin return l; end;', 'integer', 'minimum(4, 3)'],
];
for (const [name, uses] of Object.entries(USES)) test(`#12256 minimum and maximum of a type's own values, with ${name}: no error`, () => {
  for (const [decl, type, e] of RIGHT) assert.deepEqual(errors(uses, decl, type, e), [], e);
});

test('#12256 a wrong argument, or a result of another type, is said still', () => {
  const U = 'signal u : unsigned(3 downto 0);', TAKES = 'minimum takes an unsigned or signed or integer here, and';
  for (const [decl, type, e, said] of [
    [U, 'integer', 'minimum(u, 3)', 'y is an integer, and minimum(u, 3) is an unsigned: write to_integer(minimum(u, 3)).'],
    ['', 'integer', 'minimum(a, 3)', `${TAKES} a is a std_logic_vector: write unsigned(a).`],
    ['', 'integer', 'minimum(4, true)', `${TAKES} true is a boolean: convert it.`],
    ['', 'std_logic', 'minimum(4, 3)', "y is a std_logic, and minimum(4, 3) is an integer: write '0' or '1', with the quotes."]]) assert.deepEqual(errors(USES.numeric_std, decl, type, e), [said], e);
});

test('#12256 the values, simulated and synthesized, no warnings', { timeout: 120000 }, async () => {
  const r = await diffSynth({ name: 't', sources: [source(USES.numeric_std, '', 'std_logic_vector(3 downto 0)',
    'std_logic_vector(to_unsigned(minimum(to_integer(unsigned(a)), maximum(4, 3)), 4) xor maximum(unsigned(b), 3))')], top: 't', sim: { cycles: 60 }, seed: 2 });
  assert.deepEqual([r.status, r.reason ?? null, r.warnings], ['pass', null, []]);
});

// #12262: vectors of two lengths. The values are GHDL's (--std=08), a = "10", b = "0111", c = "01".
const said = (type, e) => simulate([{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is end; architecture r of t is begin process variable a : ${type}(1 downto 0) := "10"; variable b : ${type}(3 downto 0) := "0111"; variable c : ${type}(1 downto 0) := "01"; variable n : integer := 2;
begin report to_string(${e}); wait; end process; end;
` }], 't', { until: 10 });
test('#12262 unsigned and signed of two lengths: as long as the longer, the value GHDL\'s', () => {
  for (const [type, values] of Object.entries({
    unsigned: { 'minimum(a, b)': '0010', 'minimum(b, a)': '0010', 'maximum(a, b)': '0111', 'maximum(b, a)': '0111', 'minimum(c, b)': '0001', 'maximum(c, b)': '0111',
      'minimum(2, b)': '0010', 'maximum(2, b)': '0111', 'minimum(a, 3)': '10', 'maximum(a, 3)': '11', 'maximum(a, c)': '10',
      'maximum(20, b)': '0111', 'minimum(b, 20)': '0100', 'minimum(17, b)': '0001', 'maximum(9, b)': '1001',   // (20 and 17 cut to four bits first)
      'resize(maximum(a, b(n downto 0)), 6)': '000111', 'resize(c(0 downto 0) & maximum(a, b(n downto 0)), 6)': '001111', 'resize(maximum(b(n downto 0), 12), 6)': '000111' },
    signed: { 'minimum(a, b)': '1110', 'minimum(b, a)': '1110', 'maximum(a, b)': '0111', 'minimum(c, b)': '0001', 'minimum(2, b)': '0010', 'minimum(a, c)': '10',
      'minimum(9, b)': '1001', 'maximum(-3, a)': '01', 'resize(minimum(a, b(n downto 0)), 6)': '111110', 'resize(c(0 downto 0) & minimum(b(n downto 0), a), 6)': '111110' },
    std_logic_vector: { 'minimum(a, c)': '01', 'maximum(a, c)': '10', 'maximum(a, "11")': '11', 'minimum("00", a)': '00' },
  })) for (const [e, value] of Object.entries(values)) {
    const r = said(type, e);
    assert.deepEqual(r.sim?.log.map(x => x.text) ?? r.errors, [value], `${type} ${e}`);
  }
});

test('#12262 std_logic_vector and bit_vector of two lengths: an error that says why, a literal too', () => {
  const why = (name, l, r) => `'${name}' of vectors of different lengths, ${l} and ${r}, is not supported; give both the same length`;
  for (const type of ['std_logic_vector', 'bit_vector']) for (const [e, name, l, r] of [['minimum(a, b)', 'minimum', 2, 4], ['maximum(b, a)', 'maximum', 4, 2], ['maximum(a, "0111")', 'maximum', 2, 4]])
    assert.deepEqual(said(type, e).errors.map(x => x.message ?? x), [why(name, l, r)], `${type} ${e}`);
  assert.deepEqual(said('std_logic_vector', 'maximum(a, b(n downto 0))').errors.map(x => x.message ?? x),
    ["'maximum' of a slice whose length is known at run time only is not supported (give the slice bounds a constant apart)"]);
});

test('#12262 the circuit of two lengths is the simulation\'s, no warnings', { timeout: 120000 }, async () => {
  for (const type of ['unsigned', 'signed']) {
    const r = await diffSynth({ name: 't', sources: [source(USES.numeric_std, '', 'std_logic_vector(3 downto 0)', `std_logic_vector(minimum(${type}(a(1 downto 0)), ${type}(b)) xor maximum(2, ${type}(a)))`)],
      top: 't', sim: { cycles: 80 }, seed: 4 });
    assert.deepEqual([r.status, r.reason ?? null, r.warnings], ['pass', null, []], type);
  }
});
