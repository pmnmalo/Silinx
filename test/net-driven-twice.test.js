// A net driven twice in a design with no tri-state stops the build (#10415): one driven twice in the source with the design
// checks' error, its net and its two lines, also in a build with no Check Syntax before it; one that only the netlist has,
// which Yosys warned of and went on, as the synthesis's failure. A tri-state bus is built as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { simulationBranch } from '../core/translate-off.js';
import { hintText } from '../core/hints.js';
import { netsDrivenTwice, twiceMessage } from '../packages/silinx-fpga/src/net-drivers.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, diagText, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const v = (text) => [{ path: 't.v', lang: 'verilog', text }];
const PORTS = 'input clk, a, b, e, f';
const multi = (net, lines) => `Multi-source in Unit <t> on signal <${net}>; this signal is connected to multiple drivers (${lines}).`;

test('#10415 the build\'s front end refuses a signal driven twice: the net and both lines, in Verilog and in VHDL', () => {
  assert.deepEqual(flowFrontEnd(v(`module t(${PORTS}, output y);\nassign y = a;\nassign y = b;\nendmodule`), 't').errors, [`t.v:3 ${multi('y', 'lines 2 and 3')}`]);
  const vhd = 'library ieee; use ieee.std_logic_1164.all;\nentity t is port (a, b : in std_logic; y : out std_logic); end;\narchitecture r of t is begin\n  y <= a;\n  y <= b;\nend;';
  assert.deepEqual(flowFrontEnd([{ path: 't.vhd', lang: 'vhdl', text: vhd }], 't').errors, [`t.vhd:5 ${multi('y', 'lines 4 and 5')}`]);
  // (between translate_off and translate_on: the simulation's, no driver)
  assert.deepEqual(flowFrontEnd(v(`module t(${PORTS}, output y);\nassign y = a;\n// synthesis translate_off\nassign y = b;\n// synthesis translate_on\nendmodule`), 't').errors, []);
});

test('#10415 a tri-state bus, slices apart, a wand, a memory of two processes: not refused', () => {
  for (const body of ['output y);\nassign y = e ? a : 1\'bz;\nassign y = f ? b : 1\'bz;', 'output [1:0] y);\nassign y[0] = a;\nassign y[1] = b;', 'output y);\nwand n; assign n = a; assign n = b; assign y = n;',
    'output reg y);\nreg m [0:3];\nalways @(posedge clk) if (e) m[{a, b}] <= a;\nalways @(posedge clk) if (f) m[{b, a}] <= b;\nalways @(posedge clk) y <= m[{a, a}];'])
    assert.deepEqual(flowFrontEnd(v(`module t(${PORTS}, ${body}\nendmodule`), 't').errors, [], body);
});

test('#10415 the nets of Yosys\'s warnings: each once, the design\'s names before the internal ones; none with a tri-state', () => {
  const w = (n) => `Warning: multiple conflicting drivers for t.${n}:`, W = ['\\y [3]', '\\y [2]', '\\u1.n', '$iopadmap$a', '\\u1.n'].map(w);
  assert.deepEqual(netsDrivenTwice('module t(input a, output y);', W), ['y[3]', 'y[2]', 'u1.n']);
  assert.deepEqual(netsDrivenTwice('module t;', [w('$auto$x.cc:1$2')]), ['$auto$x.cc:1$2']);
  assert.deepEqual(netsDrivenTwice('module t;', ['Warning: Replacing memory \\m with list of registers.', 'Suppressed Warning: multiple conflicting drivers for t.\\y:']), []);
  for (const text of ["assign y = e ? a : 1'bz;", "y <= 4'bzzzz;", 'inout wire y', 'OBUFT u1 (.I(a));', 'IOBUF u1 (', 'SB_IO #(', 'BUFT b1 (']) assert.deepEqual(netsDrivenTwice(text, W), [], text);
  for (const text of ["y = 4'b10x0;", "zz = 8'h5a;", 'BUFG u1 (', 'OBUF u2 (']) assert.equal(netsDrivenTwice(text, W).length, 3, text);
});

