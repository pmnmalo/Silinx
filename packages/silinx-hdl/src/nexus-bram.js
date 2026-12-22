// Silinx - the Lattice Nexus's block RAMs (#9212): nexus-prims.js's DP16K, PDP16K, PDPSC16K (an EBR, 18 Kbit) and DPSC512K (a
// large RAM, 512 Kbit), written from how Yosys's synth_lattice uses them (techlibs/lattice/brams_nexus.txt, brams_map_nexus.v,
// lrams_nexus.txt, lrams_map_nexus.v; cells_bb_nexus.v has them as black boxes: their ports and defaults):
//   - an EBR is 2048 bytes of 9 bits; INITVAL_00 … 3F ("0x" and 80 hexadecimal digits) hold 32 of them each, a byte in 10 bits,
//     the lowest first; a port of DATA_WIDTH X1, X2, X4, X9, X18 or X36 addresses its word with AD(13 downto 0, 1, 2, 3, 4, 5), the
//     words of 1, 2 and 4 bits within a byte's 8 low bits; an 18-bit write's bytes are those AD(1 downto 0) enable, a 36-bit
//     one's AD(3 downto 0);
//   - DP16K: two ports, each reading into its output latch on its clock's rising edge with CE and its CS pins = CSDECODE, or
//     writing with WE, which keeps the latch; PDP16K: one write port (CLKW, CEW, ADW), one read port (CLKR, CER, ADR); PDPSC16K:
//     the same on one clock;
//   - DPSC512K: 16384 words of 32 bits, two ports on one clock, a write's bytes those BEN*_N leave low; INITVAL_00 … 7F ("0x" and
//     1280 digits) 128 words each, a word in 40 bits;
//   - the latches start at 0; RST clears its port's: on the clock's edge with CE (RESETMODE "SYNC"), or at once ("ASYNC");
//   - an edge's reads before its writes (both ports', on one clock or two); an address with an unknown bit reads X and writes
//     nothing;
//   - the output registers (OUTREG*) and the ECC, which the synthesis never asks for, are not modelled: an error says so.
//
// Isomorphic ES module (browser + Node), no DOM.

const IEEE = 'library IEEE; use IEEE.STD_LOGIC_1164.ALL; use IEEE.NUMERIC_STD.ALL;';
const range = (n) => Array.from({ length: n }, (_, i) => i);
const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
const inits = (n) => `${range(n).map((j) => `INITVAL_${hex2(j)}`).join(', ')} : string := "0x00"`;

