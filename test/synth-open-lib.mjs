// The open synthesis's tests' helpers (#6991, #9257: shared by test/synth-open.test.js, test/synth-open-2.test.js and
// test/synth-open-memories.test.js, each file within a test file's 15 minutes).
import { compile, elaborate } from '../core/compile.js';
import { synthesizeOpen as synthesizeOpenAll } from '../core/synth-front.js';

// Normal's own synthesis (its mappings on these small designs), not a small design's as at High (SMALL_RULE, #652: its
// own test in open-flow-core.test.js)
export const synthesizeOpen = (d, o = {}) => synthesizeOpenAll(d, { smallRule: { maxLuts: -1 }, ...o });
// a VHDL design elaborated
export const design = (text, top) => elaborate(compile([{ path: 'd.vhd', lang: 'vhdl', text }]), top);
// a netlist's cell: its ports' directions and connections
export const cell = (type, ins, outs) => ({ type, port_directions: { ...Object.fromEntries(Object.keys(ins).map(p => [p, 'input'])), ...Object.fromEntries(Object.keys(outs).map(p => [p, 'output'])) },
  connections: { ...Object.fromEntries(Object.entries(ins).map(([p, b]) => [p, [b]])), ...Object.fromEntries(Object.entries(outs).map(([p, b]) => [p, [b]])) } });

// the search for state machines (#539, #652: its runs at Normal too), and for the comparisons to map as logic (#3097),
// apart from the runs the tests count
export const FSM_PROBE = /silinx_fsm_(pre|forced)\.il|silinx_cmp\.json/;

// a 4-bit counter with an enable and an asynchronous reset
export const COUNTER = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity counter is port (clk, rst, en : in std_logic; q : out std_logic_vector(3 downto 0)); end counter;
architecture rtl of counter is
  signal c : unsigned(3 downto 0) := (others => '0');
begin
  process (clk, rst) begin
    if rst = '1' then c <= (others => '0');
    elsif rising_edge(clk) then if en = '1' then c <= c + 1; end if; end if;
  end process;
  q <= std_logic_vector(c);
end rtl;
`;
// a comparator written as a chain of gates (24 bits)
export const CHAIN = `module chain(input clk, input [23:0] a, input [23:0] b, output reg gt);
  reg [23:0] ra, rb;
  integer i;
  reg g;
  always @* begin
    g = 1'b0;
    for (i = 0; i < 24; i = i + 1) g = (ra[i] & ~rb[i]) | (~(ra[i] ^ rb[i]) & g);
  end
  always @(posedge clk) begin ra <= a; rb <= b; gt <= g; end
endmodule
`;
