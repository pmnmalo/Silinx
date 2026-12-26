// VHDL: shl and shr of std_logic_arith, std_logic_unsigned and std_logic_signed (#11149). The expected strings are GHDL 6.1.0's (--std=93 -fsynopsys -fexplicit).
import test from 'node:test';
import assert from 'node:assert/strict';
import { designOf, compiledOf } from './compiled-diff.js';
import { diags, outW } from './lang-util.js';
import { Simulator } from '../core/simulator.js';
import { translateSource } from '../core/translate.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import * as V from '../core/values.js';

const LIBS = 'library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_arith.all;';
const bench = (rows, uses = '') => `${LIBS} ${uses}
entity tb is end;
architecture a of tb is
  function str(v : std_logic_vector) return string is variable r : string(1 to v'length); variable j : integer := 1;
  begin for i in v'range loop r(j) := std_logic'image(v(i))(2); j := j + 1; end loop; return r; end;
begin process
  variable u : unsigned(3 downto 0); variable s : signed(0 to 3); variable c : unsigned(2 downto 0); variable v : std_logic_vector(3 downto 0); variable k : std_logic_vector(2 downto 0);
begin wait for 1 ns;
${rows.join('\n')}
wait; end process; end;`;

test('#11149 std_logic_arith: the bits moved as they are, a known count unsigned, an unknown one all X', () => {
  const cases = [['0110', '001'], ['X010', '001'], ['ZWLH', '001'], ['1011', '010'], ['1011', '111'], ['H010', 'LH0'], ['0110', '0X1'], ['0110', 'Z00']];
  assert.deepEqual(outW(bench(cases.map(([x, c]) => `u := "${x}"; s := "${x}"; c := "${c}"; report str(std_logic_vector(shl(u,c))) & " " & str(std_logic_vector(shr(u,c))) & " " & str(std_logic_vector(shl(s,c))) & " " & str(std_logic_vector(shr(s,c)));`))),
    ['1100 0011 1100 0011', '0100 0X01 0100 XX01', 'WLH0 0ZWL WLH0 ZZWL', '1100 0010 1100 1110', '0000 0000 0000 1111', '1000 00H0 1000 HHH0', 'XXXX XXXX XXXX XXXX', 'XXXX XXXX XXXX XXXX']);
});

test('#11149 std_logic_unsigned and std_logic_signed: the count unsigned in both; not declared with numeric_std alone', () => {
  const rows = [['1010', '001'], ['ZWLH', '010'], ['1010', '111'], ['0110', '0X1']].map(([x, c]) => `v := "${x}"; k := "${c}"; report str(shl(v,k)) & " " & str(shr(v,k));`);
  assert.deepEqual(outW(bench(rows, 'use ieee.std_logic_unsigned.all;')), ['0100 0101', 'LH00 00ZW', '0000 0000', 'XXXX XXXX']);
  assert.deepEqual(outW(bench(rows, 'use ieee.std_logic_signed.all;')), ['0100 1101', 'LH00 ZZZW', '0000 1111', 'XXXX XXXX']);
  assert.deepEqual(diags(`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end; architecture a of tb is signal u, y : unsigned(3 downto 0); begin
y <= shl(u, u); end;`).map(d => [d.severity, d.line, d.message]), [['error', 3, "'shl' is not declared"]]);
});

test('#11149 a count wider than the value needs: all 0, or the leftmost bit, at once however wide (GHDL 6.1.0 stops at 40 bits)', () => {
  assert.deepEqual(outW(`${LIBS} entity tb is end;
architecture a of tb is signal u : unsigned(3 downto 0) := "1011"; signal s : signed(3 downto 0) := "1011";
  signal c : unsigned(39 downto 0) := (39 => '1', others => '0'); signal d : unsigned(199 downto 0) := (others => '1'); signal e : unsigned(39 downto 0) := (0 => '1', others => '0');
begin process begin wait for 1 ns;
  report integer'image(conv_integer(shl(u, c))) & " " & integer'image(conv_integer(shr(u, c))) & " " & integer'image(conv_integer(shr(s, c)));
  report integer'image(conv_integer(shl(u, d))) & " " & integer'image(conv_integer(shr(s, d))) & " " & integer'image(conv_integer(shl(u, e))) & " " & integer'image(conv_integer(shr(s, e))); wait;
end process; end;`), ['0 0 -1', '0 -1 6 -3']);
});

