// An array port, or an alias of an array, whose range is not its object's (#10268): its elements are the object's left to
// right. The synthesis indexed the object with the port's bounds (x), and a range of the other direction had its elements
// reversed. A register file and its reader under six sets of ranges, the values worked out by hand: simulated, its synthesis
// input, its C model, Yosys's netlist; SystemVerilog's arrays; what is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { primitiveSources } from '../core/unisim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { noCC } from './c-helpers.js';
import { runModel } from './hdl-c-helpers.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');

const LIB = 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n';
const USE = `${LIB}use work.p.all;\n`;
const PACKAGE = `${LIB}package p is
  type words is array (natural range <>) of std_logic_vector(7 downto 0);
end;
`;
// four registers written at q'low + wa, on an output port; read at n'low + ra, from an input port; s between them
const file = (q, n, s) => ({ path: 'file.vhd', text: `${PACKAGE}${USE}entity regs is
  port (clk, we : in std_logic; wa : in unsigned(1 downto 0); d : in std_logic_vector(7 downto 0); q : out words(${q}));
end;
architecture rtl of regs is
begin
  process (clk) begin
    if rising_edge(clk) then
      if we = '1' then q(q'low + to_integer(wa)) <= d; end if;
    end if;
  end process;
end;
${USE}entity reader is
  port (n : in words(${n}); ra : in unsigned(1 downto 0); y : out std_logic_vector(7 downto 0));
end;
architecture rtl of reader is
begin
  y <= n(n'low + to_integer(ra));
end;
${USE}entity c is
  port (clk, we : in std_logic; wa, ra : in unsigned(1 downto 0); d : in std_logic_vector(7 downto 0); y : out std_logic_vector(7 downto 0));
end;
architecture rtl of c is
  signal s : words(${s});
begin
  a : entity work.regs port map (clk, we, wa, d, s);
  b : entity work.reader port map (s, ra, y);
end;
` });
const TB = { path: 'tb.v', text: `module tb;
  reg clk = 0, we = 1; reg [1:0] wa, ra = 0; reg [7:0] d; wire [7:0] y; integer k;
  c u(.clk(clk), .we(we), .wa(wa), .ra(ra), .d(d), .y(y));
  initial begin
    for (k = 0; k < 4; k = k + 1) begin wa = k; d = 8'h10 + k; #1 clk = 1; #1 clk = 0; end
    we = 0;
    for (k = 0; k < 4; k = k + 1) begin ra = k; #1 $display("%h", y); end
  end
endmodule
` };
const UP = '10 11 12 13', DOWN = '13 12 11 10';
// [the registers' range, the reader's, the signal's, what is read at 0 to 3]: s's leftmost element is q's and n's
const RANGES = [
  ['0 to 3', '0 to 3', '0 to 3', UP], ['0 to 3', '4 to 7', '2 to 5', UP], ['3 downto 0', '7 downto 4', '5 downto 2', UP],
  ['3 downto 0', '0 to 3', '0 to 3', DOWN], ['0 to 3', '0 to 3', '3 downto 0', UP], ['0 to 3', '3 downto 0', '4 to 7', DOWN],
];
function run(sources) {
  const r = simulate([...primitiveSources(sources), ...sources], 'tb');
  assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
  return r.sim.log.map((l) => l.text).join(' ');
}
for (const [q, n, s, read] of RANGES) {
  const src = file(q, n, s), name = `(${q}) and (${n}) on a signal (${s})`;
  test(`#10268 array ports ${name}: simulated, and its synthesis input, no warnings`, () => {
    const lib = compile([src]), d = elaborate(lib, 'c'), input = synthesisInput(d);
    assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true }), ...input.warnings], []);
    assert.equal(run([src, TB]), read);
    assert.equal(run([{ path: 'flat.v', text: input.text }, TB]), read);
  });
  test(`#10268 array ports ${name}: its C model`, { skip: noCC }, () => {
    const vectors = [0, 1, 2, 3, 0, 1, 2, 3].map((k, j) => ({ we: j < 4 ? 1n : 0n, wa: BigInt(k), ra: BigInt(k), d: BigInt(16 + k) }));
    assert.equal(runModel([src], 'c', vectors).lines.slice(4).join(' '), read);
  });
}

