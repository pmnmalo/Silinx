// A Verilog stand-in of the PS7's ports for the PL top's tests (#6044): the declarations of every PS7 port a stand-in does
// not model itself (`own`: their names), as the Verilog top connects all 620 (packages/silinx-hdl/src/unisim-ps7-ports.js).
// The VHDL top's component declares only those it uses, and a Verilog stand-in's inputs have no default as Silinx's VHDL
// model's have: its stand-in keeps its own alone.
import { PS7_PORTS } from '../packages/silinx-hdl/src/unisim-ps7-ports.js';

/** The other ports' declarations (`input [w-1:0] NAME`, …), none for the VHDL top. */
export const otherPs7Ports = (own, lang) => (lang === 'vhdl' ? [] : PS7_PORTS.filter(([n]) => !own.has(n))
  .map(([n, d, wd]) => `${d === 'out' ? 'output' : d === 'in' ? 'input' : 'inout'} ${wd === 1 ? '' : `[${wd - 1}:0] `}${n}`));