test('#10415 the message, exactly, and its Portuguese', () => {
  const one = twiceMessage(['y']), four = twiceMessage(['a', 'b', 'c', 'd']);
  assert.equal(one, "the net 'y' of the netlist is driven twice, in a design with no tri-state: the netlist is not the design's");
  assert.equal(four, "4 nets of the netlist are driven twice, 'a', 'b', 'c'…, in a design with no tri-state: the netlist is not the design's");
  assert.equal(t(`synthesis failed: ${one}`), "a síntese falhou: a net 'y' da netlist tem dois drivers, num projeto sem tri-state: a netlist não é a do projeto");
  assert.equal(t(four), "4 nets da netlist têm dois drivers, 'a', 'b', 'c'…, num projeto sem tri-state: a netlist não é a do projeto");
});

test('#10415 the flow: a netlist driven twice stops the synthesis and writes no file; a tri-state one goes on', { timeout: 300000 }, async () => {
  const run = async (text) => {
    const lines = [], files = [];
    // (the flat Verilog given, as if the front end had written a net twice, #10406's fault)
    const io = { sources: () => [], ucf: () => '', yosys: yosysNode, log: (l) => lines.push(l), write: (p) => { files.push(p); return p; }, read: () => null, save: () => {},
      frontEnd: () => ({ errors: [], input: () => ({ text, top: 't', warnings: [] }) }) };
    const r = await runOpenFlow({ top: 't', family: 'spartan3e', device: 'xc3s100e', pkg: 'cp132', part: 'xc3s100e-4-cp132', steps: ['synth'], synthEffort: 'normal' }, io);
    return { r, lines, files };
  };
  const bad = await run('module t(input clk, input a, input b, output reg y);\n  always @(posedge clk) y <= a;\n  always @(posedge clk) y <= b;\nendmodule\n');
  assert.deepEqual([bad.r.ok, bad.r.error, bad.files], [false, "synthesis failed: the net 'y' of the netlist is driven twice, in a design with no tri-state: the netlist is not the design's", []]);
  const bus = await run("module t(input a, input b, input e, input f, output y);\n  assign y = e ? a : 1'bz;\n  assign y = f ? b : 1'bz;\nendmodule\n");
  assert.equal(bus.r.ok, true, bus.r.error);
  assert.ok(bus.files.includes('open/t.json'));
});

// XST's answers (14.7, xc3s100e): the same drivers in one unit are built, others refused. [body, ports] -> the design checks'
const P = 'input clk, a, b, e, f, input [3:0] d', VP = 'clk, a, b, e, f : in std_logic; d : in std_logic_vector(3 downto 0)';
const SUB = 'module s(input i, output o); assign o = i; endmodule\nmodule k(output o); assign o = 1\'b1; endmodule\n';
const V = (body, out = 'output y') => [{ path: 't.v', lang: 'verilog', text: `${SUB}module t(${P}, ${out});\n${body}\nendmodule\n` }];   // (the body from line 4)
const H = (body, decl = '', out = 'y : out std_logic') => [{ path: 't.vhd', lang: 'vhdl',
  text: `library ieee; use ieee.std_logic_1164.all;\nentity t is port (${VP}; ${out}); end t;\narchitecture r of t is ${decl}\nbegin\n${body}\nend r;\n` }];   // (from line 5)
