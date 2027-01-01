// The designs of the Pano Logic G2's two parts for ISE (#12105): a blink on the board's clock, button and LEDs, in VHDL and in
// Verilog, and the 12 FPGA examples, whose switches and display the board lacks, on the chip alone, on free pins (they try the
// part, never to be loaded on the board). Read by test/boards-panologic-g2.test.js, test/mcp-panologic-g2.test.js and, built by
// ISE, test/ise/examples.test.js.
import { compile, elaborate } from '../core/compile.js';
import { boardConstraintsFile, ucfPort } from '../core/board-constraints.js';
import { resolveBoard } from '../core/devices.js';
import { topForBoard } from '../core/board-generics.js';
import { EXAMPLES, example, exampleDesign, exampleUcf } from './examples-lib.mjs';
import { MICRO80_S6_WARNINGS } from './ise-micro80-warnings.mjs';

// the light goes on a step at each fourth clock, its button (active low) clearing it
export const BLINK = {
  vhdl: { file: 'blink.vhd', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity blink is
  generic (TOP : positive := 24);
  port (clk, btn : in std_logic; led : out std_logic_vector(2 downto 0));
end blink;
architecture rtl of blink is
  signal n : unsigned(TOP + 2 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if btn = '0' then n <= (others => '0'); else n <= n + 1; end if;
    end if;
  end process;
  led <= std_logic_vector(n(TOP + 2 downto TOP));
end rtl;
`, tb: 'tb_blink.vhd', bench: `library ieee; use ieee.std_logic_1164.all;
entity tb_blink is end tb_blink;
architecture sim of tb_blink is
  signal clk, btn : std_logic := '0';
  signal led : std_logic_vector(2 downto 0);
begin
  uut: entity work.blink generic map (TOP => 2) port map (clk => clk, btn => btn, led => led);
  process
    procedure ticks (n : integer) is begin
      for i in 1 to n loop clk <= '1'; wait for 20 ns; clk <= '0'; wait for 20 ns; end loop;
    end procedure;
  begin
    ticks(2); assert led = "000" report "pressed: not cleared" severity failure;
    btn <= '1'; ticks(4); assert led = "001" report "one step" severity failure;
    ticks(20); assert led = "110" report "six steps" severity failure;
    btn <= '0'; ticks(1); assert led = "000" report "pressed again" severity failure;
    report "blink done";
    wait;
  end process;
end sim;
` },
  verilog: { file: 'blink.v', text: `module blink #(parameter TOP = 24) (input wire clk, input wire btn, output wire [2:0] led);
  reg [TOP + 2:0] n = 0;
  always @(posedge clk) if (!btn) n <= 0; else n <= n + 1'b1;
  assign led = n[TOP + 2:TOP];
endmodule
`, tb: 'tb_blink.v', bench: `\`timescale 1ns / 1ps
module tb_blink;
  reg clk = 0, btn = 0;
  wire [2:0] led;
  blink #(.TOP(2)) uut (.clk(clk), .btn(btn), .led(led));
  task ticks(input integer n); integer i; for (i = 0; i < n; i = i + 1) begin clk = 1; #20; clk = 0; #20; end endtask
  task is(input [2:0] v); if (led !== v) begin $display("ERROR: led %b, not %b", led, v); $fatal; end endtask
  initial begin
    ticks(2); is(3'b000);
    btn = 1; ticks(4); is(3'b001);
    ticks(20); is(3'b110);
    btn = 0; ticks(1); is(3'b000);
    $display("blink done");
    $finish;
  end
endmodule
` },
};

export const G2_PARTS = ['xc6slx100', 'xc6slx150'];
export const G2_DESIGNS = ['g2-blink-vhdl', 'g2-blink-verilog', ...EXAMPLES];
/** ISE's warnings on a design, the same on both parts: micro80's the other Spartan-6's, the others none. */
export const g2IseWarnings = (name) => (name === 'micro80-fpga' ? MICRO80_S6_WARNINGS : []);

// the examples' pins: the clock on a global clock's, the others free ones of bank 0 (3.3 V) with no configuration function
const CLOCK = 'Y13', FREE = ('A5 A6 A7 A8 A14 A15 B6 B8 B14 C5 C6 C7 C8 C9 C10 C13 C14 C15 D6 D7 D8 D9 D10 D12 D13 D14 D15 E8 E10 E12 E14 F8').split(' ');
function freePins(ports) {
  const free = [...FREE];
  return ports.flatMap((p) => {
    const bits = p.msb === null ? [p.name] : Array.from({ length: p.width }, (_, i) => `${p.name}<${Math.min(p.msb, p.lsb) + i}>`);
    return bits.flatMap((b) => (p.name === 'clk'
      ? [`NET "clk" LOC = "${CLOCK}" | IOSTANDARD = LVCMOS33;`, 'NET "clk" TNM_NET = "TNM_clk";', 'TIMESPEC "TS_clk" = PERIOD "TNM_clk" 20 ns HIGH 50 %;']
      : [`NET "${b}" LOC = "${free.shift()}" | IOSTANDARD = LVCMOS33;`]));
  }).join('\n') + '\n';
}

/** A design of G2_DESIGNS on a part: { top, device, sources: [{ path, lang, role, text }], ucf }. */
export function g2Design(name, part) {
  const lang = /^g2-blink-(.*)$/.exec(name)?.[1], r = resolveBoard('panologic-g2', { part });
  if (lang) {
    const sources = [{ path: `src/${BLINK[lang].file}`, lang, role: 'design', text: BLINK[lang].text }];
    const ports = elaborate(compile(sources), 'blink').top.ports.map(ucfPort);
    return { top: 'blink', device: r.device, sources, ucf: boardConstraintsFile('blink', ports, { ...r.board, device: r.device, resources: r.resources }).text };
  }
  const { project: { top }, design } = example(name);
  return { top, device: r.device, sources: design, ucf: freePins(elaborate(compile(design), top).top.ports.map(ucfPort)) };
}

/** The examples of the Pano Logic G2 + parts (#12161), as New Project makes them there, for ISE too: on a part as g2Design's. */
export const G2_PARTS_DESIGNS = ['gates-fpga', 'vga-fpga'];
export function g2PartsDesign(name, part) {
  const r = resolveBoard('panologic-g2-parts', { part }), target = { board: 'panologic-g2-parts', variant: r.variant.id };
  const { top } = example(name).project, design = exampleDesign(name, target), own = topForBoard(design, top, r);
  return { top, device: r.device, sources: design.map((f) => (f.path === own?.path ? { ...f, text: own.text } : f)), ucf: exampleUcf(name, target).text };
}
