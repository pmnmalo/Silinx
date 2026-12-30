// VHDL: a signal, a variable or a port of the type bit or bit_vector with no initial value starts at '0', its type's first value (IEEE
// 1076-1993 4.3.1, #10775), in the simulation; the synthesis gives it no power-up value. The values are GHDL 6.1.0's (--std=93).
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { design, synthesizeOpen } from './synth-open-lib.mjs';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const E = `entity e is port (c : in bit; o : out bit; ov : out bit_vector(1 downto 0); io : inout bit; b : buffer bit); end;
architecture a of e is begin process (c) begin if c'event and c = '1' then o <= '1'; ov <= "11"; io <= '1'; b <= '1'; end if; end process; end;\n`;

test('#10775 the issue\'s case: its assertions hold, no message', () => {
  assert.deepEqual(outW(`entity tb is end; architecture s of tb is signal a : bit; signal v : bit_vector(3 downto 0); begin
process begin wait for 1 ns; assert a = '0' report "bit" severity error; assert v = "0000" report "bit_vector" severity error; wait; end process; end;`), []);
});

test('#10775 signals, subtypes, a record\'s fields, an array\'s elements, ports of each direction, variables of a process and of a function', () => {
  assert.deepEqual(outW(`${E}package p is subtype sb is bit; subtype nib is bit_vector(3 downto 0); type rec is record b : bit; v : nib; end record; type mem is array (0 to 1) of nib; end;
use work.p.all;
entity tb is end; architecture a of tb is
  signal a : bit; signal v : bit_vector(3 downto 0); signal s : sb; signal n : nib; signal r : rec; signal m : mem; signal c, o, io, b : bit; signal ov : bit_vector(1 downto 0);
  function fv return bit is variable z : bit; begin return z; end; function fw(k : integer) return bit_vector is variable z : bit_vector(k downto 0); begin return z; end;
begin u : entity work.e port map (c, o, ov, io, b);
process variable x : bit; variable y : nib; begin wait for 1 ns;
  report bit'image(a) & to_string(v) & bit'image(s) & to_string(n) & bit'image(r.b) & to_string(r.v) & to_string(m(1));
  report bit'image(o) & to_string(ov) & bit'image(io) & bit'image(b); report bit'image(x) & to_string(y) & bit'image(fv) & to_string(fw(2)); wait; end process; end;`),
  ["'0'0000'0'0000'0'00000000", "'0'00'0''0'", "'0'0000'0'000"]);
});

test('#10775 an undriven input, ports left open, an out parameter that its procedure does not assign', () => {
  assert.deepEqual(outW(`entity e is port (a, b : in bit; v : in bit_vector(1 downto 0); y : out bit); end; architecture x of e is begin y <= not (a and b) and not v(0); end;
entity tb is end; architecture x of tb is signal a, y : bit; signal v : bit_vector(1 downto 0); begin u : entity work.e port map (a => a, b => a, v => v, y => y);
process begin wait for 1 ns; report bit'image(y); wait; end process; end;`), ["'1'"]);
  assert.deepEqual(outW(`entity e is port (o : out bit; io : inout bit; b : buffer bit; y : out bit); end; architecture x of e is begin y <= not io; end;
entity tb is end; architecture x of tb is signal y : bit; begin u : entity work.e port map (o => open, io => open, b => open, y => y);
process begin wait for 1 ns; report bit'image(y); wait; end process; end;`), ["'1'"]);
  assert.deepEqual(outW(`entity tb is end; architecture x of tb is procedure p(x : out bit) is begin null; end; begin
process variable a : bit := '1'; begin p(a); report bit'image(a); wait; end process; end;`), ["'0'"]);
});

test('#10775 one given a value keeps it; std_logic beside it still starts unknown', () => {
  assert.deepEqual(outW(`library ieee; use ieee.std_logic_1164.all;
entity tb is end; architecture a of tb is signal a : bit := '1'; signal v : bit_vector(1 downto 0) := "10"; signal s : std_logic; signal w : std_logic_vector(1 downto 0); begin
process begin wait for 1 ns; report bit'image(a) & to_string(v) & std_logic'image(s) & to_string(w); wait; end process; end;`), ["'1'10'X'XX"]);
});

const input = async (text, top) => (await synthesisInput(elaborate(compile([{ path: 'e.vhd', lang: 'vhdl', text }]), top))).text;

