// Silinx - the 7-series' MMCME2_BASE (#10609): Silinx's own functional model, written from AMD's 7 Series FPGAs Clocking
// Resources guide (UG472 v1.14, Tables 3-1, 3-5 and 3-7 and the ports' descriptions); the Xilinx UNISIM sources are not used
// (nor redistributed). Joined to unisim.js's UNISIM_VHDL.
//   - CLKOUTn at CLKIN1 × CLKFBOUT_MULT_F / (DIVCLK_DIVIDE × CLKOUTn_DIVIDE), CLKFBOUT_MULT_F and CLKOUT0_DIVIDE_F to 1/8
//     (rounded to it, as the tools do), its CLKOUTn_DUTY_CYCLE and CLKOUTn_PHASE; CLKFBOUT at CLKIN1 / DIVCLK_DIVIDE;
//     CLKFBOUT_PHASE delays the feedback, so every CLKOUTn is that much earlier; the …B outputs the complements of CLKFBOUT and CLKOUT0-3;
//   - CLKOUT4_CASCADE: CLKOUT4 divided by CLKOUT4_DIVIDE × CLKOUT6_DIVIDE; its fixed phase offset is not in the guide (a warning);
//   - LOCKED after 3 of CLKIN1's edges; low, until RST, when CLKIN1 stops or its frequency changes; RST and PWRDWN stop it, the outputs low;
//   - a warning: a generic out of the guide's range, a CLKFBIN without CLKFBOUT's clock (or with another).
// Not checked: the VCO's, the phase detector's and the input's ranges by speed grade, which the data sheets give (the
// guide only by example), and CLKIN1_PERIOD against CLKIN1's own period. BANDWIDTH, REF_JITTER1 and
// STARTUP_WAIT change nothing here: no jitter, no configuration. A phase and a duty cycle are taken as written, not rounded to the VCO's steps.
//
// Isomorphic ES module (browser + Node), no DOM.

import { PLL_DECLS, pllLock, pllClock, pllFeedback, pllChecks } from './pll-model.js';

const N = [0, 1, 2, 3, 4, 5, 6];
const div8 = (n) => (n === 0 ? 'O0' : n === 4 ? 'O4' : `CLKOUT${n}_DIVIDE * 8`);
const CLK = 'CLKIN1', STOP = 'halt';

/** VHDL source of the MMCME2_BASE. */
export const UNISIM_MMCM_VHDL = `
library IEEE; use IEEE.STD_LOGIC_1164.ALL;
entity MMCME2_BASE is
  generic (BANDWIDTH : string := "OPTIMIZED"; CLKFBOUT_MULT_F : real := 5.0; CLKFBOUT_PHASE : real := 0.0; CLKIN1_PERIOD : real := 0.0;
           CLKOUT0_DIVIDE_F : real := 1.0; ${N.slice(1).map((n) => `CLKOUT${n}_DIVIDE`).join(', ')} : integer := 1;
           ${N.map((n) => `CLKOUT${n}_DUTY_CYCLE`).join(', ')} : real := 0.5;
           ${N.map((n) => `CLKOUT${n}_PHASE`).join(', ')} : real := 0.0;
           CLKOUT4_CASCADE : boolean := FALSE; DIVCLK_DIVIDE : integer := 1; REF_JITTER1 : real := 0.01; STARTUP_WAIT : boolean := FALSE);
  port (CLKFBOUT, CLKFBOUTB, CLKOUT0, CLKOUT0B, CLKOUT1, CLKOUT1B, CLKOUT2, CLKOUT2B, CLKOUT3, CLKOUT3B, CLKOUT4, CLKOUT5, CLKOUT6, LOCKED : out std_ulogic;
        CLKFBIN : in std_ulogic := '0'; CLKIN1 : in std_ulogic; PWRDWN, RST : in std_ulogic := '0');
end MMCME2_BASE;
architecture silinx of MMCME2_BASE is
${PLL_DECLS}  -- the multiplier and the dividers in eighths
  function cascaded(c : boolean; a, b : integer) return integer is
  begin
    if c then return a * b * 8; else return a * 8; end if;
  end function;
  constant M8 : integer := integer(CLKFBOUT_MULT_F * 8.0);
  constant O0 : integer := integer(CLKOUT0_DIVIDE_F * 8.0);
  constant O4 : integer := cascaded(CLKOUT4_CASCADE, CLKOUT4_DIVIDE, CLKOUT6_DIVIDE);
  -- an output's delay in thousandths of a degree of its period, 0 … 359999: its phase less the feedback's, whose period is M8 / o of its
  function delay(ph : real; o : integer) return integer is
  begin
    return integer(ph * 1000.0 - (CLKFBOUT_PHASE * 1000.0 * real(M8)) / real(o)) mod 360000;
  end function;
${N.map((n) => `  constant PH${n} : integer := delay(CLKOUT${n}_PHASE, ${div8(n)});`).join('\n')}
  signal halt : boolean := false;
  signal cfb, ${N.map((n) => `c${n}`).join(', ')} : std_ulogic := '0';
begin
${pllChecks('MMCME2_BASE', [
    ['M8 < 16 or M8 > 512', 'CLKFBOUT_MULT_F is not from 2.000 to 64.000'],
    ['DIVCLK_DIVIDE < 1 or DIVCLK_DIVIDE > 106', 'DIVCLK_DIVIDE is not from 1 to 106'],
    ['O0 /= 8 and (O0 < 16 or O0 > 1024)', 'CLKOUT0_DIVIDE_F is not 1 nor from 2.000 to 128.000'],
    ...N.slice(1).map((n) => [`CLKOUT${n}_DIVIDE < 1 or CLKOUT${n}_DIVIDE > 128`, `CLKOUT${n}_DIVIDE is not from 1 to 128`]),
    ...N.map((n) => [`CLKOUT${n}_DUTY_CYCLE < 0.01 or CLKOUT${n}_DUTY_CYCLE > 0.99`, `CLKOUT${n}_DUTY_CYCLE is not from 0.01 to 0.99`]),
    ...N.map((n) => [`CLKOUT${n}_PHASE < -360.0 or CLKOUT${n}_PHASE > 360.0`, `CLKOUT${n}_PHASE is not from -360 to 360`]),
    ['CLKFBOUT_PHASE < 0.0 or CLKFBOUT_PHASE > 360.0', 'CLKFBOUT_PHASE is not from 0 to 360'],
    ['CLKOUT4_CASCADE', 'the phase of a cascaded CLKOUT4 (CLKOUT4_CASCADE) is not modelled, its frequency is'],
  ])}
  halt <= RST = '1' or PWRDWN = '1';
${pllLock(CLK, STOP, false)}
${pllClock('cfb', CLK, STOP, { m: '1', k: 'DIVCLK_DIVIDE' })}
${N.map((n) => pllClock(`c${n}`, CLK, STOP, { m: 'M8', k: `DIVCLK_DIVIDE * ${div8(n)}`, duty: `integer(CLKOUT${n}_DUTY_CYCLE * 1000.0)`, shift: `PH${n}`, per: '360000' })).join('')}
${pllFeedback('MMCME2_BASE', 'CLKFBIN', CLK, { m: '1', k: 'DIVCLK_DIVIDE', from: "its CLKFBOUT's clock" })}
  CLKFBOUT <= cfb;
  CLKFBOUTB <= not cfb;
${N.map((n) => `  CLKOUT${n} <= c${n};${n < 4 ? ` CLKOUT${n}B <= not c${n};` : ''}`).join('\n')}
  LOCKED <= '1' when lk and not lost else '0';
end silinx;`;
