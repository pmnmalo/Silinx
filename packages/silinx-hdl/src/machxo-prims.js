// Silinx - the MachXO2's and MachXO3's PLL, EHXPLLJ (#10609): Silinx's own functional model, written from Lattice's MachXO3
// sysCLOCK PLL guide (FPGA-TN-02058-1.5) and, for the generics' and pins' names, from Yosys's black box of the cell; nothing
// of Diamond's libraries is used. Lattice's VHDL library is the family's: `library machxo2; use machxo2.components.all;`
// (machxo3l, machxo3lf). The other cells of the family have no model.
//   - the fed back output (FEEDBK_PATH) at CLKI × CLKFB_DIV / CLKI_DIV, the VCO at that × its divider, each other output the
//     VCO's frequency divided by its own (the guide's section 14);
//   - an output's delay: its coarse one, CLKx_CPHASE VCO cycles, none when it is CLKx_DIV - 1 (the guide's MC1_DELx and MC1_DIVx),
//     and CLKx_FPHASE eighths of a VCO cycle (MC1_PHIx), less the fed back output's, which the loop aligns with CLKI;
//   - LOCK and INTLOCK after 3 of CLKI's edges, low when CLKI stops or its frequency changes, until it runs again; RST
//     (PLLRST_ENA), RESETM (MRST_ENA) and STDBY (STDBY_ENABLE) stop the PLL, its outputs low; RESETC (DCRST_ENA) holds
//     CLKOS2 low and RESETD (DDRST_ENA) CLKOS3; a disabled output (CLKx_ENABLE "DISABLED") low; REFCLK CLKI, CLKINTFB the fed back output;
//   - a warning, and the model without it: fractional-N (FRACN_ENABLE), an output's bypass and the dividers' cascade (VCO_BYPASS_x0, PREDIVIDER_MUXx1,
//     OUTDIVIDER_MUXx2), the trims, the WISHBONE port (PLL_USE_WB), a dynamic phase step (PHASESTEP, LOADREG), a clock enable that changes
//     (ENCLKx: the outputs stay on; tied low, as Diamond's modules have the ones not asked for, they are on), a pin that is
//     driven and not enabled, a divider out of 1 to 128, a CLKFB without the fed back output's clock.
// Not checked: the VCO's (400 to 800 MHz in the guide), the phase detector's and the input's ranges, which the family's data sheet gives.
//
// Isomorphic ES module (browser + Node), no DOM.

import { PLL_DECLS, pllLock, pllClock, pllFeedback, pllChecks } from './pll-model.js';

const OUTS = ['OP', 'OS', 'OS2', 'OS3'], MUX = ['A', 'B', 'C', 'D'];
const CLK = 'CLKI', STOP = 'halt';
// a choice by FEEDBK_PATH: "CLKx" (the pin CLKFB) or "INT_x"
const byPath = (of) => `if path = "CLKOS" or path = "INT_OS" then return ${of('OS')};
    elsif path = "CLKOS2" or path = "INT_OS2" then return ${of('OS2')};
    elsif path = "CLKOS3" or path = "INT_OS3" then return ${of('OS3')};
    else return ${of('OP')};
    end if;`;
const bus = (n, w) => Array.from({ length: w }, (_, i) => `${n}${w - 1 - i}`).join(', ');
// the pins that work only when a generic enables them
const ENABLED = [['RST', 'PLLRST_ENA'], ['RESETM', 'MRST_ENA'], ['STDBY', 'STDBY_ENABLE'], ['RESETC', 'DCRST_ENA'], ['RESETD', 'DDRST_ENA']];
const on = ([pin, gen]) => `(${pin} = '1' and ${gen} = "ENABLED")`;

