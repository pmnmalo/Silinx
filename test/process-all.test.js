// VHDL-2008's process (all) runs when a signal changes that a procedure or a function it calls reads in its own body (#10963, IEEE
// 1076-2008, 11.3): each design is simulated so and with every signal named in its sensitivity list, one input changed at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

/** The values of q as a, b, c change one at a time through every value and back; the design's own messages are none. */
function run(text, lang = 'vhdl') {
  const h = 'module h; reg a, b, c; wire q; t u(.a(a), .b(b), .c(c), .q(q)); integer i; reg [2:0] g;\n'
    + 'initial begin {a, b, c} = 0; #1; for (i = 0; i < 16; i = i + 1) begin g = i ^ (i >> 1); {a, b, c} = g; #1 $display("%b %b", g, q); end $finish; end endmodule';
  const d = elaborate(compile([{ path: lang === 'vhdl' ? 't.vhd' : 't.v', lang, text }, { path: 'h.v', lang: 'verilog', text: h }]), 'h');
  assert.deepEqual(d.diags, []);
  const sim = new Simulator(d);
  sim.run(1e6);
  const out = sim.log.map(l => l.text).filter(l => /^[01]{3} [01xz]$/.test(l));
  assert.equal(out.length, 16);
  return out;
}
const design = (decls, body, arch = '') => `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b, c : in std_logic; q : out std_logic); end;
architecture x of t is ${arch}
begin
  process (all)
    ${decls}
  begin
    ${body}
  end process;
end;
`;
const DESIGNS = {
  'a procedure of the process': design('variable k : std_logic; procedure put(g : std_logic) is begin k := g xor b; end;', 'put(a); q <= k xor c;'),
  'a procedure that assigns the output': design('procedure put(signal o : out std_logic) is begin o <= (a xor b) or c; end;', 'put(q);'),
  'a procedure inside a procedure': design('variable k : std_logic; procedure put(g : std_logic) is procedure deep is begin k := (g xor b) or c; end; begin deep; end;', 'put(a); q <= k;'),
  'a procedure that calls another': design('variable k : std_logic; procedure one is begin k := k xor c; end; procedure two(g : std_logic) is begin k := g and b; one; end;', 'two(a); q <= k;'),
  'a function': design('function f(g : std_logic) return std_logic is begin return g xor b; end;', 'q <= f(a) or c;'),
  'a function that calls a procedure': design('function f(g : std_logic) return std_logic is variable k : std_logic; procedure put is begin k := g xor b; end; begin put; return k xor c; end;', 'q <= f(a);'),
  "a procedure of the architecture, in a choice": design('variable k : std_logic;', "if a = '1' then put(k); else k := '0'; end if; q <= k;", 'procedure put(o : out std_logic) is begin o := b xor c; end;'),
};
for (const [name, text] of Object.entries(DESIGNS)) {
  test(`#10963 process (all), ${name}: it runs when a signal read there changes`, () => {
    const named = run(text.replace('process (all)', 'process (a, b, c)'));
    assert.ok(new Set(named.map(l => l.at(-1))).size > 1, 'the output changes');
    assert.deepEqual(run(text), named);
  });
}

test('#10963 process (all): its signals, each once; a signal that a procedure only assigns is not one', () => {
  const d = elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: design('variable k : std_logic; procedure put(g : std_logic) is begin n <= g xor b; k := g; end;', 'put(a); q <= k xor c;', 'signal n : std_logic;') }]), 't');
  assert.deepEqual(d.diags.filter(x => x.severity === 'error'), []);
  assert.deepEqual(d.procs.find(p => p.sens === 'all').triggers.map(t => t.sig.name).sort(), ['a', 'b', 'c']);
});

test("#10963 Verilog's always @*: what a task reads in its body is still no part of its list (IEEE 1364-2005, 9.2.5)", () => {
  const d = elaborate(compile([{ path: 't.v', lang: 'verilog', text: 'module t(input a, b, c, output reg q);\ntask put(input g); q = g ^ b; endtask\nalways @* put(a);\nendmodule' }]), 't');
  assert.deepEqual(d.procs.find(p => p.sens === 'all').triggers.map(t => t.sig.name), ['a']);
});