const FUNCS = `  -- (a hexadecimal digit's 4 bits)
  function nib(ch : character) return std_logic_vector is
    variable c : integer;
  begin
    c := character'pos(ch);
    if c >= 48 and c <= 57 then c := c - 48; elsif c >= 65 and c <= 70 then c := c - 55; elsif c >= 97 and c <= 102 then c := c - 87; else c := 0; end if;
    return std_logic_vector(to_unsigned(c, 4));
  end function;
  -- (an address's value, -1 with a bit that is not 0 / 1)
  function uint(a : std_logic_vector) return integer is
    variable r : integer := 0;
  begin
    for i in a'range loop
      r := r * 2;
      if a(i) = '1' then r := r + 1; elsif a(i) /= '0' then return -1; end if;
    end loop;
    return r;
  end function;
`;
const EBR_FUNCS = `${FUNCS}  type mem_t is array (0 to 2047) of std_logic_vector(8 downto 0);
  -- (an INITVAL's 320 bits)
  function hexval(s : string) return std_logic_vector is
    variable r : std_logic_vector(319 downto 0) := (others => '0');
    variable n : integer := 0;
  begin
    for i in s'length downto 3 loop
      if n < 80 and s(i) /= '0' then r(4 * n + 3 downto 4 * n) := nib(s(i)); end if;
      n := n + 1;
    end loop;
    return r;
  end function;
  -- (a DATA_WIDTH, "X1" … "X36"; 0: none of them)
  function wid(s : string) return integer is
  begin
    if s = "X1" then return 1; elsif s = "X2" then return 2; elsif s = "X4" then return 4; elsif s = "X9" then return 9;
    elsif s = "X18" then return 18; elsif s = "X36" then return 36; else return 0; end if;
  end function;
  -- (the bit of the memory, 9 a byte, that a word of w bits at a starts at; -1 not known)
  function first(a : std_logic_vector(13 downto 0); w : integer) return integer is
    variable k : integer;
  begin
    if w = 36 then k := uint(a(13 downto 5)); if k >= 0 then return k * 36; end if;
    elsif w = 18 then k := uint(a(13 downto 4)); if k >= 0 then return k * 18; end if;
    elsif w = 9 then k := uint(a(13 downto 3)); if k >= 0 then return k * 9; end if;
    elsif w = 4 then k := uint(a(13 downto 2)); if k >= 0 then return (k / 2) * 9 + (k mod 2) * 4; end if;
    elsif w = 2 then k := uint(a(13 downto 1)); if k >= 0 then return (k / 4) * 9 + (k mod 4) * 2; end if;
    else k := uint(a); if k >= 0 then return (k / 8) * 9 + k mod 8; end if;
    end if;
    return -1;
  end function;
`;
// (CSDECODE's 3 characters as the CS pins' value)
const CSFUNC = `  function cscode(s : string) return std_logic_vector is
    variable r : std_logic_vector(2 downto 0) := "000";
  begin
    for i in 0 to 2 loop
      if s'length > i and s(s'length - i) = '1' then r(i) := '1'; end if;
    end loop;
    return r;
  end function;
`;
const refuse = (cond, text) => `  assert ${cond} report ${text} severity error;`;
const width = (cell, g) => refuse(`wid(${g}) > 0`, `"${cell}: ${g} '" & ${g} & "' is not X1, X2, X4, X9, X18 or X36"`);
const noReg = (cell, g, none) => refuse(`${g} = "${none}"`, `"${cell}: its output register (${g} '" & ${g} & "') is not modelled"`);
const NO_ECC = (cell) => refuse('ECC = "DISABLED"', `"${cell}: its ECC is not modelled"`);

const EBR_LOAD = `    if not started then
      started := true;
${range(64).map((j) => `      if INITVAL_${hex2(j)}'length > 4 then
        v := hexval(INITVAL_${hex2(j)});
        for i in 0 to 31 loop mem(${32 * j} + i) := v(10 * i + 8 downto 10 * i); end loop;
      end if;`).join('\n')}
    end if;`;
// a port's read of the word of w bits at address a into its latch l
const read = (l, a, w) => `          k := first(${a}, ${w});
          ${l} := (others => '0');
          for i in 0 to ${w} - 1 loop
            if k < 0 then ${l}(i) := 'X'; else ${l}(i) := mem((k + i) / 9)((k + i) mod 9); end if;
          end loop;`;
// a port's write of d, the bytes its address's low bits enable at 18 and 36 bits
const write = (d, a, w) => `      k := first(${a}, ${w});
      if k >= 0 then
        for i in 0 to ${w} - 1 loop
          if ${w} < 18 or ${a}(i / 9) = '1' then mem((k + i) / 9)((k + i) mod 9) := ${d}(i); end if;
        end loop;
      end if;`;
const VARS = `    variable mem : mem_t := (others => (others => '0'));
    variable started : boolean := false;
    variable v : std_logic_vector(319 downto 0);
    variable k : integer;`;

const dpPort = (x) => `    if rising_edge(CLK${x}) and CE${x} = '1' and CS${x} = cscode(CSDECODE_${x}) then
      if RESETMODE_${x} = "SYNC" and RST${x} = '1' then l${x} := (others => '0');
      elsif WE${x} /= '1' then
${read(`l${x}`, `AD${x}`, `W${x}`)}
      end if;
      wr${x} := WE${x} = '1';
    end if;`;