// Every value of a 4-bit value and a 3-bit count, through the simulator, the translation to Verilog and Yosys
const entity = uses => `${LIBS}${uses}
entity t is port (v : in std_logic_vector(3 downto 0); k : in std_logic_vector(2 downto 0); y0, y1, y2, y3 : out std_logic_vector(3 downto 0); y4 : out std_logic_vector(7 downto 0)); end;
architecture a of t is begin
  ${uses ? 'y0 <= shl(v, k); y1 <= shr(v, k); y2 <= shr(v, k) + v; y3 <= shr(v, "01"); y4 <= ext(shr(v, k), 8);'
    : 'y0 <= std_logic_vector(shl(unsigned(v), unsigned(k))); y1 <= std_logic_vector(shr(unsigned(v), unsigned(k))); y2 <= std_logic_vector(shr(signed(v), unsigned(k))); y3 <= shr(signed(v), "01") + signed(v); y4 <= sxt(std_logic_vector(shr(signed(v), unsigned(k))), 8);'}
end;`;
const S = v => (v << 28) >> 28, right = (v, k, s) => (s ? S(v) >> k : v >> k) & 15;
const WANT = {
  '': (v, k) => [(v << k) & 15, right(v, k), right(v, k, true), (right(v, 1, true) + v) & 15, S(right(v, k, true)) & 255],
  ' use ieee.std_logic_unsigned.all;': (v, k) => [(v << k) & 15, right(v, k), (right(v, k) + v) & 15, right(v, 1), right(v, k)],
  ' use ieee.std_logic_signed.all;': (v, k) => [(v << k) & 15, right(v, k, true), (right(v, k, true) + v) & 15, right(v, 1, true), right(v, k, true)],
};
const INPUTS = Array.from({ length: 128 }, (_, j) => [j & 15, j >> 4]);
const simulated = d => {
  const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map(p => [p.name, p.sig]));
  return INPUTS.map(([v, k], j) => {
    sim.force(ports.get('v'), V.fromInt(BigInt(v), 4)); sim.force(ports.get('k'), V.fromInt(BigInt(k), 3)); sim.run((j + 1) * 1000);
    return [0, 1, 2, 3, 4].map(n => parseInt(V.toBin(ports.get(`y${n}`).val), 2));
  });
};
for (const [uses, f] of Object.entries(WANT)) test(`#11149 every value and count:${uses || ' std_logic_arith alone'}, simulated, translated and synthesized, no warnings`, { timeout: 300000 }, async () => {
  const source = [{ path: 't.vhd', text: entity(uses) }], want = INPUTS.map(x => f(...x)), d = designOf(source, 't');
  assert.deepEqual(d.diags.map(x => x.message), []);
  assert.deepEqual(simulated(d), want);
  const t = translateSource(source[0].text, { path: 't.vhd', to: 'verilog' });
  assert.deepEqual(simulated(designOf([{ path: 't.v', lang: 'verilog', text: t.text }], 't')), want, t.text);
  const e = await compiledOf(source, 't');
  assert.deepEqual(INPUTS.map(([v, k]) => { e.set('v', v); e.set('k', k); e.cycle(1); return [0, 1, 2, 3, 4].map(n => Number(e.get(`y${n}`))); }), want);
  assert.deepEqual((await synthesizeOpen(designOf(source, 't'), { family: 'spartan3e', run: yosysNode, effort: 'normal' })).warnings, []);
});
