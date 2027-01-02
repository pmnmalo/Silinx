// VHDL-2008's minimum and maximum of two values of a scalar type, and of an array of one, beside those that numeric_std, numeric_bit and
// numeric_std_unsigned declare (#12256): no error in Check Syntax, the value simulated; a wrong argument said as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hdlCheck } from '../core/hdl-check.js';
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
