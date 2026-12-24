// A procedure's signal parameter with a range of its own (#10272): it was indexed with its actual's bounds (a legal design
// refused, or its elements reversed), and the synthesis of any procedure with a signal parameter ended in an internal error.
// Its elements are its actual's, left to right: each procedure copies x (b2) to s; a is s, b its complement: "b2 4d".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');

const LIB = 'library ieee;\nuse ieee.std_logic_1164.all;\n';
const TB = { path: 'tb.v', text: `module tb;
  reg clk = 0; reg [7:0] x = 1; wire [7:0] a, b;
  c u(.clk(clk), .x(x), .a(a), .b(b));
  initial begin #1 x = 8'hb2; #1 clk = 1; #1 clk = 0; #1 $display("%h %h", a, b); end
endmodule
` };
const design = (decl, body, out = 'a <= s; b <= not s;') => ({ path: 'c.vhd', text: `${LIB}package p is
  type words is array (natural range <>) of std_logic_vector(7 downto 0);
end;
${LIB}use work.p.all;
entity c is
  port (clk : in std_logic; x : in std_logic_vector(7 downto 0); a, b : out std_logic_vector(7 downto 0));
end;
architecture rtl of c is
  signal s : std_logic_vector(7 downto 0);
  signal w, v : words(4 to 5);
  ${decl}
begin
  ${body}
  ${out}
end;
` });
const proc = (params, body) => `procedure g (${params}) is begin ${body} end;`;
const clocked = (call) => `process (clk) begin if rising_edge(clk) then ${call} end if; end process;`;
const OTHER = proc('signal i : in std_logic_vector(0 to 7); signal o : out std_logic_vector(17 downto 10)', 'o(17) <= i(0); o(16 downto 10) <= i(1 to 7);');
const FF = 8, NONE = 0;   // (flip-flops)
const elab = (source) => elaborate(compile([source]), 'c');
function run(sources) {
  const r = simulate(sources, 'tb');
  assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
  return r.sim.log.map((l) => l.text).join(' ');
}

const TAKEN = {
  'its actual\'s range': [design(proc('signal i : in std_logic_vector(7 downto 0); signal o : out std_logic_vector(7 downto 0)', 'o <= i;'), clocked('g(x, s);')), FF],
  'unconstrained: its actual\'s bounds': [design(proc('signal i : in std_logic_vector; signal o : out std_logic_vector', "for k in i'range loop o(k) <= i(k); end loop;"), clocked('g(x, s);')), FF],
  'another range, the other direction': [design(OTHER, clocked('g(x, s);')), FF],
  'another range, in a combinational process': [design(OTHER, 'process (x) begin g(x, s); end process;'), NONE],
  'another range, a concurrent call': [design(OTHER, 'g(x, s);'), NONE],
  'its attributes': [design(proc('signal i : in std_logic_vector(0 to 7); signal o : out std_logic_vector(17 downto 10)', "for k in i'range loop o(o'left - k) <= i(k); end loop;"), clocked('g(x, s);')), FF],
  'an inout one read and written': [design(proc('signal i : in std_logic_vector(0 to 7); signal q : inout std_logic_vector(1 to 8)', "q <= i; if q(1) = '1' then q(8) <= i(7); end if;"), clocked('g(x, s);')), null],
  'slices for actuals': [design(proc('signal i : in std_logic_vector(0 to 3); signal o : out std_logic_vector(4 downto 1)', 'for k in 0 to 3 loop o(4 - k) <= i(k); end loop;'), clocked('g(x(7 downto 4), s(7 downto 4)); g(x(3 downto 0), s(3 downto 0));')), FF],
  'given to another procedure': [design(`procedure h (signal i : in std_logic_vector(1 to 8); signal o : out std_logic_vector(0 to 7)) is begin o(0) <= i(1); o(1 to 7) <= i(2 to 8); end; ${proc('signal i : in std_logic_vector(0 to 7); signal o : out std_logic_vector(17 downto 10)', 'h(i, o);')}`, clocked('g(x, s);')), FF],
  'an array of vectors': [design(proc('signal i : in words(0 to 1); signal o : out words(8 to 9)', 'o(8) <= i(0); o(9) <= i(1);'), 'w(4) <= x; w(5) <= not x; process (w) begin g(w, v); end process;', 'a <= v(4); b <= v(5);'), null],
};
for (const [name, [source, flipFlops]] of Object.entries(TAKEN)) {
  test(`#10272 a procedure's signal parameter: ${name}`, async () => {
    const d = elab(source);
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
    assert.equal(run([source, TB]), 'b2 4d');
    const r = synthesisInput(d);
    assert.deepEqual(r.warnings, []);
    assert.equal(run([{ path: 'c.v', text: r.text }, TB]), 'b2 4d', 'the synthesis input');
    if (flipFlops === null) return;   // (an inout one's bit written twice, an array's registers: Yosys's warnings are the design's)
    const y = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
    assert.deepEqual(y.warnings, []);
    const count = (re) => Object.entries(y.cells).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
    assert.deepEqual([count(/^FD/), count(/^LD/)], [flipFlops, 0]);
    assert.equal(compareNetlist(d, y, { name }).status, 'pass');
  });
}

test('#10272 refused with a message, in Portuguese too: another length, an array of vectors the other way', () => {
  const messages = (source) => elab(source).diags.map((e) => `${e.severity}: ${e.message}`);
  const len = "parameter 'i' of 'g' has 4 elements, and its actual has 8";
  assert.deepEqual(messages(design(proc('signal i : in std_logic_vector(0 to 3); signal o : out std_logic_vector(7 downto 0)', 'o <= "0000" & i;'), clocked('g(x, s);'))), [`error: ${len}`]);
  assert.deepEqual(messages(design(proc('signal i : in std_logic_vector(7 downto 0); signal o : out std_logic_vector(3 downto 0)', 'o <= i(3 downto 0);'), clocked('g(x, s);'))), ["error: parameter 'o' of 'g' has 4 elements, and its actual has 8"]);
  const way = "parameter 'i' of 'g': an array of vectors against its actual's direction (1 downto 0, its actual's 4 to 5) is not supported";
  assert.deepEqual(messages(design(proc('signal i : in words(1 downto 0); signal o : out words(8 to 9)', 'o(8) <= i(1); o(9) <= i(0);'), 'process (w) begin g(w, v); end process;')), [`error: ${way}`]);
  assert.equal(hdlText(len), "o parâmetro 'i' de 'g' tem 4 elementos, e o objeto que lhe é dado tem 8");
  assert.equal(hdlText(way), "parâmetro 'i' de 'g': um array de vetores no sentido contrário ao do objeto que lhe é dado (1 downto 0, o dele 4 to 5) não é suportado");
});

test('#10272 a clock edge inside a procedure: said not to be synthesized, no internal error', () => {
  const d = elab(design(proc('signal ck : in std_logic; signal i : in std_logic_vector(0 to 7); signal o : out std_logic_vector(0 to 7)', 'if rising_edge(ck) then o <= i; end if;'), 'process (clk) begin g(clk, x, s); end process;'));
  assert.deepEqual(d.diags, []);
  assert.throws(() => synthesisInput(d), /^\w*Error: a clock edge outside the clock condition of a process/);
});
