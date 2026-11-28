// Silinx - the Zynq-7000's processing system's primitive (#4688): the PS7, the hard block a Zynq node's PL top instantiates
// (core/zynq-pl-top.js), as Silinx's front end checks it, simulates it and passes it to the synthesis (Yosys's cells_xtra.v
// knows it; nextpnr's xilinx arch places it in its PSS2 tile). Silinx's own model, with every port of the PS7's: not the A9 (the
// PS's program is not simulated here, #4689), but its clock and reset as the PL sees them: FCLK_CLK0 a clock of
// FCLK0_PERIOD (50 MHz, Silinx's ps7_init's on the Zybo Z7, by default), FCLK_RESET0_N released after four of its periods;
// M_AXI_GP0 idle (no access: its VALIDs and READYs low). Its fixed IO (MIO, DDR*, PS*) are its own pins: not driven. The
// BIBUF, the buffer Vivado puts between them and the top's ports: nothing in a simulation. No timing; the Xilinx UNISIM
// sources are not used (nor redistributed).
import { PS7_PORTS } from './unisim-ps7-ports.js';

const type = (w) => (w === 1 ? 'std_logic' : `std_logic_vector(${w - 1} downto 0)`);
// every port of the PS7's (#6044: Yosys's cells_xtra.v's, unisim-ps7-ports.js), its inputs low when left out (a top's
// component that declares only those it uses, the VHDL top's); its outputs low but FCLK_CLK0, FCLK_RESET0_N and
// M_AXI_GP0's ARESETN; its fixed IO (MIO, DDR*, PS*) inouts, not driven
const ports = PS7_PORTS.map(([n, d, w]) => `${n} : ${d} ${type(w)}${d === 'in' ? ` := ${w === 1 ? "'0'" : '(others => \'0\')'}` : ''}`);
const outputs = PS7_PORTS.filter(([n, d]) => d === 'out' && n !== 'FCLKCLK' && n !== 'FCLKRESETN');

/** The PS7's and the BIBUF's models (VHDL), UNISIM's. */
export const UNISIM_PS7_VHDL = `
library IEEE; use IEEE.STD_LOGIC_1164.ALL;
entity PS7 is
  generic (FCLK0_PERIOD : time := 20 ns);
  port (
    ${ports.join(';\n    ')});
end PS7;
architecture silinx of PS7 is
  signal clk0 : std_logic := '0';
  signal rst0 : std_logic := '0';
begin
  clk0 <= not clk0 after FCLK0_PERIOD / 2;
  rst0 <= '1' after 4 * FCLK0_PERIOD;
  FCLKCLK <= "000" & clk0;
  FCLKRESETN <= "000" & rst0;
${outputs.map(([n, , w]) => `  ${n} <= ${w === 1 ? (n === 'MAXIGP0ARESETN' ? 'rst0' : "'0'") : '(others => \'0\')'};`).join('\n')}
end silinx;

library IEEE; use IEEE.STD_LOGIC_1164.ALL;
entity BIBUF is
  port (IO : inout std_logic; PAD : inout std_logic);
end BIBUF;
architecture silinx of BIBUF is
begin
end silinx;
`;
