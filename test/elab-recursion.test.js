// A module that contains itself (#10244): two instances of it at each level doubled the work 64 times, with no end and no
// message. Directly or through others, with no generate on the way, it is refused at once with one message that names it, a
// module named as the primitive it instantiates (bufg) told so; one whose generate never ends it, once at the depth's limit.
// A recursion a generate ends (a tree of xors) elaborates, simulates and is synthesized, in VHDL and in Verilog, no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput } from '../core/synth-front.js';
import { primitiveSources } from '../core/unisim.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');

const LIB = 'library ieee;\nuse ieee.std_logic_1164.all;\n';
/** What an elaboration of `top` says, `file:line: message`, warnings and all; the old code never ended. */
function said(path, text, top) {
  const src = { path, text }, lib = compile([...primitiveSources([src]), src]), d = elaborate(lib, top);
  return [...lib.errors, ...d.diags].map((e) => `${e.severity}: ${e.file}:${e.line}: ${e.message}`);
}

const BUFG = 'instance \'g\' is this module, not the primitive BUFG (rename the module)';
const REFUSED = {
  'named as a primitive, Verilog': ['bufg.v', 'bufg', `module bufg(input clk, input clk2, output reg a, output reg b);
  wire c, d;
  BUFG g(.I(clk), .O(c));
  BUFG h(.I(clk2), .O(d));
  always @(posedge c) a <= ~a;
  always @(posedge d) b <= ~b;
endmodule
`, `bufg.v:3: module 'bufg' contains itself: ${BUFG}`],
  'named as a primitive, VHDL': ['bufg.vhd', 'bufg', `${LIB}entity bufg is
  port (clk, clk2 : in std_logic; a, b : out std_logic);
end;
architecture rtl of bufg is
  component BUFG port (I : in std_logic; O : out std_logic); end component;
begin
  g : BUFG port map (I => clk, O => a);
  h : BUFG port map (I => clk2, O => b);
end;
`, `bufg.vhd:9: module 'bufg' contains itself: ${BUFG}`],
  'one instance, named as a primitive': ['ibuf.v', 'ibuf', `module ibuf(input a, output y);
  IBUF u(.I(a), .O(y));
endmodule
`, 'ibuf.v:2: module \'ibuf\' contains itself: instance \'u\' is this module, not the primitive IBUF (rename the module)'],
  'named as a primitive, through another': ['top.v', 'top', `module top(input a, output y);
  bufg u(.a(a), .y(y));
endmodule
module bufg(input a, output y);
  clocks c(.a(a), .y(y));
endmodule
module clocks(input a, output y);
  BUFG g(.I(a), .O(y));
endmodule
`, `top.v:8: module 'bufg' contains itself, through 'clocks': ${BUFG}`],
  'two instances, Verilog': ['t.v', 't', `module t(input x, output y);
  wire p, q;
  t u(.x(x), .y(p));
  t v(.x(x), .y(q));
  assign y = p ^ q;
endmodule
`, 't.v:3: module \'t\' contains itself (instance \'u\')'],
  'two instances, VHDL': ['t.vhd', 't', `${LIB}entity t is
  port (x : in std_logic; y : out std_logic);
end;
architecture rtl of t is
  signal p, q : std_logic;
begin
  u : entity work.t port map (x => x, y => p);
  v : entity work.t port map (x => x, y => q);
  y <= p xor q;
end;
`, 't.vhd:9: module \'t\' contains itself (instance \'u\')'],
  'its parameter changed at each level': ['n.v', 'n', `module n #(parameter N = 1)(input x, output y);
  n #(N + 1) u(.x(x), .y(y));
  n #(N + 2) v(.x(x), .y());
endmodule
`, 'n.v:2: module \'n\' contains itself (instance \'u\')'],
};
for (const [name, [path, top, text, message]] of Object.entries(REFUSED)) {
  test(`#10244 a module that contains itself is refused with one message: ${name}`, () => {
    assert.deepEqual(said(path, text, top), [`error: ${message}`]);
  });
}

test('#10244 through others: the same message wherever the cycle is entered', () => {
  const text = `module b(input x, output y);
  a u(.x(x), .y(y));
  a w(.x(x), .y());
endmodule
module a(input x, output y);
  b k(.x(x), .y(y));
  b l(.x(x), .y());
endmodule
module top(input x, output y, output z);
  a m(.x(x), .y(y));
  b n(.x(x), .y(z));
endmodule
`;
  for (const top of ['a', 'b', 'top']) assert.deepEqual(said('c.v', text, top), ['error: c.v:6: module \'a\' contains itself, through \'b\' (instance \'k\')'], top);
  const { diags } = hdlCheck({ path: 'c.v', sources: [{ path: 'c.v', text }] });
  assert.deepEqual([...new Set(diags.map((d) => `${d.severity}: ${d.line}: ${d.message}`))], ['error: 6: module \'a\' contains itself, through \'b\' (instance \'k\')']);
});

