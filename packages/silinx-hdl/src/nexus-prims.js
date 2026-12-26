// Silinx - the Lattice Nexus primitives (#9212: the CrossLink-NX, LIFCL, and the Certus-NX, LFD2NX): Silinx's own functional
// models of the cells Yosys's synth_lattice -family lifcl / lfd2nx maps a design onto, so that its post-synthesis netlist
// (Yosys's write_verilog) simulates in place of the design, as ecp5-prims.js's of the ECP5's. Written from the ports, defaults
// and behaviour of Yosys's techlibs/lattice (cells_sim_nexus.v; the block RAMs, the oscillator and the clock gate are black
// boxes there, cells_bb_nexus.v: how brams_nexus.txt, lrams_nexus.txt and their maps use them). No timing. The names, pins and
// generics are Lattice's (its VHDL library: `library lifcl; use lifcl.components.all;`, `library lfd2nx;`). An initial value is a
// "0x…" string. LUT4, INV, MULT9X9, MULT18X18, MULT36X36 and OSCA are other families' names too: lattice-libs.js picks the library.
//   - LUT4 (Z the bit {D C B A} of INIT, an unknown input known when it does not change Z), WIDEFN9 (two LUT4s, Z = SEL ? the
//     second : the first), INV, VLO, VHI;
//   - CCU2: two LUT4s and their carry: S = LUT4 xor the carry in, the carry out the carry in where the LUT4 is 1, else its LUT3
//     (INIT's bits 7-0 at {C B A}; the ECP5's CCU2C: its LUT2); INJECT "YES" cuts the carry into both. An open CIN is 0;
//   - the flip-flops FD1P3BX (asynchronous preset PD), FD1P3DX (asynchronous clear CD), FD1P3IX (synchronous clear) and FD1P3JX
//     (synchronous preset): D on CK's rising edge with SP, the set / reset before SP; each starts at its set / reset value;
//   - the distributed RAM DPR16X4 (16 × 4): read at once at RAD, written on WCK's rising edge when WRE;
//   - the I/O buffers IB, OB, OBZ and BB (T = 1 releases the pad);
//   - DCC (CLKO = CLKI; DCCEN "1": while CE) and OSCA: HFCLKOUT at 450 MHz / (HF_CLK_DIV + 1) while HFOUTEN (HF_OSC_EN
//     "ENABLED"), LFCLKOUT at 32 kHz with LF_OUTPUT_EN "ENABLED", as nextpnr-nexus times them; the soft error detection's clock
//     HFSDCOUT is not modelled (an error when HFSDSCEN asks for it), nor the configuration's HFCLKCFG (low);
//   - the block RAMs (DP16K, PDP16K, PDPSC16K, DPSC512K): nexus-bram.js; the multipliers (MULT*): nexus-dsp.js.
// Not modelled (a netlist with one is refused, naming it): PLL, DCS, the DDR and high-speed I/O, the hard blocks.
//
// Isomorphic ES module (browser + Node), no DOM.

import { entity, lutProc, mux2, BUF_X01, T_OFF, diamond, dpr16x4 } from './ecp5-prims.js';
import { NEXUS_BRAM_VHDL } from './nexus-bram.js';
import { NEXUS_DSP_VHDL } from './nexus-dsp.js';

// a LUT4's INIT ("0x" and 4 hexadecimal digits) as its 16 bits
const HEX16 = `  function hex16(s : string) return bit_vector is
    variable r : bit_vector(15 downto 0) := (others => '0');
    variable n, c : integer := 0;
  begin
    for i in s'length downto 3 loop
      c := character'pos(s(i));
      if c >= 48 and c <= 57 then c := c - 48; elsif c >= 65 and c <= 70 then c := c - 55; elsif c >= 97 and c <= 102 then c := c - 87; else c := 0; end if;
      for b in 0 to 3 loop
        if n < 16 and (c / 2 ** b) mod 2 = 1 then r(n) := '1'; end if;
        n := n + 1;
      end loop;
    end loop;
    return r;
  end function;
`;
const TWO_INITS = `${HEX16}  constant ini0 : bit_vector(15 downto 0) := hex16(INIT0);\n  constant ini1 : bit_vector(15 downto 0) := hex16(INIT1);\n`;
const PINS0 = ['A0', 'B0', 'C0', 'D0'], PINS1 = ['A1', 'B1', 'C1', 'D1'];

