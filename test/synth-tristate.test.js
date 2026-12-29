// The tri-states of a design in its synthesis (#10895, #10902): each is synthesized whole and its netlist simulated beside
// the source, with another driver on every pin, at 0 and then at 1: whether the pin is on, off or in conflict is seen on the wire. Where
// logic reads a net that is off, the reference is XST's rule (its models of these designs, ISE 14.7): the OR of the drivers that are on, 1
// when none is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { UNISIM_SOURCE } from '../core/unisim.js';
import { Simulator } from '../core/simulator.js';
import { flowFrontEnd, synthesizeOpen } from '../core/synth-front.js';
import { resolveTristates } from '../packages/silinx-hdl/src/synth-tristate.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const sources = text => [{ path: 't', lang: /^library/.test(text) ? 'vhdl' : 'verilog', text }];
const design = text => elaborate(compile(sources(text)), 't');
async function synth(text) {
  assert.deepEqual(flowFrontEnd(sources(text), 't').errors, []);
  const d = design(text), lines = [];
  const r = await synthesizeOpen(d, { run: yosysNode, onLine: l => lines.push(l) });
  return { ports: d.top.ports.map(p => ({ name: p.name, dir: p.dir, w: p.sig.t.w, scalar: p.sig.t.scalar })), net: r.files['t_yosys.v'], cells: r.cells, said: [...r.warnings, ...lines.filter(l => /^Warning/.test(l))] };
}
/** The pins' values, every input value (or 400 of a clocked design's, each before its clock edge), another driver on each output and inout at 0 and at 1: ['inputs pins', …]; rule: in place of the design. */
function wires(srcs, ports, rule) {
  const ins = ports.filter(p => p.dir === 'in'), outs = ports.filter(p => p.dir !== 'in'), v = p => (p.scalar ? '' : `[${p.w - 1}:0] `);
  let n = 0;
  const from = ins.map(p => { const at = n; n += p.w; return `wire ${v(p)}${p.name} = k_[${at} +: ${p.w}];`; }), clk = ins.findIndex(p => p.name === 'clk');
  const h = `module h; reg [${n}:0] k_; ${from.join(' ')} ${outs.map(p => `wire ${v(p)}${p.name}; assign ${p.name} = {${p.w}{k_[${n}]}};`).join('\n')}
${rule ?? `t u(${ports.map(p => `.${p.name}(${p.name})`).join(', ')});`} integer i_;
initial begin for (i_ = 0; i_ < ${clk < 0 ? 2 ** (n + 1) : 400}; i_ = i_ + 1) begin k_ = ${clk < 0 ? 'i_' : '(i_ * 40503) >> 3 ^ i_'}; ${clk < 0 ? '' : `k_[${clk}] = 0; #5 k_[${clk}] = 1;`} #10 $display("%b %b", k_, {${outs.map(p => p.name).join(', ')}}); end $finish; end endmodule`;
  const d = elaborate(compile([...srcs, { path: 'h.v', lang: 'verilog', text: h }]), 'h');
  assert.deepEqual(d.diags.filter(x => x.severity === 'error'), []);
  const sim = new Simulator(d);
  sim.run(1e12);
  const out = sim.log.map(l => l.text).filter(l => /^[01]+ [01xz]+$/.test(l));
  assert.equal(out.length, clk < 0 ? 2 ** (n + 1) : 400);
  return out;
}
const netlist = r => wires([UNISIM_SOURCE, { path: 'n.v', lang: 'verilog', text: r.net }], r.ports);
const mod = (ports, body) => `module t(${ports});\n${body}\nendmodule\n`;
const vhd = (ports, body) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity t is port (${ports}); end;\narchitecture x of t is\n${body}\nend;\n`;

// ---------------- #10902: the Z one of several choices
const CHOICES = {
  'a chain of choices': mod('input a, b, s, u, output q', "assign q = s ? a : u ? b : 1'bz;"),
  'a chain with its Z in the middle': mod('input a, b, s, u, output q', "assign q = s ? a : u ? 1'bz : b;"),
  'on an inout that the design reads': mod('input a, b, s, u, inout q, output r', "assign q = s ? a : u ? b : 1'bz;\nassign r = q;"),
  'a case whose default is Z': mod('input a, b, c, input [1:0] s, output reg q', "always @* case (s) 0: q = a; 1: q = b; 2: q = c; default: q = 1'bz; endcase"),
  'Z first, then the choices': mod('input a, b, s, u, output reg q', "always @* begin q = 1'bz; if (s) q = a; if (u) q = b; end"),
  'the bits of a bus apart': mod('input [1:0] d, input s, u, inout [3:0] y, output [3:0] r', "assign y[1:0] = s ? d : u ? ~d : 2'bz;\nassign y[3:2] = u ? 2'bz : d;\nassign r = y;"),
  'some bits never Z': mod('input a, b, s, u, output reg [2:0] q', "always @* begin q = 3'bz01; if (s) q[2] = a; else if (u) q[2] = b; if (u) q[1:0] = {b, a}; end"),
  'a loop': mod('input [3:0] d, e, output reg [3:0] q', "integer i;\nalways @* for (i = 0; i < 4; i = i + 1) if (e[i]) q[i] = d[i]; else if (d[(i + 1) % 4]) q[i] = 1'b1; else q[i] = 1'bz;"),
  'a bit at an index': mod('input a, s, input [1:0] n, output reg [3:0] q', "always @* begin q = 4'bz; if (s) q[n] = a; end"),
  'a register': mod('input clk, a, s, u, output reg q', "always @(posedge clk) q <= s ? a : u ? ~a : 1'bz;"),
  'a register with a reset to Z': vhd('clk, rst, a, s : in std_logic; q : out std_logic', "begin process (clk, rst) begin if rst = '1' then q <= 'Z'; elsif rising_edge(clk) then if s = '1' then q <= a; else q <= 'Z'; end if; end if; end process;"),
  'a choice between two tri-state nets': mod('input a, b, s, e, f, output q', "wire n, m;\nassign n = e ? a : 1'bz;\nassign m = f ? b : 1'bz;\nassign q = s ? n : m;"),
  'a function': mod('input a, b, s, u, output q', "function f(input x, y, g, h); begin if (g) f = x; else if (h) f = y; else f = 1'bz; end endfunction\nassign q = f(a, b, s, u);"),
  // (a function that calls itself, #10695: each of its turns a function of its own)
  'a function that calls itself, a bit longer each turn': vhd('c : in std_logic_vector(3 downto 0); e : in std_logic; y : out std_logic_vector(3 downto 0)', `function f(v : std_logic_vector; e : std_logic; n : natural) return std_logic_vector is begin
  if n = 0 then if e = '1' then return v(0 downto 0); else return "Z"; end if; else if e = '1' then return v(n downto n) & f(v, e, n - 1); else return "Z" & f(v, e, n - 1); end if; end if; end f;\nbegin y <= f(c, e, 3);`),
  // (w: the bits joined and given to it are numbered from 0 up, #11339)
  'a function that calls itself as many times as a signal says': vhd('c : in std_logic_vector(3 downto 0); e : in std_logic; k : in std_logic_vector(1 downto 0); y : out std_logic_vector(3 downto 0)', `function g(v : std_logic_vector; e : std_logic; n : natural) return std_logic_vector is alias w : std_logic_vector(3 downto 0) is v; begin
  if n = 0 then if e = '1' then return w; else return "ZZZZ"; end if; else return g(w(2 downto 0) & w(3), e, n - 1); end if; end g;\nbegin y <= g(c, e, to_integer(unsigned(k)));`),
  'a concatenation assigned': mod('input a, b, s, u, output q, r', "assign {q, r} = s ? {a, b} : u ? {b, 1'bz} : 2'bz;"),
  'a word of an array': mod('input a, b, s, u, output q', "wire m [0:1];\nassign m[0] = s ? a : u ? b : 1'bz;\nassign m[1] = a;\nassign q = m[0];"),
  'a tri1 net': mod('input a, b, s, u, output tri1 q', "assign q = s ? a : u ? b : 1'bz;"),
  'inouts of modules on a bus': `module pad(input d, t, k, output o, inout io);\nassign io = t ? 1'bz : k ? 1'bz : d;\nassign o = io;\nendmodule\n${mod('input a, b, t, k, inout [1:0] y, output [1:0] r', 'pad u (a, t, k, r[0], y[0]);\npad v (b, k, t, r[1], y[1]);')}`,
  'VHDL, when else': vhd('a, b, s, u : in std_logic; q : out std_logic_vector(0 to 2)', "begin q(0) <= a when s = '1' else b when u = '1' else 'Z'; q(1 to 2) <= a & 'Z' when s = '1' else 'Z' & b when u = '1' else \"ZZ\";"),
  'VHDL, with select': vhd('a, b : in std_logic; s : in std_logic_vector(1 downto 0); y : inout std_logic; r : out std_logic', "begin with s select y <= a when \"00\", b when \"01\", '1' when \"10\", 'Z' when others; r <= y;"),
  'VHDL, a variable': vhd('a, b, s, u : in std_logic; q : out std_logic_vector(1 downto 0)', "begin process (all) variable v : std_logic_vector(1 downto 0); begin v := (others => 'Z'); if s = '1' then v(0) := a; v(1) := not a; elsif u = '1' then v(1) := b; end if; q <= v; end process;"),
  'VHDL, a field of a record': vhd('a, b, s, u : in std_logic; q : out std_logic', "type r is record d, v : std_logic; end record; signal p : r;\nbegin p.d <= a when s = '1' else b when u = '1' else 'Z'; p.v <= a; q <= p.d;"),
  'a task': mod('input a, b, s, u, output reg q', "task drive(input x); q = x; endtask\nalways @* if (s) drive(a); else if (u) drive(b); else drive(1'bz);"),
  'a Z first, then a task': mod('input a, b, s, u, output reg q', "task put(input x); q = x; endtask\nalways @* begin q = 1'bz; if (s) put(a); else if (u) put(b); end"),
  'a task in a task, with variables': mod('input a, b, s, u, input [1:0] d, output reg [1:0] q, output reg r', "task put(input [1:0] x, input on, output [1:0] y); reg [1:0] k; begin k = ~x; if (on) y = k; else y = 2'bz; end endtask\ntask two(input x, output y); reg [1:0] m; begin put({x, x}, s, m); y = m[0]; end endtask\nalways @* begin put(d, u | a, q); two(b, r); end"),
  'a function, a variable of its own in a condition': mod('input a, b, s, u, output q', "function f(input x, y, g, h); reg en; begin en = g & h; if (en) f = x; else if (y) f = y; else f = 1'bz; end endfunction\nassign q = f(a, b, s, u);"),
  'a function that changes its argument': mod('input a, b, s, u, output q', "function f(input x, y, g, h); begin g = g ^ h; f = 1'bz; if (g) f = x; end endfunction\nassign q = f(a, b, s, u);"),
  'a function with a loop': mod('input a, b, s, u, output q', "function f(input [3:0] v); integer i; begin f = 1'bz; for (i = 0; i < 4; i = i + 1) if (v[i]) f = i[0]; end endfunction\nassign q = f({a, b, s, u});"),
  'a function, the Z in a variable of its own': mod('input a, b, s, u, output q', "function f(input x, y, g, h); reg r; begin r = 1'bz; if (g) r = x; else if (h) r = y; f = r; end endfunction\nassign q = f(a, b, s, u);"),
  'a function that calls another': mod('input a, b, s, u, output [1:0] q', "function f(input x, g); reg n; begin n = ~g; f = n ? 1'bz : x; end endfunction\nfunction k(input x, y, g, h); reg n; begin n = g | h; if (g) k = f(x, h); else k = f(y, n); end endfunction\nassign q[0] = k(a, b, s, u);\nassign q[1] = s ? a : f(b, u);"),
  'a function of a net that may be Z': mod('input a, b, s, u, output q', "wire n;\nassign n = s ? a : 1'bz;\nfunction f(input x, y, g); reg r; begin r = x; if (g) r = y; f = r; end endfunction\nassign q = f(n, b, u);"),
  'a function in a clocked process': mod('input clk, a, s, u, output reg [1:0] q', "function [1:0] f(input x, g, h); reg n; begin n = g ^ h; f = {x, 1'bz}; if (n) f = {1'bz, ~x}; end endfunction\nalways @(posedge clk) q <= f(a, s, u);"),
  'a task with a variable of its own in a condition': mod('input a, b, s, u, output reg q', "task f(input x, y, g, h, output o); reg en; begin en = g & h; if (en) o = x; else if (y) o = y; else o = 1'bz; end endtask\nalways @* f(a, b, s, u, q);"),
  'a task that returns early': mod('input a, b, s, u, output reg q', "task drive(input x, on, output y); begin y = x; if (on) return; y = 1'bz; end endtask\nalways @* drive(a, s, q);"),
  'VHDL, a function with a variable returned': vhd('a, b, s, u : in std_logic; q : out std_logic', "function f(x, y, g, h : std_logic) return std_logic is variable r : std_logic; begin r := 'Z'; if g = '1' then r := x; elsif h = '1' then r := y; end if; return r; end function;\nbegin q <= f(a, b, s, u);"),
  'VHDL, a function with several returns': vhd('a, b, s, u : in std_logic; q : out std_logic', "function f(x, y, g, h : std_logic) return std_logic is variable en : std_logic; begin en := g and h; if en = '1' then return x; elsif y = '1' then return y; else return 'Z'; end if; end function;\nbegin q <= f(a, b, s, u);"),
  'VHDL, a function that returns from a loop': vhd('d : in std_logic_vector(3 downto 0); s : in std_logic; q : out std_logic_vector(1 downto 0)', "function f(v : std_logic_vector(3 downto 0); g : std_logic) return std_logic is begin if g = '1' then return 'Z'; end if; for i in 0 to 3 loop next when i = 1; if v(i) = '1' then return v((i + 1) mod 4); end if; end loop; return 'Z'; end function;\nbegin q(0) <= f(d, s); q(1) <= f(not d, d(0));"),
  'VHDL, a function in a process with variables': vhd('a, b, s, u : in std_logic; q : out std_logic', "function f(x, y, g, h : std_logic) return std_logic is variable r : std_logic; begin r := 'Z'; if g = '1' then r := x; elsif h = '1' then r := y; end if; return r; end function;\nbegin process (all) variable k : std_logic; begin k := a xor b; q <= f(k, b, s, u); end process;"),
  'VHDL, a variable of a function declared Z': vhd('a, b, s, u : in std_logic; q : out std_logic', "function f(x, y, g, h : std_logic) return std_logic is variable r : std_logic := 'Z'; begin if g = '1' then r := x; elsif h = '1' then r := y; end if; return r; end function;\nbegin q <= f(a, b, s, u);"),
  'VHDL, a function with a variable declared Z, in one choice': vhd('a, b, s, u : in std_logic; q : out std_logic', "function f(x, g : std_logic) return std_logic is variable r : std_logic := 'Z'; begin if g = '1' then r := x; end if; return r; end function;\nbegin q <= f(a, s) when u = '0' else b;"),
  'VHDL, a variable of a procedure declared Z': vhd('a, b, s, u : in std_logic; q : out std_logic', "procedure f(x, g : std_logic; o : out std_logic) is variable r : std_logic := 'Z'; begin if g = '1' then r := x; end if; o := r; end procedure;\nbegin process (a, b, s, u) variable k : std_logic; begin f(a, s, k); if u = '1' then f(b, a, k); end if; q <= k; end process;"),
  'VHDL, a vector of a function declared Z, written in parts': vhd('a, b, s, u : in std_logic; q : out std_logic_vector(2 downto 0)', "function f(x, y, g, h : std_logic) return std_logic_vector is variable r : std_logic_vector(2 downto 0) := (others => 'Z'); begin if g = '1' then r(0) := x; end if; if h = '1' then r(2 downto 1) := x & y; end if; return r; end function;\nbegin q <= f(a, b, s, u);"),
  'VHDL, a record of a function declared Z': vhd('a, b, s, u : in std_logic; q : out std_logic', "type p is record d, v : std_logic; end record;\nfunction f(x, y, g, h : std_logic) return std_logic is variable r : p := (d => 'Z', v => '0'); begin r.v := g or h; if r.v = '1' then r.d := x xor y; end if; return r.d; end function;\nbegin q <= f(a, b, s, u);"),
  'VHDL, a function in a function, its variable declared Z': vhd('a, b, s, u : in std_logic; q : out std_logic', "function f(x, y, g, h : std_logic) return std_logic is\n  function k(i, j : std_logic) return std_logic is variable r : std_logic := 'Z'; begin if j = '1' then r := i; end if; return r; end function;\nbegin if g = '1' then return x; end if; return k(y, h); end function;\nbegin q <= f(a, b, s, u);"),
  "VHDL, a procedure that uses its process's variable": vhd('a, b, s, u : in std_logic; q : out std_logic', "begin process (a, b, s, u) variable k : std_logic; procedure put(g : std_logic) is variable n : std_logic; begin n := g xor b; if n = '1' then k := a; else k := 'Z'; end if; end; begin put(s); if u = '1' then k := b; end if; q <= k; end process;"),
  'VHDL, a procedure': vhd('a, b, s, u : in std_logic; q : out std_logic', "begin process (all) procedure put(signal o : out std_logic; v : std_logic) is begin o <= v; end; begin if s = '1' then put(q, a); elsif u = '1' then put(q, b); else put(q, 'Z'); end if; end process;"),
  "a memory's data bus": vhd('d : in std_logic_vector(3 downto 0); cs, we, oe : in std_logic; io : inout std_logic_vector(3 downto 0); r : out std_logic_vector(3 downto 0)',
    "begin process (all) begin if cs = '0' then io <= (others => 'Z'); elsif we = '1' then io <= d; elsif oe = '1' then io <= std_logic_vector(unsigned(d) + 1); else io <= \"ZZZZ\"; end if; end process; r <= io;"),
};
for (const [name, text] of Object.entries(CHOICES)) {
  test(`#10902 a tri-state with several choices, ${name}: each pin is off when its source is Z`, { timeout: 300000 }, async () => {
    const r = await synth(text);
    assert.deepEqual(r.said.filter(l => !/^Warning: Replacing memory /.test(l)), []);
    assert.ok(r.cells.OBUFT || r.cells.IOBUF, JSON.stringify(r.cells));
    assert.deepEqual(netlist(r), wires(sources(text), r.ports));
  });
}