const clk = (s) => `process(clk) begin if rising_edge(clk) then ${s} end if; end process;`;
const checks = (src, more = [], top = 't') => {
  const srcs = [...src, ...more], lib = compile(srcs), d = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...d.diags].filter(x => x.severity === 'error'), []);
  return designChecks(lib, d, { sources: srcs }).filter(x => ['multi-driver', 'mode-in'].includes(x.check)).map(x => `${x.severity} ${x.tool} ${x.line} ${x.message}`);
};
const ERR = (net, l1, l2) => [`error Xst:528 ${l2} ${multi(net, `lines ${l1} and ${l2}`)}`];
const SAME = (net, l1, l2) => [`warning Silinx ${l2} Signal <${net}> of Unit <t> is driven twice (lines ${l1} and ${l2}), by the same thing: one of the two is enough.`];
const REC = "type rt is record m, n : std_logic; end record; signal s : rt;", ARR = 'type q is array (0 to 1) of std_logic_vector(3 downto 0); signal s : q;';
const CASES = [
  // built by XST: a warning
  ['the same constant', V("assign y = 1'b1;\nassign y = 1'b1;"), SAME('y', 4, 5)],
  ['the same constant, VHDL', H("y <= '1';\ny <= '1';"), SAME('y', 5, 6)],
  ['the same input', V('assign y = a;\nassign y = a;'), SAME('y', 4, 5)],
  ['the same input, VHDL', H('y <= a;\ny <= a;'), SAME('y', 5, 6)],
  ['the same expression', V('assign y = a & b;\nassign y = a & b;'), SAME('y', 4, 5)],
  ['the same register in two processes', H(`${clk('y <= a;')}\n${clk('y <= a;')}`), SAME('y', 5, 6)],
  ['slices that overlap on the same bits', V('assign y[2:0] = d[2:0];\nassign y[3:2] = d[3:2];', 'output [3:0] y'), SAME('y', 4, 5)],
  ['a net nobody reads', V('wire n;\nassign n = a;\nassign n = b;\nassign y = e;'), ['warning Silinx 6 Signal <n> of Unit <t> is driven twice (lines 5 and 6), and nothing reads it.']],
  // refused by XST: an error
  ['the same constant from two instances', V('k u1(y);\nk u2(y);'), ERR('y', 2, 2)],
  ['constants 0 and 1', V("assign y = 1'b0;\nassign y = 1'b1;"), ERR('y', 4, 5)],
  ['constants 0 and 1, VHDL', H("y <= '0';\ny <= '1';"), ERR('y', 5, 6)],
  ['a constant and a signal', V("assign y = 1'b1;\nassign y = a;"), ERR('y', 4, 5)],
  ['a variable index twice', V('assign y[d[1:0]] = a;\nassign y[d[3:2]] = b;', 'output [3:0] y'), ERR('y', 4, 5)],
  ['an input driven from inside', V('s u1(a, y);\nassign a = b;'), ['error Xst:871 5 Invalid use of input signal <a> as target.']],
  ['an inout with no Z', V('assign y = a;\nassign y = b;', 'inout y'), ERR('y', 4, 5)],
  ['a tri-state beside a plain driver', V("assign y = e ? a : 1'bz;\nassign y = b;"), ERR('y', 4, 5)],
  ["'H' beside 'Z'", H("y <= 'H';\ny <= a when e = '1' else 'Z';"), ERR('y', 5, 6)],
  ["a record's field", H('s.m <= a;\ns.n <= b;\ns.m <= e;\ny <= s.m and s.n;', REC), ERR('s.m', 5, 7)],
  ["an array's element", H('s(0) <= d;\ns(1) <= not d;\ns(0) <= "0101";\ny <= s(0)(0) and s(1)(1);', ARR), ERR('s(0)', 5, 7)],
  ["an array's element, clocked", H(`${clk('s(0) <= d; s(1) <= not d;')}\n${clk('s(0) <= "0101";')}\ny <= s(0)(0) and s(1)(1);`, ARR), ERR('s(0)', 5, 6)],
  ['an integer', H("n <= 1 when a = '1' else 2;\nn <= 3 when b = '1' else 2;\ny <= '1' when n = 1 else '0';", 'signal n : integer range 0 to 3;'), ERR('n', 5, 6)],
  // not proved the same: the error stays
  ['the same latch twice', H("y <= a when e = '1';\ny <= a when e = '1';"), ERR('y', 5, 6)],
  ['one clock edge and the other', V('always @(posedge clk) y <= a;\nalways @(negedge clk) y <= a;', 'output reg y'), ERR('y', 4, 5)],
  ['slices that overlap on other bits', V('assign y[2:0] = d[2:0];\nassign y[3:2] = d[1:0];', 'output [3:0] y'), ERR('y', 4, 5)],
  // no drivers in conflict: nothing
  ["a record's fields, each once", H('s.m <= a;\ns.n <= b;\ny <= s.m and s.n;', REC), []],
  ['a tri-state bus, one of its drivers a copy', V("wire n;\nassign n = e ? a : 1'bz;\nassign y = n;\nassign y = f ? b : 1'bz;"), []],
  ['an array of registers written by two processes at variable indices', V('reg m [0:3];\nalways @(posedge clk) if (e) m[d[1:0]] <= a;\nalways @(posedge clk) if (f) m[d[3:2]] <= b;\nalways @(posedge clk) y <= m[d[1:0]];', 'output reg y'), []],
];