const LOGIC = [
  entity('LUT4', "Z : out std_ulogic; A, B, C, D : in std_ulogic := '0'", lutProc(['A', 'B', 'C', 'D'], 'ini', 'Z'),
    { gens: 'INIT : string := "0x0000"', decls: `${HEX16}  constant ini : bit_vector(15 downto 0) := hex16(INIT);\n` }),
  entity('WIDEFN9', "Z : out std_ulogic; A0, B0, C0, D0, A1, B1, C1, D1, SEL : in std_ulogic := '0'", `${lutProc(PINS0, 'ini0', 'f0')}
${lutProc(PINS1, 'ini1', 'f1')}
${mux2('Z', 'f0', 'f1', 'SEL')}`, { gens: 'INIT0, INIT1 : string := "0x0000"', decls: `${TWO_INITS}  signal f0, f1 : std_ulogic;\n` }),
  entity('INV', 'Z : out std_ulogic; A : in std_ulogic', '  Z <= not A;'),
  entity('VLO', 'Z : out std_ulogic', "  Z <= '0';"),
  entity('VHI', 'Z : out std_ulogic', "  Z <= '1';"),
  // (two LUT4s and their LUT3s, the carry between them)
  entity('CCU2', "S0, S1, COUT : out std_ulogic; CIN, A0, B0, C0, D0, A1, B1, C1, D1 : in std_ulogic := '0'", `${lutProc(PINS0, 'ini0', 'f0')}
${lutProc(PINS1, 'ini1', 'f1')}
${lutProc(PINS0.slice(0, 3), 'ini0', 'g0')}
${lutProc(PINS1.slice(0, 3), 'ini1', 'g1')}
  ci0 <= '0' when INJECT = "YES" else CIN;
  ci1 <= '0' when INJECT = "YES" else cy0;
  S0 <= f0 xor ci0;
  S1 <= f1 xor ci1;
  h0 <= '0' when INJECT = "YES" else g0;
  h1 <= '0' when INJECT = "YES" else g1;
${mux2('cy0', 'h0', 'CIN', 'f0')}
${mux2('COUT', 'h1', 'cy0', 'f1')}`, {
    gens: 'INJECT : string := "YES"; INIT0 : string := "0x0000"; INIT1 : string := "0x1111"',
    decls: `${TWO_INITS}  signal f0, f1, g0, g1, h0, h1, ci0, ci1, cy0 : std_ulogic;\n`,
  }),
];

const FLIP_FLOPS = [['BX', 'PD', true], ['DX', 'CD', true], ['IX', 'CD', false], ['JX', 'PD', false]].map(([k, pin, asyn]) => diamond(`FD1P3${k}`, pin, true, asyn));

const IOS = [
  entity('IB', 'O : out std_ulogic; I : in std_logic', BUF_X01('O', 'I')),
  entity('OB', 'O : out std_logic; I : in std_ulogic', BUF_X01('O', 'I')),
  entity('OBZ', "O : out std_logic; I : in std_ulogic; T : in std_ulogic := '0'", `  O <= 'Z' when ${T_OFF('T')} else to_x01(I);`),
  entity('BB', "B : inout std_logic; O : out std_ulogic; I : in std_ulogic; T : in std_ulogic := '0'", `  B <= 'Z' when ${T_OFF('T')} else to_x01(I);\n${BUF_X01('O', 'B')}`),
];

const CLOCKS = [
  entity('DCC', "CLKO : out std_ulogic; CLKI : in std_ulogic; CE : in std_ulogic := '1'", `  CLKO <= CLKI when DCCEN = "0" or CE = '1' else '0';`, { gens: 'DCCEN : string := "0"' }),
  entity('OSCA', "HFCLKOUT, LFCLKOUT, HFCLKCFG, HFSDCOUT : out std_ulogic; HFOUTEN, HFSDSCEN : in std_ulogic := '0'", `  process
  begin
    hf <= '0';
    wait for hf_half;
    hf <= '1';
    wait for hf_half;
  end process;
  process
  begin
    lf <= '0';
    if LF_OUTPUT_EN /= "ENABLED" then wait; end if;
    wait for lf_half;
    lf <= '1';
    wait for lf_half;
  end process;
  process (HFSDSCEN)
  begin
    if HFSDSCEN = '1' then report "OSCA: its HFSDCOUT (HFSDSCEN) is not modelled" severity error; end if;
  end process;
  HFCLKOUT <= hf when HFOUTEN = '1' and HF_OSC_EN = "ENABLED" else '0';
  LFCLKOUT <= lf;
  HFCLKCFG <= '0';
  HFSDCOUT <= '0';`, {
    gens: 'HF_CLK_DIV, HF_SED_SEC_DIV : string := "1"; HF_OSC_EN : string := "ENABLED"; LF_OUTPUT_EN : string := "DISABLED"',
    decls: `  function num(s : string) return integer is
    variable r : integer := 0;
  begin
    for i in 1 to s'length loop r := r * 10 + character'pos(s(i)) - 48; end loop;
    return r;
  end function;
  constant hf_half : time := (1000000 ps * (num(HF_CLK_DIV) + 1)) / 900;
  constant lf_half : time := 15625 ns;
  signal hf, lf : std_ulogic := '0';
`,
  }),
];

/** VHDL source of the Nexus primitives (compiled with a design that instantiates them). */
export const NEXUS_VHDL = [
  `-- Silinx Lattice Nexus primitives (functional models; see packages/silinx-hdl/src/nexus-prims.js)
package COMPONENTS is
end COMPONENTS;`,
  ...LOGIC, ...FLIP_FLOPS, dpr16x4('DPR16X4'), ...IOS, ...CLOCKS, NEXUS_BRAM_VHDL, NEXUS_DSP_VHDL,
].join('\n');

/** The source entry to add to a compilation whose sources use the Nexus primitives. */
export const NEXUS_SOURCE = { path: '<silinx>/nexus.vhd', lang: 'vhdl', text: NEXUS_VHDL };

/** The Nexus primitives Silinx simulates. */
export const NEXUS_CELLS = new Set([...NEXUS_VHDL.matchAll(/^entity\s+(\w+)\s+is\b/gim)].map((m) => m[1]));

/** True if a VHDL source uses Lattice's CrossLink-NX or Certus-NX library (`library lifcl;`, `library lfd2nx;`). */
export const usesNexus = (text) => /\blibrary\s+(?:lifcl|lfd2nx)\s*;/i.test(String(text || ''));