// VHDL source of the EHXPLLJ (compiled with a design that instantiates it)
const MACHXO_VHDL = `-- Silinx MachXO2 / MachXO3 primitives (functional models; see packages/silinx-hdl/src/machxo-prims.js)
package COMPONENTS is
end COMPONENTS;
library IEEE; use IEEE.STD_LOGIC_1164.ALL;
entity EHXPLLJ is
  generic (CLKI_DIV, CLKFB_DIV : integer := 1; ${OUTS.map((x) => `CLK${x}_DIV`).join(', ')} : integer := 8;
           ${OUTS.map((x) => `CLK${x}_ENABLE`).join(', ')} : string := "ENABLED";
           ${OUTS.map((x) => `CLK${x}_CPHASE, CLK${x}_FPHASE`).join(', ')} : integer := 0;
           ${MUX.map((x) => `VCO_BYPASS_${x}0`).join(', ')} : string := "DISABLED"; FEEDBK_PATH : string := "CLKOP";
           FRACN_ENABLE : string := "DISABLED"; FRACN_DIV : integer := 0; CLKOP_TRIM_POL, CLKOS_TRIM_POL : string := "RISING";
           CLKOP_TRIM_DELAY, CLKOS_TRIM_DELAY : integer := 0; PLL_USE_WB : string := "DISABLED";
           ${MUX.map((x) => `PREDIVIDER_MUX${x}1`).join(', ')} : integer := 0;
           ${MUX.map((x) => `OUTDIVIDER_MUX${x}2 : string := "DIV${x}"`).join('; ')};
           PLL_LOCK_MODE : integer := 0; STDBY_ENABLE, DPHASE_SOURCE, PLLRST_ENA, MRST_ENA, DCRST_ENA, DDRST_ENA, INTFB_WAKE : string := "DISABLED");
  port (CLKOP, CLKOS, CLKOS2, CLKOS3, LOCK, INTLOCK, REFCLK, ${bus('PLLDATO', 8)}, PLLACK, DPHSRC, CLKINTFB : out std_ulogic;
        CLKI : in std_ulogic; CLKFB, PHASESEL1, PHASESEL0, PHASEDIR, PHASESTEP, LOADREG, STDBY, PLLWAKESYNC, RST, RESETM, RESETC, RESETD,
        ENCLKOP, ENCLKOS, ENCLKOS2, ENCLKOS3 : in std_ulogic := '0';
        -- (no value of their own: toVerilog leaves them open, as nextpnr-machxo2 does not route a PLLDATI tied low)
        PLLCLK, PLLRST, PLLSTB, PLLWE, ${bus('PLLDATI', 8)}, ${bus('PLLADDR', 5)} : in std_ulogic := 'U');
end EHXPLLJ;
architecture silinx of EHXPLLJ is
${PLL_DECLS}  -- (the fed back output's divider: the VCO at CLKI × CLKFB_DIV × it / CLKI_DIV)
  function fbdiv(path : string) return integer is
  begin
    ${byPath((x) => `CLK${x}_DIV`)}
  end function;
  -- (an output's delay in eighths of a VCO cycle; the fed back one's)
  function eighths(c, f, d : integer) return integer is
  begin
    return (c - (d - 1)) * 8 + f;
  end function;
  function fbdelay(path : string) return integer is
  begin
    ${byPath((x) => `eighths(CLK${x}_CPHASE, CLK${x}_FPHASE, CLK${x}_DIV)`)}
  end function;
  constant V : integer := CLKFB_DIV * fbdiv(FEEDBK_PATH);   -- (the VCO's cycles every CLKI_DIV of CLKI's)
${OUTS.map((x) => `  constant D${x} : integer := (eighths(CLK${x}_CPHASE, CLK${x}_FPHASE, CLK${x}_DIV) - fbdelay(FEEDBK_PATH)) mod (8 * CLK${x}_DIV);`).join('\n')}
  signal halt : boolean := false;
  signal ${OUTS.map((x) => `c${x}`).join(', ')}, fed, CLKFB_I : std_ulogic := '0';
begin
${pllChecks('EHXPLLJ', [
    ...['CLKI', 'CLKFB', ...OUTS.map((x) => `CLK${x}`)].map((x) => [`${x}_DIV < 1 or ${x}_DIV > 128`, `${x}_DIV is not from 1 to 128`]),
    ['FRACN_ENABLE = "ENABLED"', 'its fractional-N divider (FRACN_ENABLE) is not modelled: the frequencies are those of CLKFB_DIV alone'],
    [MUX.map((x) => `VCO_BYPASS_${x}0 /= "DISABLED" or PREDIVIDER_MUX${x}1 /= 0 or OUTDIVIDER_MUX${x}2 /= "DIV${x}"`).join(' or '),
      'an output from elsewhere than its own divider (VCO_BYPASS, PREDIVIDER_MUX, OUTDIVIDER_MUX) is not modelled: each is the VCO divided by its own'],
    ['CLKOP_TRIM_DELAY /= 0 or CLKOS_TRIM_DELAY /= 0', 'its trims (CLKOP_TRIM_DELAY, CLKOS_TRIM_DELAY) are not modelled'],
    ['PLL_USE_WB = "ENABLED"', 'its WISHBONE port (PLL_USE_WB) is not modelled'],
  ])}
  process (PHASESTEP, LOADREG, ${OUTS.map((x) => `ENCLK${x}`).join(', ')}, ${ENABLED.map(([p]) => p).join(', ')})
    variable step, enable : boolean := false;
  begin
    if not step and (falling_edge(PHASESTEP) or falling_edge(LOADREG)) then
      step := true;
      report "EHXPLLJ: a dynamic phase step (PHASESTEP, LOADREG) is not modelled: its outputs keep their phases" severity warning;
    end if;
    if not enable and (${OUTS.map((x) => `falling_edge(ENCLK${x})`).join(' or ')}) then
      enable := true;
      report "EHXPLLJ: its clock enables (ENCLKOP, ENCLKOS, ENCLKOS2, ENCLKOS3) are not modelled: its outputs stay on" severity warning;
    end if;
${ENABLED.map(([pin, gen]) => `    if ${pin}'event and ${pin} = '1' and ${gen} /= "ENABLED" then report "EHXPLLJ: its ${pin} has no effect: ${gen} is not ""ENABLED""" severity warning; end if;`).join('\n')}
  end process;
  halt <= ${ENABLED.slice(0, 3).map(on).join(' or ')};