const DP16K = `
${IEEE}
entity DP16K is
  generic (DATA_WIDTH_A, DATA_WIDTH_B : string := "X18"; OUTREG_A, OUTREG_B : string := "BYPASSED"; GSR : string := "ENABLED";
    RESETMODE_A, RESETMODE_B : string := "SYNC"; CSDECODE_A, CSDECODE_B : string := "000";
    ASYNC_RST_RELEASE_A, ASYNC_RST_RELEASE_B : string := "SYNC"; INIT_DATA : string := "STATIC";
    ${inits(64)});
  port (DOA, DOB : out std_logic_vector(17 downto 0); DIA, DIB : in std_logic_vector(17 downto 0) := (others => '0');
    ADA, ADB : in std_logic_vector(13 downto 0) := (others => '0'); CSA, CSB : in std_logic_vector(2 downto 0) := (others => '0');
    CLKA, CLKB, WEA, WEB, RSTA, RSTB : in std_ulogic := '0'; CEA, CEB : in std_ulogic := '1');
end DP16K;
architecture silinx of DP16K is
${EBR_FUNCS}  constant WA : integer := wid(DATA_WIDTH_A);
  constant WB : integer := wid(DATA_WIDTH_B);
${CSFUNC}begin
${['A', 'B'].map((x) => `${width('DP16K', `DATA_WIDTH_${x}`)}\n${noReg('DP16K', `OUTREG_${x}`, 'BYPASSED')}`).join('\n')}
  -- (one process for both ports: one memory; on the pins' own edges, the inputs as at the edge)
  process (CLKA, CLKB, RSTA, RSTB)
${VARS}
    variable wrA, wrB : boolean;
    variable lA, lB : std_logic_vector(35 downto 0) := (others => '0');
  begin
${EBR_LOAD}
    wrA := false; wrB := false;
${dpPort('A')}
${dpPort('B')}
    if wrA then
${write('DIA', 'ADA', 'WA')}
    end if;
    if wrB then
${write('DIB', 'ADB', 'WB')}
    end if;
    if RESETMODE_A = "ASYNC" and RSTA = '1' then lA := (others => '0'); end if;
    if RESETMODE_B = "ASYNC" and RSTB = '1' then lB := (others => '0'); end if;
    DOA <= lA(17 downto 0);
    DOB <= lB(17 downto 0);
  end process;
end silinx;`;

// the pseudo dual port: a clock a port, or one (single)
const pdp = (name, single) => {
  const [cw, cr] = single ? ['CLK', 'CLK'] : ['CLKW', 'CLKR'];
  return `
${IEEE}
entity ${name} is
  generic (DATA_WIDTH_W, DATA_WIDTH_R : string := "X36"; OUTREG : string := "BYPASSED"; RESETMODE : string := "SYNC"; GSR : string := "ENABLED";
    ECC : string := "DISABLED"; CSDECODE_W, CSDECODE_R : string := "000"; ASYNC_RST_RELEASE : string := "SYNC"; INIT_DATA : string := "STATIC";
    ${inits(64)});
  port (DO : out std_logic_vector(35 downto 0); ONEBITERR, TWOBITERR : out std_ulogic; DI : in std_logic_vector(35 downto 0) := (others => '0');
    ADW, ADR : in std_logic_vector(13 downto 0) := (others => '0'); CSW, CSR : in std_logic_vector(2 downto 0) := (others => '0');
    ${single ? 'CLK' : 'CLKW, CLKR'}, RST : in std_ulogic := '0'; CEW, CER : in std_ulogic := '1');
end ${name};
architecture silinx of ${name} is
${EBR_FUNCS}  constant WW : integer := wid(DATA_WIDTH_W);
  constant WR : integer := wid(DATA_WIDTH_R);
${CSFUNC}begin
${width(name, 'DATA_WIDTH_W')}
${width(name, 'DATA_WIDTH_R')}
${noReg(name, 'OUTREG', 'BYPASSED')}
${NO_ECC(name)}
  process (${single ? 'CLK' : 'CLKW, CLKR'}, RST)
${VARS}
    variable l : std_logic_vector(35 downto 0) := (others => '0');
  begin
${EBR_LOAD}
    if rising_edge(${cr}) and CER = '1' and CSR = cscode(CSDECODE_R) then
      if RESETMODE = "SYNC" and RST = '1' then l := (others => '0');
      else
${read('l', 'ADR', 'WR')}
      end if;
    end if;
    if rising_edge(${cw}) and CEW = '1' and CSW = cscode(CSDECODE_W) then
${write('DI', 'ADW', 'WW')}
    end if;
    if RESETMODE = "ASYNC" and RST = '1' then l := (others => '0'); end if;
    DO <= l;
  end process;
  ONEBITERR <= '0';
  TWOBITERR <= '0';
end silinx;`;
};