test('#10268 a port of the other direction connected to a slice of an array, read and written', () => {
  const src = { path: 'c.vhd', text: `${PACKAGE}${USE}entity s is
  port (n : in words(1 downto 0); q : out words(0 to 1));
end;
architecture rtl of s is
begin
  q(0) <= n(1);
  q(1) <= n(0) xor x"0f";
end;
${USE}entity c is
  port (x : in std_logic_vector(7 downto 0); y, z : out std_logic_vector(7 downto 0));
end;
architecture rtl of c is
  signal m : words(2 to 5);
  signal o : words(5 downto 2);
begin
  m(2) <= x"00";
  m(3) <= x;
  m(4) <= not x;
  m(5) <= x"ff";
  u : entity work.s port map (n => m(3 to 4), q => o(4 downto 3));
  o(5) <= x"00";
  o(2) <= x"00";
  y <= o(4);
  z <= o(3);
end;
` }, tb = { path: 'tb.v', text: 'module tb;\n  reg [7:0] x = 8\'hb2; wire [7:0] y, z;\n  c u(.x(x), .y(y), .z(z));\n  initial #1 $display("%h %h", y, z);\nendmodule\n' };
  // (n(1) is m(3), x; n(0) is m(4), not x; q(0) is o(4), q(1) is o(3): 4d xor 0f)
  const input = synthesisInput(elaborate(compile([src]), 'c'));
  assert.deepEqual([run([src, tb]), run([{ path: 'flat.v', text: input.text }, tb]), input.warnings], ['b2 42', 'b2 42', []]);
});

test('#10268 a port of the other direction synthesized by Yosys: 32 flip-flops, no latch, no warning of Yosys\'s on the copy of the port', async () => {
  const src = file(...RANGES[5].slice(0, 3));
  const r = await synthesizeOpen(elaborate(compile([src]), 'c'), { family: 'spartan3e', run: yosysNode });
  assert.deepEqual(r.warnings, []);
  const count = (re) => Object.entries(r.cells).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
  assert.deepEqual([count(/^FD/), count(/^LD/)], [32, 0]);
});

test('#10268 SystemVerilog\'s array ports: left to right too', () => {
  for (const [a, b] of [[0, 1], [1, 0], [4, 5], [7, 6]]) {
    const src = { path: 'c.sv', text: `module s(input logic [7:0] n [${a}:${b}], output logic [7:0] y, z);
  assign y = n[${a}];
  assign z = n[${b}];
endmodule
module c(input logic [7:0] x, output logic [7:0] y, z);
  logic [7:0] m [4:5];
  assign m[4] = x;
  assign m[5] = ~x;
  s u(.n(m), .y(y), .z(z));
endmodule
` }, tb = { path: 'tb.v', text: 'module tb;\n  reg [7:0] x = 8\'hb2; wire [7:0] y, z;\n  c u(.x(x), .y(y), .z(z));\n  initial #1 $display("%h %h", y, z);\nendmodule\n' };
    const input = synthesisInput(elaborate(compile([src]), 'c'));
    assert.deepEqual([run([src, tb]), run([{ path: 'flat.v', text: input.text }, tb]), input.warnings], ['b2 4d', 'b2 4d', []], `[${a}:${b}]`);
  }
});

test('#10268 an inout port against its actual\'s direction is refused, in Portuguese too', () => {
  const text = `${PACKAGE}${USE}entity s is
  port (n : inout words(1 downto 0));
end;
architecture rtl of s is
begin
  n <= (others => (others => 'Z'));
end;
${USE}entity c is
end;
architecture rtl of c is
  signal m : words(0 to 1);
begin
  u : entity work.s port map (n => m);
end;
`, message = "inout port 'n' of 'u' goes against the direction of its actual: not supported for an array of vectors";
  assert.deepEqual(elaborate(compile([{ path: 'c.vhd', text }]), 'c').diags.filter((d) => d.severity === 'error').map((d) => `${d.line}: ${d.message}`)[0], `27: ${message}`);
  assert.equal(hdlText(message), "o porto inout 'n' de 'u' tem o sentido contrário ao do que lhe está ligado: não suportado num array de vetores");
});