// ---------------- #10895: a net read in another place, or with several drivers
const READ = n => `signal ${n}: a tri-state net that logic reads is made of logic: it reads 1 when nothing drives it`;
const MANY = n => `signal ${n}: its tri-state drivers are made one, in logic: the OR of those that are on, 1 when none is`;
const NETS = {
  'to two pins': [mod('input a, b, en, output q, r', "wire n;\nassign n = en ? 1'bz : a;\nassign q = n;\nassign r = n;"), "assign q = en ? 1'bz : a; assign r = en ? 1'bz : a;", [], { IBUF: 3, OBUFT: 2 }],
  'an output copied to a second one': [mod('input a, b, en, output q, r', "assign q = en ? 1'bz : a;\nassign r = q;"), "assign q = en ? 1'bz : a; assign r = en ? 1'bz : a;", [], { IBUF: 3, OBUFT: 2 }],
  'to a pin and to logic': [mod('input a, b, en, output q, r', "wire n;\nassign n = en ? 1'bz : a;\nassign q = n;\nassign r = n & b;"), "assign q = en ? 1'bz : a; assign r = b & (a | en);", [`${READ('n')} (line 2)`]],
  'to a pin and to logic, two drivers': [mod('input a, b, en, output q, r', "wire n;\nassign n = en ? 1'bz : a;\nassign n = b ? 1'bz : ~a;\nassign q = n;\nassign r = n & b;"),
    "wire f = en & b, n = f | (~en & a) | (~b & ~a); assign q = f ? 1'bz : n; assign r = n & b;", [`${MANY('n')} (line 2)`]],
  'two drivers of a bit of an inout bus': [mod('input a, b, en, e2, inout [2:0] y, output q', "assign y[1:0] = en ? 2'bz : {a, ~a};\nassign y[2:1] = e2 ? 2'bz : {b, ~b};\nassign q = ^y;"),
    "assign y[0] = en ? 1'bz : ~a; assign y[1] = en & e2 ? 1'bz : (~en & a) | (~e2 & ~b); assign y[2] = e2 ? 1'bz : b; assign q = ^y;", [`${MANY('y')} (line 1)`]],
  'read back by a module, two drivers': [`module pad(input i, t, output o, inout io);\nassign io = t ? 1'bz : i;\nassign o = io;\nendmodule\n${mod('input a, b, en, e2, output q, r', "wire n;\npad u (a, en, q, n);\nassign n = e2 ? 1'bz : b;\nassign r = n;")}`,
    "wire f = en & e2, n = (~en & a) | (~e2 & b); assign q = f ? 1'bz : n; assign r = f ? 1'bz : n;", [`${MANY('n')} (line 6)`]],
  'to logic only': [mod('input a, b, en, output q, r', "wire n;\nassign n = en ? 1'bz : a;\nassign q = n & b;\nassign r = n | b;"), 'assign q = b & (a | en); assign r = a | en | b;', [`${READ('n')} (line 2)`]],
  'an output read by logic': [mod('input a, b, en, output q, r', "assign q = en ? 1'bz : a;\nassign r = q & b;"), "assign q = en ? 1'bz : a; assign r = b & (a | en);", [`${READ('q')} (line 1)`]],
  'to logic only, two drivers': [mod('input a, b, en, e2, output q', "wire n;\nassign n = en ? 1'bz : a;\nassign n = e2 ? 1'bz : b;\nassign q = ~n;"), 'assign q = ~((en & e2) | (~en & a) | (~e2 & b));', [`${MANY('n')} (line 2)`]],
};
for (const [name, [text, rule, said, cells]] of Object.entries(NETS)) {
  test(`#10895 a tri-state net ${name}: as XST makes it`, { timeout: 300000 }, async () => {
    const r = await synth(text);
    assert.deepEqual(r.said, said);
    if (cells) assert.deepEqual(r.cells, cells);
    // (the pins' other drivers are on q and r too: the design's own logic outputs are in conflict with them in both)
    assert.deepEqual(netlist(r), wires([], r.ports, rule));
  });
}

