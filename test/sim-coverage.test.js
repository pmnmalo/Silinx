// The simulator's code coverage (#8661, packages/silinx-hdl/src/sim-coverage.js): the statements run, the branches taken
// and the ports' toggles per instance, in VHDL and in Verilog, against counts made by hand from each test bench's
// timeline; a restart counting again; a run with coverage the same as one without.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { simCoverage } from '../packages/silinx-hdl/src/sim-coverage.js';

function simOf(files, top) {
  const lib = compile(Object.entries(files).map(([p, text]) => ({ path: p, text })));
  const design = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...design.diags].filter(d => d.severity === 'error'), []);
  return new Simulator(design, {});
}
// the counts of a unit as `line:kind=count` (statements and branches) and `port=rise/fall` (toggles, bit 0 first)
const counts = (u) => ({
  statements: u.statements.items.map(s => `${s.line}:${s.kind}=${s.count}`),
  branches: u.branches.items.map(b => `${b.line}:${b.kind}${b.implicit ? '*' : ''}=${b.count}`),
  toggles: u.toggles.ports.map(p => `${p.name}=${p.rise.join(',')}/${p.fall.join(',')}`),
});
const totals = (u) => [u.statements.hit, u.statements.total, u.branches.hit, u.branches.total, u.toggles.hit, u.toggles.total];

// a 2-bit counter with a synchronous reset and an enable; the clock's rising edges at 5, 15, … 65 ns (7), the run ends
// at 72 ns: rst is 1 at the first edge only, en is 0 at the next two (15, 25) and 1 at the last four (35 … 65)
const COUNTER_V = `module cnt(input clk, input rst, input en, output reg [1:0] q);
  always @(posedge clk)
    if (rst) q <= 0;
    else if (en) q <= q + 1;
endmodule
module tb;
  reg clk = 0, rst = 1, en = 0; wire [1:0] q;
  cnt u(.clk(clk), .rst(rst), .en(en), .q(q));
  always #5 clk = ~clk;
  initial begin
    #12 rst = 0;
    #20 en = 1;
    #40 $finish;
  end
endmodule
`;

test('Verilog: the statements, the if chain\'s arms (its implicit else) and the ports\' toggles, counted by hand', () => {
  const sim = simOf({ 'c.v': COUNTER_V }, 'tb');
  const cov = simCoverage(sim);
  sim.run(1e6);
  const { instances } = cov.result();
  assert.deepEqual(instances.map(u => [u.path, u.module, u.file, u.lang]), [['tb', 'tb', 'c.v', 'verilog'], ['tb.u', 'cnt', 'c.v', 'verilog']]);
  const u = instances[1];
  assert.deepEqual(counts(u), {
    // the if at each of the 7 edges; q <= 0 at the first; q <= q + 1 at the last four
    statements: ['3:if=7', '3:asg=1', '4:asg=4'],
    // rst at 5 ns; en at 35 … 65; neither at 15 and 25 (the else the source has not)
    branches: ['3:if=1', '4:elsif=4', '4:else*=2'],
    // clk: 7 rises, 7 falls; rst falls once; en rises once; q: x, then 0, 1, 2, 3, 0 (bit 0: 0→1→0→1→0, bit 1: 0→1→0)
    toggles: ['clk=7/7', 'rst=0/1', 'en=1/0', 'q=2,1/2,1'],
  });
  assert.deepEqual(totals(u), [3, 3, 3, 3, 8, 10]);
  // the test bench: its statements; no port, no branch
  assert.deepEqual(totals(instances[0]), [8, 8, 0, 0, 0, 0]);
  assert.deepEqual(counts(instances[0]).statements, ['9:delay=15', '9:asg=14', '11:delay=1', '11:asg=1', '12:delay=1', '12:asg=1', '13:delay=1', '13:sys=1']);
});

// a selector with a case (its others never taken) and a function called with a signal; s is "00" at 0 ns, "01" at 10, "10"
// at 20: the process runs 3 times
const SEL_VHD = `library ieee; use ieee.std_logic_1164.all;
entity sel is port (s : in std_logic_vector(1 downto 0); y : out std_logic); end sel;
architecture rtl of sel is
  function inv(b : std_logic) return std_logic is
  begin
    if b = '1' then return '0';
    else return '1';
    end if;
  end function;
begin
  process (s) begin
    case s is
      when "00" => y <= '0';
      when "01" => y <= inv(s(1));
      when "10" => y <= inv('0');
      when others => y <= 'X';
    end case;
  end process;
end rtl;
`;
const SEL_TB = `library ieee; use ieee.std_logic_1164.all;
entity tb is end tb;
architecture t of tb is signal s : std_logic_vector(1 downto 0) := "00"; signal y : std_logic;
begin
  u: entity work.sel port map (s, y);
  process begin
    wait for 10 ns; s <= "01";
    wait for 10 ns; s <= "10";
    wait;
  end process;
end t;
`;