test('#10244 a generate that never ends it: one message, at the depth\'s limit', () => {
  const v = `module g #(parameter N = 4)(input x, output y);
  wire p, q;
  generate if (N > 0) begin : more
    g #(N) u(.x(x), .y(p));
    g #(N) v(.x(x), .y(q));
  end endgenerate
  assign y = p ^ q;
endmodule
`, h = `${LIB}entity g is
  generic (N : integer := 4);
  port (x : in std_logic; y : out std_logic);
end;
architecture rtl of g is
  signal p, q : std_logic;
begin
  more : if N > 0 generate
    u : entity work.g generic map (N) port map (x => x, y => p);
    v : entity work.g generic map (N) port map (x => x, y => q);
  end generate;
  y <= p xor q;
end;
`;
  assert.deepEqual(said('g.v', v, 'g'), ['error: g.v:4: module \'g\' contains itself more than 64 levels deep: no generate ends it']);
  assert.deepEqual(said('g.vhd', h, 'g'), ['error: g.vhd:11: module \'g\' contains itself more than 64 levels deep: no generate ends it']);
});

const TREE = {
  verilog: { path: 'tree.v', text: `module tree #(parameter N = 13)(input [N-1:0] x, output y);
  generate if (N == 1) begin : leaf
    assign y = x[0];
  end else begin : node
    wire p, q;
    tree #(N / 2) u(.x(x[N/2-1:0]), .y(p));
    tree #(N - N / 2) v(.x(x[N-1:N/2]), .y(q));
    assign y = p ^ q;
  end endgenerate
endmodule
` },
  vhdl: { path: 'tree.vhd', text: `${LIB}entity tree is
  generic (N : integer := 13);
  port (x : in std_logic_vector(N-1 downto 0); y : out std_logic);
end;
architecture rtl of tree is
  signal p, q : std_logic;
begin
  leaf : if N = 1 generate
    y <= x(0);
  end generate;
  node : if N > 1 generate
    u : entity work.tree generic map (N / 2) port map (x => x(N/2-1 downto 0), y => p);
    v : entity work.tree generic map (N - N / 2) port map (x => x(N-1 downto N/2), y => q);
    y <= p xor q;
  end generate;
end;
` },
};
const TB = { path: 'tb.v', text: `module tb;
  reg [12:0] x; wire y; integer i;
  tree u(.x(x), .y(y));
  initial begin
    for (i = 0; i < 8192; i = i + 7) begin x = i; #1; if (y !== ^x) $display("%0d: %b", i, y); end
    $display("done");
  end
endmodule
` };
for (const [lang, src] of Object.entries(TREE)) {
  test(`#10244 a recursion that a generate ends elaborates, simulates and is synthesized, no warnings: ${lang}`, () => {
    const lib = compile([src]), d = elaborate(lib, 'tree');
    assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => e.message), []);
    let n = 0;
    for (const q = [d.top]; q.length;) { const i = q.pop(); n++; q.push(...i.children); }
    assert.equal(n, 25);   // (13 leaves, 12 nodes)
    const r = simulate([src, TB], 'tb');
    assert.deepEqual([r.errors, r.sim.log.map((l) => l.text)], [[], ['done']]);
    const input = synthesisInput(d);
    assert.deepEqual(input.warnings, []);
    const again = simulate([{ path: 'flat.v', text: input.text }, TB], 'tb');   // (its synthesis input, the same values)
    assert.deepEqual([again.errors, again.sim.log.map((l) => l.text)], [[], ['done']]);
  });
}

test('#10244 the messages in Portuguese', () => {
  for (const [en, pt] of [
    ["module 't' contains itself (instance 'u')", "o módulo 't' contém-se a si próprio (instância 'u')"],
    ["module 'a' contains itself, through 'b', 'c' (instance 'k')", "o módulo 'a' contém-se a si próprio, através de 'b', 'c' (instância 'k')"],
    [`module 'bufg' contains itself: ${BUFG}`, "o módulo 'bufg' contém-se a si próprio: a instância 'g' é este módulo, não a primitiva BUFG (mude o nome do módulo)"],
    [`module 'bufg' contains itself, through 'clocks': ${BUFG}`, "o módulo 'bufg' contém-se a si próprio, através de 'clocks': a instância 'g' é este módulo, não a primitiva BUFG (mude o nome do módulo)"],
    ["module 'g' contains itself more than 64 levels deep: no generate ends it", "o módulo 'g' contém-se a si próprio em mais de 64 níveis: nenhum generate o termina"],
    ['instance hierarchy too deep at a.b', 'hierarquia de instâncias demasiado profunda em a.b'],
  ]) assert.equal(hdlText(en), pt);
});