test('#10415 the design checks and the build give XST\'s answer, one and the same', () => {
  for (const [what, src, expected] of CASES) {
    assert.deepEqual(checks(src), expected, what);
    const errors = expected.filter(e => e.startsWith('error')).map(e => e.replace(/^error \S+ (\d+) /, `${src[0].path}:$1 `));
    assert.deepEqual(flowFrontEnd(src, 't').errors, errors, `${what}: the build`);
  }
});

test('#10415 of two drivers that are the same the synthesis gets one', () => {
  const count = (src) => (flowFrontEnd(src, 't').input().text.match(/\bassign y\b|\by <= /g) || []).length;
  for (const what of ['the same expression', 'the same register in two processes']) {
    const [, src] = CASES.find(c => c[0] === what), once = [{ ...src[0], text: src[0].text.split('\n').filter((l, i, all) => all.indexOf(l) === i || !l).join('\n') }];
    assert.equal(count(src), count(once), what);
  }
});

test('#10415 under a test bench the resolved nets are simulated; two plain drivers are still an error', () => {
  const tb = (out) => [{ path: 'tb.v', lang: 'verilog', role: 'sim', text: `module tb; reg clk = 0, a = 0, b = 1, e = 0, f = 0; reg [3:0] d = 0; ${out} y; t u(clk, a, b, e, f, d, y); endmodule\n` }];
  const of = (what) => CASES.find(c => c[0] === what)[1];
  assert.deepEqual(checks(of('a tri-state beside a plain driver'), tb('wire'), 'tb'), []);
  assert.deepEqual(checks(of("'H' beside 'Z'"), tb('wire'), 'tb'), []);
  assert.deepEqual(checks(of('constants 0 and 1'), tb('wire'), 'tb'), ERR('y', 4, 5).map(m => m.replace('<t>', '<tb>')));   // (the net is the test bench's)
});

test('#10415 the simulation\'s branch of a file, its macro defined between translate_off and translate_on: no driver', () => {
  const text = (off, on) => `${off}\n\`define SIM_T\n${on}\nmodule t(input a, b, output y);\n\`ifdef SIM_T\nassign y = 1'b1;\nassign y = a ? 1'b1 : 1'bz;\n\`else\nassign y = a;\n\`endif\nendmodule`;
  const model = text('// synthesis translate_off', '// synthesis translate_on'), plain = text('', '');
  const src = (t) => [{ path: 't.v', lang: 'verilog', text: t }];
  assert.deepEqual(checks(src(model)), []);
  assert.deepEqual(flowFrontEnd(src(model), 't').errors, []);
  assert.deepEqual(checks(src(plain)), ERR('y', 6, 7));   // (a macro synthesis has too)
  assert.deepEqual(flowFrontEnd(src(plain), 't').errors, [`t.v:7 ${multi('y', 'lines 6 and 7')}`]);
  const lines = (t) => t.split('\n').map((_, i) => i + 1).filter(simulationBranch(t));
  assert.deepEqual([lines(model), lines(plain)], [[6, 7], []]);
  // (the other way round, one inside another, a macro of neither, an `elsif)
  const head = '// synthesis translate_off\n`define S\n// synthesis translate_on\n';
  assert.deepEqual(lines(`${head}\`ifndef S\nx\n\`else\ny\n\`endif\nz`), [7]);
  assert.deepEqual(lines(`${head}\`ifdef S\n\`ifdef Q\nx\n\`else\ny\n\`endif\n\`endif\nz`), [6, 8]);
  assert.deepEqual(lines(`${head}\`ifdef Q\nx\n\`elsif S\ny\n\`else\nz\n\`endif`), [7]);
});