test('#10775 the synthesis input: a bit that the source gives no value has none, one it gives has it, := \'0\' too', async () => {
  const t = await input(`${E.replace('entity e', 'entity f').replace('of e is', 'of f is')}
entity m is port (c, d : in bit; o, p, q : out bit; r : out bit := '0'); end; architecture x of m is signal n, l : bit; signal w : bit := '0'; signal v, u : bit_vector(1 downto 0); signal z : bit_vector(1 downto 0) := "00"; begin
process (c) variable k : bit; variable g : bit := '0'; begin if c'event and c = '1' then k := k xor d; g := g xor k; n <= g; w <= n; v <= v(0) & w; z <= v; l <= z(1); r <= l; q <= k; end if; end process; o <= l; p <= w; end;`, 'm');
  const starts = [...t.matchAll(/^\s*(?:output )?(?:logic|reg)[^;,=]*? (\w+)(?: = ([^;,\n]+))?[;,]?$/gm)].map(m => [m[1], m[2] ?? null]);
  const of = Object.fromEntries(starts);
  assert.deepEqual([of.n, of.l, of.v, of.o, of.q], [null, null, null, null, null], t);
  assert.deepEqual([of.w, of.z, of.r], ["1'h0", "2'h0", "1'h0"]);
  assert.equal(starts.filter(([k, v]) => /_v\d+$/.test(k) && v === "1'h0").length, 1, 'the variable g alone');
  const io = await input(E, 'e');
  for (const name of ['o', 'ov', 'io', 'b']) assert.match(io, new RegExp(`(output|inout) logic (\\[1:0\\] )?${name},?\\n`), name);
});

// XST 14.7: a register with an asynchronous preset and no value written: a flip-flop with preset alone, nothing added (its
// INIT on the Spartan-3E: 0 on an internal signal's, #11567, none on a port's)
for (const family of ['spartan3e', 'spartan6']) test(`#10775 ${family}: an asynchronous preset and no value written: one FDPE each, no latch, no warning; a memory of bits`, { timeout: 180000 }, async () => {
  const P = `entity e is port (c, r : in bit; d : in bit_vector(1 downto 0); a : in integer range 0 to 15; o : out bit; v, q : out bit_vector(1 downto 0); y : out bit); end;
architecture x of e is signal s, p : bit; signal t : bit := '0'; signal w : bit_vector(1 downto 0); type mem is array (0 to 15) of bit_vector(1 downto 0); signal m : mem; begin
process (c, r) begin if r = '1' then s <= '1'; w <= "10"; o <= '1'; elsif c'event and c = '1' then s <= d(0); w <= d; o <= d(1) xor d(0); end if; end process;
process (c) begin if c'event and c = '1' then p <= d(0) and d(1); t <= d(0) xor p; m(a) <= d; q <= m(a); end if; end process; v <= w; y <= s xor p xor t; end;`;
  const r = await synthesizeOpen(design(P, 'e'), { family, run: yosysNode });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual([r.cells.FDPE, r.cells.FDCE, r.cells.LDCE, r.cells.LDPE], [3, 1, undefined, undefined], JSON.stringify(r.cells));
  assert.ok(Object.keys(r.cells).some(k => /^RAM/.test(k)), JSON.stringify(r.cells));
  const cells = Object.values(Object.values(r.files).filter(f => f.startsWith('{')).map(f => JSON.parse(f)).find(f => f.modules).modules.e.cells);
  const inits = cells.filter(c => /^FD/.test(c.type)).map(c => String(c.parameters.INIT ?? 'x').at(-1)).sort();
  // (s, both bits of w, and p on the Spartan-3E; the ports' o and q none)
  const zeros = family === 'spartan3e' ? 5 : 1;
  assert.deepEqual(inits, [...Array(zeros).fill('0'), ...Array(inits.length - zeros).fill('x')], 'INIT on t, := \'0\' written, and on the Spartan-3E\'s internal signals');
});

test('#10775 a function\'s variable of type bit is \'0\' at each call in the synthesis too', async () => {
  const t = await input(`entity e is port (d : in bit; o : out bit); end; architecture x of e is function f(a : bit) return bit is variable z : bit; begin if a = '1' then z := not z; end if; return z; end; begin o <= f(d); end;`, 'e');
  assert.match(t, /= 1'h0;/, t);
});