test('#10902 a Z given by a function that cannot be written in place (it assigns a signal, and is called in one choice alone) is not followed: said', () => {
  const d = design(mod('input a, b, s, u, output q, output reg r', "function f(input x, g); begin r = x; f = g ? x : 1'bz; end endfunction\nassign q = s ? f(a, u) : b;"));
  assert.deepEqual(d.diags.filter(x => x.severity === 'error'), []);
  assert.deepEqual(resolveTristates(d).warnings, ['signal q: the synthesis does not follow its tri-state: a pin of it may be driven when it should be off (line 1)']);
});

test("#10902 a process's own variable declared Z: a start value, no tri-state", () => {
  const d = design(vhd('a, s : in std_logic; q : out std_logic', "begin process (a, s) variable r : std_logic := 'Z'; begin if s = '1' then r := a; end if; q <= r; end process;"));
  const r = resolveTristates(d);
  assert.equal(r.design, d);
  assert.deepEqual(r.warnings, []);
});

test('#10895 a design whose tri-states Yosys reads as they are is not touched', () => {
  for (const text of [
    mod('input a, b, output q', 'assign q = a & b;'),
    mod('input a, en, output q', "assign q = en ? 1'bz : a;"),
    mod('input a, en, inout q, output r', "assign q = en ? 1'bz : a;\nassign r = q;"),
    mod('input [3:0] a, input en, inout [3:0] q, output r', "wire [3:0] n;\nassign n = en ? a : 4'bz;\nassign q = n;\nassign r = ^q;"),
    mod('input a, b, en, e2, output [1:0] q', "assign q[0] = en ? 1'bz : a;\nassign q[1] = e2 ? b : 1'bz;"),
    vhd('a, en : in std_logic; q : inout std_logic; r : out std_logic', "begin process (all) begin if en = '1' then q <= a; else q <= 'Z'; end if; end process; r <= q;"),
    vhd('d : in std_logic_vector(3 downto 0); en : in std_logic; q : out std_logic_vector(3 downto 0)', "begin q <= d when en = '1' else (others => 'Z');"),
  ]) {
    const d = design(text), r = resolveTristates(d);
    assert.equal(r.design, d, text);
    assert.deepEqual(r.warnings, []);
  }
});