const lramPort = (x) => `      if CE${x} = '1' and CS${x} = '1' then
        if RESETMODE = "SYNC" and RST${x} = '1' then l${x} := (others => '0');
        elsif WE${x} /= '1' then
          k := uint(AD${x});
          if k < 0 then l${x} := (others => 'X'); else l${x} := mem(k); end if;
        end if;
        wr${x} := WE${x} = '1';
      end if;`;
const lramWrite = (x) => `      if wr${x} then
        k := uint(AD${x});
        for b in 0 to 3 loop
          if k >= 0 and BEN${x}_N(b) = '0' then mem(k)(8 * b + 7 downto 8 * b) := DI${x}(8 * b + 7 downto 8 * b); end if;
        end loop;
      end if;`;
const DPSC512K = `
${IEEE}
entity DPSC512K is
  generic (OUTREG_A, OUTREG_B : string := "NO_REG"; GSR : string := "ENABLED"; RESETMODE : string := "SYNC";
    ASYNC_RESET_RELEASE : string := "SYNC"; ECC_BYTE_SEL : string := "ECC_EN";
    ${inits(128)});
  port (DOA, DOB : out std_logic_vector(31 downto 0); ERRDECA, ERRDECB : out std_logic_vector(1 downto 0);
    DIA, DIB : in std_logic_vector(31 downto 0) := (others => '0'); ADA, ADB : in std_logic_vector(13 downto 0) := (others => '0');
    BENA_N, BENB_N : in std_logic_vector(3 downto 0) := (others => '0');
    CLK, WEA, WEB, RSTA, RSTB : in std_ulogic := '0'; CEA, CEB, CSA, CSB, CEOUTA, CEOUTB : in std_ulogic := '1');
end DPSC512K;
architecture silinx of DPSC512K is
${FUNCS}  type mem_t is array (0 to 16383) of std_logic_vector(31 downto 0);
  -- (word i of an INITVAL: 8 of its 10 digits)
  function word(s : string; i : integer) return std_logic_vector is
    variable r : std_logic_vector(31 downto 0) := (others => '0');
    variable p : integer;
  begin
    for q in 0 to 7 loop
      p := s'length - 10 * i - q;
      if p >= 3 then
        if s(p) /= '0' then r(4 * q + 3 downto 4 * q) := nib(s(p)); end if;
      end if;
    end loop;
    return r;
  end function;
begin
${noReg('DPSC512K', 'OUTREG_A', 'NO_REG')}
${noReg('DPSC512K', 'OUTREG_B', 'NO_REG')}
${refuse('ECC_BYTE_SEL = "BYTE_EN"', '"DPSC512K: its ECC (ECC_BYTE_SEL \'" & ECC_BYTE_SEL & "\') is not modelled"')}
  process (CLK, RSTA, RSTB)
    variable mem : mem_t := (others => (others => '0'));
    variable started : boolean := false;
    variable k : integer;
    variable wrA, wrB : boolean;
    variable lA, lB : std_logic_vector(31 downto 0) := (others => '0');
  begin
    if not started then
      started := true;
${range(128).map((j) => `      if INITVAL_${hex2(j)}'length > 4 then for i in 0 to 127 loop mem(${128 * j} + i) := word(INITVAL_${hex2(j)}, i); end loop; end if;`).join('\n')}
    end if;
    if rising_edge(CLK) then
      wrA := false; wrB := false;
${lramPort('A')}
${lramPort('B')}
${lramWrite('A')}
${lramWrite('B')}
    end if;
    if RESETMODE = "ASYNC" and RSTA = '1' then lA := (others => '0'); end if;
    if RESETMODE = "ASYNC" and RSTB = '1' then lB := (others => '0'); end if;
    DOA <= lA;
    DOB <= lB;
  end process;
  ERRDECA <= "00";
  ERRDECB <= "00";
end silinx;`;

/** VHDL source of the Nexus's block RAMs (joined to nexus-prims.js's NEXUS_VHDL). */
export const NEXUS_BRAM_VHDL = [DP16K, pdp('PDP16K', false), pdp('PDPSC16K', true), DPSC512K].join('\n');