test('#10415 two expressions of thousands of operators, a choice as deep: no stack overflow', () => {
  const chain = Array.from({ length: 3000 }, () => 'a').join(' ^ '), pick = `${'e ? a : '.repeat(3000)}b`;
  for (const x of [chain, pick]) assert.equal(checks(V(`assign y = ${x};\nassign y = ${x};`)).length, 1);
});

test('#10415 the design checks\' new messages in Portuguese, and their help', () => {
  assert.equal(diagText('Signal <y> of Unit <t> is driven twice (lines 4 and 5), by the same thing: one of the two is enough.'), 'O sinal <y> da unidade <t> é comandado duas vezes (linhas 4 e 5), pela mesma coisa: uma das duas basta.');
  assert.equal(diagText('Signal <n> of Unit <t> is driven twice (a.v line 5 and b.v line 6), and nothing reads it.'), 'O sinal <n> da unidade <t> é comandado duas vezes (a.v linha 5 e b.v linha 6), e nada o lê.');
  assert.equal(diagText('Invalid use of input signal <a> as target.'), 'Uso inválido do sinal de entrada <a> como destino.');
  assert.match(hintText({ check: 'multi-driver', message: 'Signal <y> of Unit <t> is driven twice (lines 4 and 5), by the same thing: one of the two is enough.' }).fix, /^Delete one of the two assignments of 'y'/);
  assert.match(hintText({ check: 'mode-in', message: 'Invalid use of input signal <a> as target.' }).explain, /^'a' is an input port/);
});