${pllLock(CLK, STOP, true)}
${OUTS.map((x) => pllClock(`c${x}`, CLK, STOP, { m: 'V', k: `CLKI_DIV * CLK${x}_DIV`, shift: `D${x}`, per: `8 * CLK${x}_DIV` })).join('')}
${pllFeedback('EHXPLLJ', 'CLKFB_I', CLK, { m: 'CLKFB_DIV', k: 'CLKI_DIV', from: 'the output FEEDBK_PATH names', pin: 'CLKFB' })}
${OUTS.map((x, i) => `  CLK${x} <= c${x} when CLK${x}_ENABLE = "ENABLED"${i > 1 ? ` and not ${on(ENABLED[i + 1])}` : ''} else '0';`).join('\n')}
  LOCK <= '1' when lk and not lost else '0';
  INTLOCK <= '1' when lk and not lost else '0';
  REFCLK <= CLKI;
  fed <= cOS when FEEDBK_PATH = "CLKOS" or FEEDBK_PATH = "INT_OS" else cOS2 when FEEDBK_PATH = "CLKOS2" or FEEDBK_PATH = "INT_OS2"
         else cOS3 when FEEDBK_PATH = "CLKOS3" or FEEDBK_PATH = "INT_OS3" else cOP;
  CLKINTFB <= fed;
  CLKFB_I <= fed when FEEDBK_PATH = "INT_OP" or FEEDBK_PATH = "INT_OS" or FEEDBK_PATH = "INT_OS2" or FEEDBK_PATH = "INT_OS3" else CLKFB;
  DPHSRC <= '0'; PLLACK <= '0';
  ${Array.from({ length: 8 }, (_, i) => `PLLDATO${i} <= '0';`).join(' ')}
end silinx;`;

/** The source entry to add to a compilation whose sources use the EHXPLLJ. */
export const MACHXO_SOURCE = { path: '<silinx>/machxo.vhd', lang: 'vhdl', text: MACHXO_VHDL };

/** The MachXO2 / MachXO3 primitives Silinx simulates. */
export const MACHXO_CELLS = new Set([...MACHXO_VHDL.matchAll(/^entity\s+(\w+)\s+is\b/gim)].map((m) => m[1]));

/** True if a VHDL source uses Lattice's MachXO2 or MachXO3 library (`library machxo2;`, machxo3l, machxo3lf). */
export const usesMachxo = (text) => /\blibrary\s+machxo[23]\w*\s*;/i.test(String(text || ''));
