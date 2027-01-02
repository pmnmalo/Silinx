// A literal of 0, 1, X, Z, U, W, L, H and - that a VHDL function returns as a string is its text (#12270), where it was read as bits and gave "0":
// in the simulation and in the circuit. IEEE 1076-1993 7.3.1, 12.5. The expected values are GHDL's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { runCells } from './diff-synth.js';

const sources = text => [{ path: 't.vhd', lang: 'vhdl', text }];
function run(text) {
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: sources(text), lint: false }).diags.map(d => `${d.line} ${d.severity}: ${d.message}`), []);
  const r = simulate(sources(text), 'tb', { until: 1e7 });
  assert.deepEqual([(r.errors ?? []).map(e => e.message), r.design.diags.map(d => `${d.line} ${d.severity}: ${d.message}`)], [[], []]);
  return r.sim.log.map(l => `${l.kind === 'note' ? '' : `${l.kind} `}${l.text.trim()}`);
}

test('#12270 a literal of 0, 1, x, z or - that a string function returns is its text', () => {
  assert.deepEqual(run(`entity tb is end;
architecture a of tb is
function f(k : integer) return string is begin if k = 0 then return "01"; elsif k = 1 then return "x"; elsif k = 2 then return "0" & "1"; end if; return "zz-"; end;
begin
process begin
wait for 1 ns;
for k in 0 to 3 loop report f(k) & "."; report f(k); end loop;
if f(0) = "01" then report "eq"; end if;
wait;
end process;
end;`), ["01.", "01", "x.", "x", "01.", "01", "zz-.", "zz-", "eq"]);
  assert.deepEqual(run(`entity tb is end;
architecture a of tb is
function one return string is begin return "1"; end;
function b(x : bit) return string is begin if x = '1' then return "1"; end if; return "0"; end;
function c(x : integer) return string is begin return "0" & integer'image(x); end;
function d(x : bit) return string is begin case x is when '0' => return "00"; when '1' => return "11"; end case; end;
function e(x : string) return string is begin return "1" & x & '0'; end;
function g(x : string) return string is begin return "1" & "0" & x; end;
function h return string is begin return ('1', '0'); end;
constant k : string := "01"; constant k2 : string := "0" & "1";
begin
process begin
wait for 1 ns;
report one; report b('1') & b('0'); report c(7); report d('1') & d('0'); report e("01"); report g("01"); report k & k2; report h;
wait;
end process;
end;`), ["1", "10", "07", "1100", "1010", "1001", "0101", "10"]);
});

test('#12270 qualified, string\'("1"), through a constant, of H, L and X alone, and joined to another', () => {
  assert.deepEqual(run(`entity tb is end;
architecture a of tb is
function bad(b : bit) return string is begin if b = '1' then return "1"; end if; return "0"; end;
function q(b : bit) return string is begin if b = '1' then return string'("1"); end if; return string'("0"); end;
function c(b : bit) return string is constant one : string := "1"; constant zero : string := "0"; begin if b = '1' then return one; end if; return zero; end;
function hx(b : bit) return string is begin if b = '1' then return "X"; end if; return "L"; end;
function w(b : bit) return string is begin if b = '1' then return "HL"; end if; return "high"; end;
function t(b : bit) return string is begin return "1" & "A"; end;
function qq(k : integer) return string is begin if k = 0 then return string'("01"); elsif k = 1 then return string'("x"); elsif k = 2 then return string'("0" & "1"); end if; return string'("zz-"); end;
begin
process begin
wait for 1 ns;
report "bad " & bad('1') & " " & bad('0'); report "q " & q('1') & " " & q('0'); report "c " & c('1') & " " & c('0'); report "hx " & hx('1') & " " & hx('0'); report "w " & w('1') & " " & w('0'); report "t " & t('1');
for k in 0 to 3 loop report qq(k); end loop;
if q('1') = "1" then report "eq"; end if;
wait;
end process;
end;`), ['bad 1 0', 'q 1 0', 'c 1 0', 'hx X L', 'w HL high', 't 1A', '01', 'x', '01', 'zz-', 'eq']);
});

test('#12270 the circuit: the netlist gives the strings their text and their length, no warnings', { timeout: 300000 }, async () => {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (a : in std_logic_vector(3 downto 0); y, z : out std_logic_vector(7 downto 0)); end;
architecture r of t is
function f(b : boolean) return string is begin if b then return "1"; end if; return "01"; end;
function n(s : string) return integer is begin if s = "1" then return 1; elsif s = "01" then return 2; end if; return 7; end;
begin
y <= std_logic_vector(to_unsigned(n(f(true)) * 16 + n(f(false)), 8));
g : if f(true) = "1" generate z <= std_logic_vector(to_unsigned(f(true)'length * 16 + f(false)'length, 8)); end generate;
h : if f(true) /= "1" generate z <= x"FF"; end generate;
end;`;
  const d = elaborate(compile(sources(text)), 't');
  assert.deepEqual(d.diags.map(x => x.message), []);
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
  assert.deepEqual(r.warnings, []);
  const out = runCells(readYosysJson(r.files[`${r.top}.json`], { top: r.top }), { clocks: [], sim: {}, stim: [{ a: 0n }, { a: 15n }], outs: ['y', 'z'] });
  assert.deepEqual(out.map(o => [o.y, o.z].map(s => [s.v, s.x])), [[[0x12n, 0n], [0x12n, 0n]], [[0x12n, 0n], [0x12n, 0n]]]);
});
