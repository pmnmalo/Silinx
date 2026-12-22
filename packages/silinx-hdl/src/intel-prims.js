// Silinx - the Intel (Altera) primitives (#9219): Silinx's own functional models of the cells a Cyclone V design instantiates
// that Yosys's synth_intel_alm keeps as black boxes (its megafunction_bb.v), so that a design with one simulates and
// synthesizes (an instance of one passes to the netlist with its names as Intel writes them, lower case). Written from
// Intel's descriptions of its IP (the altera_pll's parameters as Quartus Prime's IP generator writes them for a "General"
// PLL), as gowin-prims.js's from Gowin's. No timing. Its VHDL library is Quartus's (`library altera_lnsim; use
// altera_lnsim.altera_lnsim_components.all;`).
//   - altera_pll: outclk(i), i < number_of_clocks, at output_clock_frequency<i> ("<decimal> MHz", the one asked, as Intel's
//     model makes it), high duty_cycle<i> per cent of its period, from phase_shift<i> ("<n> ps", "-<n> ps" as much earlier: its period less it) after the reference's rising
//     edge where it locks; locked after 3 of refclk's rising edges with rst low (rst high stops the outputs, low, and locked).
//     The frequency the PLL makes (core/clocking-intel.js's plan: within Quartus's tolerance of the one asked), cascading,
//     reconfiguration and the other ports not modelled.

const IEEE = 'library IEEE; use IEEE.STD_LOGIC_1164.ALL;';
const OUTS = 18;   // (Quartus's altera_pll's output generics: 18; a Cyclone V FPLL uses nine of them at most)
const PLL_LOCK_CYCLES = 3;

const ALTERA_PLL = `
${IEEE}
entity altera_pll is
  generic (reference_clock_frequency : string := "0 MHz"; operation_mode : string := "direct"; number_of_clocks : integer := 1;
           fractional_vco_multiplier : string := "false"; pll_type : string := "General"; pll_subtype : string := "General";
           ${Array.from({ length: OUTS }, (_, i) => `output_clock_frequency${i} : string := "0 MHz"; phase_shift${i} : string := "0 ps"; duty_cycle${i} : integer := 50`).join(';\n           ')});
  port (refclk : in std_logic; rst : in std_logic := '0'; outclk : out std_logic_vector(number_of_clocks - 1 downto 0); locked : out std_logic);
end altera_pll;
architecture silinx of altera_pll is
  -- a frequency's period: "<digits>[.<digits>] MHz" (six decimal places at most, Quartus's), as Hz
  function hz_of(s : string) return integer is
    variable whole, frac, places : integer := 0;
    variable dot : boolean := false;
  begin
    for i in 1 to s'length loop   -- (a string's 'range: Silinx's VHDL takes its 'length)
      if s(i) = '.' then dot := true;
      elsif s(i) >= '0' and s(i) <= '9' then
        if not dot then whole := whole * 10 + (character'pos(s(i)) - character'pos('0'));
        elsif places < 6 then frac := frac * 10 + (character'pos(s(i)) - character'pos('0')); places := places + 1;
        end if;
      end if;
    end loop;
    for i in places to 5 loop frac := frac * 10; end loop;
    return whole * 1000000 + frac;
  end function;
  function freq(i : integer) return integer is
  begin
    case i is
${Array.from({ length: OUTS }, (_, i) => `      when ${i} => return hz_of(output_clock_frequency${i});`).join('\n')}
      when others => return 0;
    end case;
  end function;
  -- a phase: "[-]<digits> ps" (Quartus's, whole picoseconds)
  function ps_of(s : string) return time is
    variable n : integer := 0;
  begin
    for i in 1 to s'length loop
      next when i = 1 and s(i) = '-';
      exit when s(i) < '0' or s(i) > '9';
      n := n * 10 + (character'pos(s(i)) - character'pos('0'));
    end loop;
    if s(1) = '-' then n := -n; end if;
    return n * 1 ps;
  end function;
  function phase(i : integer) return time is
  begin
    case i is
${Array.from({ length: OUTS }, (_, i) => `      when ${i} => return ps_of(phase_shift${i});`).join('\n')}
      when others => return 0 ps;
    end case;
  end function;
  function duty(i : integer) return integer is
  begin
    case i is
${Array.from({ length: OUTS }, (_, i) => `      when ${i} => return duty_cycle${i};`).join('\n')}
      when others => return 50;
    end case;
  end function;
  signal lk : boolean := false;
  signal o : std_logic_vector(number_of_clocks - 1 downto 0) := (others => '0');
begin
  process (refclk, rst)
    variable n : integer := 0;
  begin
    if rst = '1' then n := 0; lk <= false;
    elsif rising_edge(refclk) then
      if n < ${PLL_LOCK_CYCLES} then n := n + 1; end if;
      lk <= n >= ${PLL_LOCK_CYCLES};
    end if;
  end process;
  outs : for i in 0 to number_of_clocks - 1 generate
    process
      constant half : time := 500 ms / freq(i);
      constant high : time := (half * duty(i)) / 50;
      variable shift : time;
    begin
      o(i) <= '0';
      shift := phase(i);
      while shift < 0 ps loop shift := shift + half + half; end loop;
      wait until lk;
      if shift > 0 ps then wait for shift; end if;
      while lk loop
        o(i) <= '1';
        wait for high;
        o(i) <= '0';
        wait for half + half - high;
      end loop;
    end process;
  end generate;
  outclk <= o;
  locked <= '1' when lk else '0';
end silinx;`;

/** VHDL source of the Intel primitives (compiled with a design that instantiates them). */
const INTEL_VHDL = [
  `-- Silinx Intel primitives (functional models; see packages/silinx-hdl/src/intel-prims.js)
package altera_lnsim_components is
end altera_lnsim_components;`,
  ALTERA_PLL,
].join('\n');

/** The source entry to add to a compilation whose sources use the Intel primitives. */
export const INTEL_SOURCE = { path: '<silinx>/intel.vhd', lang: 'vhdl', text: INTEL_VHDL };

/** The Intel primitives Silinx simulates. */
export const INTEL_CELLS = new Set([...INTEL_VHDL.matchAll(/^entity\s+(\w+)\s+is\b/gim)].map((m) => m[1]));

/** True if a VHDL source uses Quartus's library of the altera_pll (`library altera_lnsim;`). */
export const usesIntel = (text) => /\blibrary\s+altera_lnsim\s*;/i.test(String(text || ''));
