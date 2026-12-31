// What a task, a void function or a procedure reads by its name, or is given in its call, is read by the process that calls it (#11913): Check Syntax
// does not say that such an input or signal is never used; the bits of a bus that nothing reads it still does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hdlCheck } from '../core/hdl-check.js';

const said = (path, text) => hdlCheck({ path, sources: [{ path, lang: path === 't.vhd' ? 'vhdl' : 'verilog', text }], lint: true }).diags.map(d => `${d.severity} ${d.line}: ${d.message}`);
const vhdl = (ports, decls, body) => said('t.vhd', `library ieee; use ieee.std_logic_1164.all;\nentity t is port (${ports}); end;\narchitecture r of t is\n${decls}\nbegin\n${body}\nend;`);
// a clocked process that calls the procedure p, of this body
const clocked = (ports, body, { decls = '', first = '', more = '', call = 'p', head = 'procedure p is' } = {}) => vhdl(`clk : in std_logic; ${ports}`, decls, `${first} process (clk) ${head} begin ${body} end; begin if rising_edge(clk) then ${call}; ${more} end if; end process;`);
const unused = x => `warning 2: Input <${x}> is never used.`, trimmed = x => `warning 4: Signal <${x}> is assigned but never used. This unconnected signal will be trimmed during the optimization process.`;

test('#11913 an input that only a task, a void function or a procedure reads has no warning', () => {
  assert.deepEqual(said('t.v', 'module t(input a, input c, output reg y);\n  task p; y = c ^ a; endtask\n  always @(a or c) p();\nendmodule'), []);
  assert.deepEqual(said('t.sv', 'module t(input clk, input a, output logic y);\n  function void p(); y = a; endfunction\n  always_ff @(posedge clk) p();\nendmodule'), []);
  assert.deepEqual(vhdl('a, c : in std_logic; y : out std_logic', '', 'process (a, c) procedure p is begin y <= a xor c; end; begin p; end process;'), []);
  assert.deepEqual(clocked('a : in std_logic; y : out std_logic', 'q;', { head: 'procedure q is begin y <= a; end; procedure p is' }), [], 'by one that it calls');
  assert.deepEqual(clocked('v : in std_logic_vector(3 downto 0); n : in integer range 0 to 3; y : out std_logic', 'y <= v(n);'), [], 'an index too');
});

test('#11913 a signal that only a procedure reads is not said to be trimmed, and its bits that nothing assigns are said', () => {
  const ports = 'a : in std_logic; y : out std_logic';
  assert.deepEqual(clocked(ports, 'y <= k;', { decls: 'signal k : std_logic;', first: 'k <= not a;' }), []);
  assert.deepEqual(clocked('y : out std_logic', 'y <= k;', { decls: 'signal k : std_logic;' }), ['warning 4: Signal <k> is used but never assigned. This sourceless signal will be automatically connected to value GND.']);
  assert.deepEqual(clocked('a : in std_logic; y : out std_logic_vector(1 downto 0)', 'y <= k;', { decls: 'signal k : std_logic_vector(1 downto 0);', first: 'k(0) <= a;' }), ['warning 4: Signal <k<1>> is used but never assigned. This sourceless signal will be automatically connected to value 0.']);
});

test('#11913 of a bus, the bits that a call is given or that the procedure reads are used, the others not', () => {
  const ports = 'v : in std_logic_vector(3 downto 0); y, z : out std_logic';
  assert.deepEqual(clocked(ports, 'y <= v(1);', { more: 'z <= v(0);' }), [unused('v<3:2>')]);
  assert.deepEqual(clocked(ports, 'y <= x;', { head: 'procedure p(x : std_logic) is', call: 'p(v(1))', more: 'z <= v(0);' }), [unused('v<3:2>')]);
  assert.deepEqual(said('t.v', 'module t(input clk, input [1:0] v, output reg y, z);\n  task p(input x); y <= x; endtask\n  always @(posedge clk) begin p(v[1]); z <= v[0]; end\nendmodule'), []);
});

test('#11913 what no call reaches is still said', () => {
  assert.deepEqual(clocked('a, b : in std_logic; y : out std_logic', 'y <= a;', { decls: 'signal k : std_logic;', first: 'k <= not b;' }), [trimmed('k')]);
  assert.deepEqual(clocked('a, b : in std_logic; y : out std_logic', 'y <= a;', { call: 'y <= b' }), [unused('a')], 'a procedure that nothing calls');
});

test('#11913 a signal of two drivers that only a procedure or a task reads is an error, as one that the process reads', () => {
  const multi = (at, lines) => `error ${at}: Multi-source in Unit <t> on signal <k>; this signal is connected to multiple drivers (lines ${lines}).`;
  const two = { decls: 'signal k : std_logic;', first: "k <= '0';\nk <= '1';" };
  assert.deepEqual(clocked('y : out std_logic', 'y <= k;', two), [multi(7, '6 and 7')]);
  assert.deepEqual(clocked('y : out std_logic', "y <= '0';", { ...two, more: 'y <= k;' }), [multi(7, '6 and 7')], 'read by the process: the same');
  assert.deepEqual(said('t.v', "module t(input clk, output reg y);\n  wire k;\n  assign k = 1'b0;\n  assign k = 1'b1;\n  task p; y <= k; endtask\n  always @(posedge clk) p();\nendmodule"), [multi(4, '3 and 4')]);
});