// #10744: the bits that a part of a vector is: [what, source, the bits refused or not]
const Z = 'output [7:0] z', IN = 'input clk, a, b, input [1:0] s, input [7:0] w';
const S7 = (body, out = Z) => [{ path: 't.sv', lang: 'verilog', text: `module inv(input [1:0] d, output [1:0] q); assign q = ~d; endmodule\nmodule t(${IN}, ${out});\n${body}\nendmodule\n` }];
const H7 = (body, decl = '') => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity t is generic (g : integer := 4); port (clk, a, b : in std_logic; s : in std_logic_vector(1 downto 0); w : in std_logic_vector(7 downto 0); z : out std_logic_vector(7 downto 0)); end;\narchitecture r of t is ${decl} begin\n${body}\nend;\n` }];
const each = 'always @(posedge clk)', REG = 'output reg [7:0] z', PAIR = 'typedef struct packed { logic [3:0] h, l; } st; st q; assign z = q;', TWO = 'logic [1:0][3:0] q; assign z = q;';
const NIBBLES = 'type n is array (0 to 1) of std_logic_vector(3 downto 0); signal q : n;';
const APART = [
  ['+: at a constant, by an instance', S7('assign z[1:0] = {2{a}}; assign z[7:4] = 0;\ninv u(.d(z[0 +: 2]), .q(z[2 +: 2]));')],
  ['-: at a constant', S7('assign z[7 -: 4] = w[3:0];\nassign z[3 -: 4] = w[7:4];')],
  ['+: at a genvar', S7('assign z[1:0] = {2{a}};\ngenvar i; generate for (i = 0; i < 3; i = i + 1) begin : g assign z[2 * (i + 1) +: 2] = ~z[2 * i +: 2]; end endgenerate')],
  ['-: at a genvar, by an instance', S7('assign z[1:0] = {2{a}};\ngenvar i; generate for (i = 0; i < 3; i = i + 1) begin : g inv u(.d(z[2 * i + 1 -: 2]), .q(z[2 * i + 3 -: 2])); end endgenerate')],
  ['+: at a parameter and a function', S7('localparam P = 4; function integer f(input integer n); f = n * 2; endfunction\nassign z[P +: 4] = w[3:0];\nassign z[0 +: f(2)] = w[7:4];')],
  ['ascending', S7('wire [0:7] q; assign z = q;\nassign q[0 +: 4] = w[3:0];\nassign q[7 -: 4] = w[7:4];')],
  ['a range that does not start at 0', S7('wire [11:4] q; assign z = q;\nassign q[4 +: 4] = w[3:0];\nassign q[11 -: 4] = w[7:4];')],
  ['a loop\'s bits beside others', S7(`integer i;\n${each} for (i = 0; i < 4; i = i + 1) z[i] <= w[i];\n${each} z[7:4] <= w[7:4];`, REG)],
  ['two loops of +:', S7(`integer i, j;\n${each} for (i = 0; i < 2; i = i + 1) z[2 * i +: 2] <= w[2 * i +: 2];\n${each} for (j = 2; j < 4; j = j + 1) z[2 * j +: 2] <= w[2 * j +: 2];`, REG)],
  ['parts of a packed array\'s element', S7(`${TWO}\nassign q[0][1:0] = w[1:0];\nassign q[0][2 +: 2] = w[3:2];\nassign q[1] = w[7:4];`)],
  ['a packed array\'s element in a loop', S7(`${TWO}\nalways_comb for (int i = 0; i < 1; i++) q[i] = w[3:0];\nassign q[1] = w[7:4];`)],
  ['parts of a packed structure\'s field', S7(`${PAIR}\nassign q.h = w[7:4];\nassign q.l[1:0] = w[1:0];\nassign q.l[2 +: 2] = w[3:2];`)],
  ['a structure\'s field in a loop', S7(`${PAIR}\nalways_comb for (int i = 0; i < 4; i++) q.l[i] = w[i];\nassign q.h = w[7:4];`)],
  ['parts of an unpacked array\'s element', S7('logic [3:0] q [0:1]; assign z = {q[1], q[0]};\nassign q[0][0 +: 2] = w[1:0];\nassign q[0][2 +: 2] = w[3:2];\nassign q[1] = w[7:4];')],
  ['VHDL, slices at a generic', H7('z(g - 1 downto 0) <= w(3 downto 0);\nz(7 downto g) <= w(7 downto 4);')],
  ['VHDL, slices at a generate\'s index', H7('l : for i in 0 to 3 generate z(2 * i + 1 downto 2 * i) <= w(2 * i + 1 downto 2 * i); end generate;')],
  ['VHDL, a loop\'s bits beside others', H7(`${clk('for i in 0 to 3 loop z(i) <= w(i); end loop;')}\n${clk('z(7 downto 4) <= w(7 downto 4);')}`)],
  ['VHDL, a loop\'s slices beside others', H7('process(w) begin for i in 0 to 1 loop z(2 * i + 1 downto 2 * i) <= w(2 * i + 1 downto 2 * i); end loop; end process;\nz(7 downto 4) <= w(7 downto 4);')],
  ['VHDL, a slice of a slice', H7('z(7 downto 4)(7 downto 6) <= w(7 downto 6);\nz(5 downto 0) <= w(5 downto 0);')],
  ['VHDL, slices of an alias', H7('h(3 downto 2) <= w(7 downto 6);\nh(1 downto 0) <= w(5 downto 4);\nz(3 downto 0) <= w(3 downto 0);', 'alias h : std_logic_vector(3 downto 0) is z(7 downto 4);')],
  ['VHDL, slices of an array\'s element', H7('z <= q(1) & q(0);\nq(0)(1 downto 0) <= w(1 downto 0);\nq(0)(3 downto 2) <= w(3 downto 2);\nq(1) <= w(7 downto 4);', NIBBLES)],
];
const SHARED = [
  ['+: over a bit', S7('assign z[0 +: 4] = w[3:0];\nassign z[3 +: 5] = ~w[7:3];'), ['z', 3, 4]],
  ['-: over a bit', S7('assign z[7 -: 4] = w[3:0];\nassign z[4 -: 5] = w[7:3];'), ['z', 3, 4]],
  ['+: at a genvar, each over the next', S7('genvar i;\ngenerate for (i = 0; i < 3; i = i + 1) begin : g assign z[2 * i +: 3] = {3{w[i]}}; end endgenerate'), ['z', 4, 4]],
  ['+: and the whole', S7('assign z = w;\nassign z[2 +: 2] = ~w[1:0];'), ['z', 3, 4]],
  ['a loop\'s bits and the whole', S7(`integer i;\n${each} for (i = 0; i < 4; i = i + 1) z[i] <= w[i];\n${each} z <= ~w;`, REG), ['z', 4, 5]],
  ['an index of 3 bits, twice', S7(`${each} z[w[2:0]] <= a;\n${each} z[w[5:3]] <= b;`, REG), ['z', 3, 4]],
  ['parts of a packed array\'s element', S7(`${TWO}\nassign q[1] = w[7:4];\nassign q[0][2:0] = w[2:0];\nassign q[0][2 +: 2] = ~w[3:2];`), ['q', 5, 6]],
  ['a packed structure\'s field', S7(`${PAIR}\nassign q.l = w[3:0];\nassign q.h = w[7:4];\nassign q.h[1 +: 2] = ~w[5:4];`), ['q', 5, 6]],
  ['VHDL, slices at a generic', H7('z(g downto 0) <= not w(4 downto 0);\nz(7 downto g) <= w(7 downto 4);'), ['z', 4, 5]],
  ['VHDL, an index of 3 bits and the whole', H7(`${clk('z(to_integer(unsigned(w(2 downto 0)))) <= a;')}\n${clk('z <= w;')}`), ['z', 4, 5]],
];

test('#10744 parts of a vector apart are no net driven twice: +:, -:, a genvar\'s, a loop\'s, a part of a part, in the checks and in the build', () => {
  for (const [what, src] of APART) {
    assert.deepEqual(checks(src), [], what);
    assert.deepEqual(flowFrontEnd(src, 't').errors, [], `${what}: the build`);
  }
});

// (a correct design, which the Silinx toolchain does not build yet, #11343: without the refusal the build stops at its netlist, "4 nets of the
// netlist are driven twice", with no line, and beside an inout it went on, with the upper half constant)
test('#10744, #11336 an index of 2 bits beside the upper half: no error of the checks; clocked, the registers are of all the bits, and the build refuses it', () => {
  const src = S7(`${each} z[s] <= a;\n${each} z[7:4] <= w[7:4];`, REG), comb = S7(`always @* begin z[3:0] = 0; z[s] = a; end\nalways @* z[7:4] = w[7:4];`, REG);
  assert.deepEqual([checks(src), flowFrontEnd(src, 't').errors], [[], [`t.sv:4 ${multi('z', 'lines 3 and 4')}`]]);
  assert.deepEqual([checks(comb), flowFrontEnd(comb, 't').errors], [[], []]);
});

test('#10744 those that share a bit are refused, with both lines', () => {
  for (const [what, src, [net, l1, l2]] of SHARED) {
    assert.deepEqual(checks(src), ERR(net, l1, l2), what);
    assert.deepEqual(flowFrontEnd(src, 't').errors, [`${src[0].path}:${l2} ${multi(net, `lines ${l1} and ${l2}`)}`], `${what}: the build`);
  }
});
