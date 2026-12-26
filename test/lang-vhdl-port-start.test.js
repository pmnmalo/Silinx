// VHDL: a signal connected to an output port starts at the port's value, 'U' for one with no default, whatever the signal's
// own initial value (IEEE 1076-1993 12.6.2 and 12.6.4, #11113): a missing reset is seen. The synthesis takes the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { out, outW } from './lang-util.js';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { diffCycles } from './compiled-diff.js';

const L = 'library ieee; use ieee.std_logic_1164.all;\n';
const ff = (name, init = '', type = 'std_logic') => `${L}entity ${name} is port (c : in std_logic; d : in ${type}; q : out ${type}${init && ` := ${init}`}); end;
architecture a of ${name} is begin process (c) begin if rising_edge(c) then q <= d; end if; end process; end;\n`;
const tb = (decls, insts, show, before = '') => `${before}${L}entity tb is end;
architecture sim of tb is signal c : std_logic := '0'; ${decls} begin ${insts}
  process begin report ${show}; wait for 1 ns; report ${show}; c <= '1'; wait for 1 ns; report ${show}; wait; end process;
end;`;

test('#11113 the issue\'s case: a flip-flop with no initial value is unknown until its clock, the signal it drives given one or not', () => {
  assert.deepEqual(outW(tb(`signal d : std_logic := '0'; signal q : std_logic := '1'; signal p : std_logic;`, 'u : entity work.ff port map (c, d, q); v : entity work.ff port map (c, d, p);',
    `to_string(q) & " " & to_string(p) & " " & boolean'image(q = '1')`, ff('ff'))), ['X X false', 'X X false', '0 0 false']);
});

test('#11113 the port\'s default is the start; of a port of a port, the innermost\'s; a bit of a vector, its own bit alone', () => {
  const mid = `${L}entity mid is port (c, d : in std_logic; q : out std_logic := '1'); end;\narchitecture a of mid is begin u : entity work.ff port map (c, d, q); end;\n`;
  assert.deepEqual(outW(tb(`signal d : std_logic := '1'; signal q, r : std_logic := '1'; signal v : std_logic_vector(1 downto 0) := "10";`,
    'u : entity work.f0 port map (c, d, q); m : entity work.mid port map (c, d, r); w : entity work.ff port map (c, d, v(0));', 'to_string(q) & " " & to_string(r) & " " & to_string(v)',
    ff('ff') + ff('f0', "'0'") + mid)), ['0 X 1X', '0 X 1X', '1 1 11']);
});

test('#11113 a vector, an integer (its type\'s first value) and an input, whose signal keeps its own', () => {
  assert.deepEqual(out(tb(`signal d, v : std_logic_vector(1 downto 0) := "10"; signal i, n : integer range 3 to 9 := 7;`,
    'u : entity work.fv port map (c, d, v); w : entity work.fi port map (c, i, n);', `to_string(d) & " " & to_string(v) & " " & integer'image(i) & " " & integer'image(n)`,
    ff('fv', '', 'std_logic_vector(1 downto 0)') + ff('fi', '', 'integer range 3 to 9'))), ['10 XX 7 3', '10 XX 7 3', '10 10 7 7']);
});

const TOP = `${ff('ff')}${ff('f0', "'0'")}${L}entity top is port (c, d : in std_logic; y : out std_logic_vector(1 downto 0)); end;
architecture a of top is signal q, r : std_logic := '1'; begin u : entity work.ff port map (c, d, q); v : entity work.f0 port map (c, q, r); y <= r & q; end;`;

test('#11113 the synthesis: the register starts at its port\'s value too, none for a port with none; the netlist does what the source does', async () => {
  const { text } = await synthesisInput(elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: TOP }]), 'top'));
  assert.match(text, /logic \[0:0\] q;/);
  assert.match(text, /logic \[0:0\] r = 1'h0;/);
  const r = await diffCycles([{ path: 't.vhd', lang: 'vhdl', text: TOP }], 'top', { cycles: 40, clock: 'c', inputs: k => ({ d: BigInt((k * 7 >> 2) & 1) }) });
  assert.deepEqual(r.mismatches, []);
  assert.ok(r.bits >= 78, `${r.bits} bits compared`);
});