test('VHDL: a case\'s items and its others, a function\'s statements and arms, toggles from known values only', () => {
  const sim = simOf({ 'sel.vhd': SEL_VHD, 'tb.vhd': SEL_TB }, 'tb');
  const cov = simCoverage(sim);
  sim.run(1e6);
  const u = cov.result().instances.find(x => x.path === 'tb.u');
  assert.deepEqual(counts(u), {
    // the case at 0, 10 and 20 ns, one item each; the function inv(s(1)) once (s(1) = '0': its else), inv('0') folded
    // at elaboration (never run: not counted)
    statements: ['12:case=3', '13:asg=1', '14:asg=1', '15:asg=1', '16:asg=0', '6:if=1', '6:ret=0', '7:ret=1'],
    branches: ['13:when=1', '14:when=1', '15:when=1', '16:others=0', '6:if=0', '7:else=1'],
    // s: 00 → 01 → 10 (bit 0 rises, then falls; bit 1 rises); y: U → 0 (no toggle), → 1 at 10 ns, stays 1
    toggles: ['s=1,1/1,0', 'y=1/0'],
  });
  assert.deepEqual(totals(u), [6, 8, 4, 6, 4, 6]);
});

test('a case with no others: its implicit others counted when no choice matches', () => {
  const V = `module m(input [1:0] s, output reg y);
  always @* begin
    y = 0;
    case (s)
      2'd1: y = 1;
      2'd2: y = 1;
    endcase
  end
endmodule
module tb; reg [1:0] s = 0; wire y; m u(.s(s), .y(y));
  initial begin #1 s = 1; #1 s = 3; #1 s = 2; end
endmodule
`;
  const sim = simOf({ 'm.v': V }, 'tb');
  const cov = simCoverage(sim);
  sim.run(1e6);
  const u = cov.result().instances.find(x => x.path === 'tb.u');
  // s = 0 (at 0 ns) and 3 (at 2 ns): no item; 1 at 1 ns; 2 at 3 ns
  assert.deepEqual(counts(u).branches, ['5:when=1', '6:when=1', '4:others*=2']);
  assert.deepEqual(counts(u).statements, ['3:asg=4', '4:case=4', '5:asg=1', '6:asg=1']);
});

test('a restart counts again from none; a run with coverage is the same run as one without', () => {
  const plain = simOf({ 'c.v': COUNTER_V }, 'tb');
  plain.run(1e6);
  const sim = simOf({ 'c.v': COUNTER_V }, 'tb');
  const cov = simCoverage(sim);
  assert.equal(simCoverage(sim), cov);   // (one collector per simulator)
  sim.run(1e6);
  const first = cov.result();
  assert.deepEqual(sim.log.map(e => e.text), plain.log.map(e => e.text));
  assert.equal(sim.now, plain.now);
  sim.reset();
  assert.deepEqual(totals(cov.result().instances[1]), [0, 3, 0, 3, 0, 10]);
  sim.run(1e6);
  assert.deepEqual(cov.result(), first);
  cov.detach();
  assert.equal(sim.cov, null);
  sim.reset(); sim.run(1e6);   // (a collector let go counts no more: its counts kept as they were)
  assert.deepEqual(cov.result(), first);
});

test('no implicit others where the choices are every value: a VHDL case, a Verilog case of all its values', () => {
  const VHD = `library ieee; use ieee.std_logic_1164.all;
entity e is port (s : in std_logic; y : out std_logic); end e;
architecture rtl of e is
  type t is (A, B);
  signal st : t := A;
begin
  process (s, st) begin
    case st is
      when A => y <= s;
      when B => y <= '0';
    end case;
  end process;
end rtl;
`;
  const V = `module m(input [1:0] s, output reg y);
  always @* case (s) 2'd0, 2'd1: y = 0; 2'd2: y = 1; 2'd3: y = 0; endcase
endmodule
module tb; reg [1:0] s = 0; wire y; m u(.s(s), .y(y)); wire q; e v(.s(s[0]), .y(q)); endmodule
`;
  const sim = simOf({ 'e.vhd': VHD, 'm.v': V }, 'tb');
  const cov = simCoverage(sim);
  sim.run(1e6);
  const units = cov.result().instances;
  assert.deepEqual(counts(units.find(x => x.path === 'tb.u')).branches, ['2:when=1', '2:when=0', '2:when=0']);
  assert.deepEqual(counts(units.find(x => x.path === 'tb.v')).branches, ['9:when=1', '10:when=0']);
});
