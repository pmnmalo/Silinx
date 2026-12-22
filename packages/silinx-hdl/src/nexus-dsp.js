// Silinx - the Lattice Nexus's multipliers (#9212): nexus-prims.js's MULT9X9, MULT18X18, MULT18X36, MULT36X36 (Z = A × B), their
// pre-adder's MULTPREADD9X9, MULTPREADD18X18 (Z = A × (B + C), the sum of B's width), and the accumulators MULTADDSUB18X18,
// MULTADDSUB36X36 (Z = (C with LOADC, else Z) + CIN ± A × B, minus with ADDSUB) and MULTADDSUB9X9WIDE (the four products
// A0 × B0 … A3 × B3: Z = (C or Z) ± (A2B2 ± A3B3) ± (A0B0 ± A1B1), minus with ADDSUB(0), (3), (1), (2)), written from the
// behaviour of Yosys's techlibs/lattice (cells_sim_nexus.v's OXIDE_DSP_SIM). An operand is signed with its SIGNED* pin 1. The
// registers REG* ("REGISTER", their default, or "BYPASS"): the inputs', the controls', the products' (REGPIPELINE, the second one
// of the controls' and of C's too) and the output's, on CLK's rising edge with their CE*, cleared by their RST* before it: on the
// edge (RESETMODE "SYNC") or at once ("ASYNC"); they start at 0. An unknown operand gives an unknown product.
//
// Isomorphic ES module (browser + Node), no DOM.

import { entity } from './ecp5-prims.js';

const zeros = (w) => (w ? "(others => '0')" : "'0'");
const type = (w) => (w ? `std_logic_vector(${w - 1} downto 0)` : 'std_ulogic');

// a register of w bits (0: a scalar) from d to q, or its bypass; its reset pin and its enable's
const reg = (q, d, w, used, ce, rst) => ({
  decl: `  signal ${q}, ${q}_q : ${type(w)} := ${zeros(w)};\n`,
  body: `  process (CLK, ${rst})
  begin
    if RESETMODE = "ASYNC" and ${rst} = '1' then ${q}_q <= ${zeros(w)};
    elsif rising_edge(CLK) then
      if ${rst} = '1' then ${q}_q <= ${zeros(w)}; elsif ${ce} = '1' then ${q}_q <= ${d}; end if;
    end if;
  end process;
  ${q} <= ${d} when ${used} = "BYPASS" else ${q}_q;`,
});
const wire = (q, w) => ({ decl: `  signal ${q} : ${type(w)};\n`, body: '' });

const FUNCS = `  function known(v : std_logic_vector) return boolean is
  begin
    for i in v'range loop
      if v(i) /= '0' and v(i) /= '1' then return false; end if;
    end loop;
    return true;
  end function;
  -- (v made as long as w, by its sign with s)
  function ext(v : std_logic_vector; s : std_ulogic; w : std_logic_vector) return std_logic_vector is
    variable r : std_logic_vector(w'length - 1 downto 0);
  begin
    r := (others => s and v(v'left));
    r(v'length - 1 downto 0) := v;
    return r;
  end function;
  -- (the product, each operand signed with its s, made the product's width: its low bits the same; all X with an unknown bit; the
  -- type SIGNED is hidden by the accumulators' port of that name)
  function mul(a, b : std_logic_vector; sa, sb : std_ulogic) return std_logic_vector is
    variable p : unsigned(2 * (a'length + b'length) - 1 downto 0);
    variable u : std_logic_vector(a'length + b'length - 1 downto 0) := (others => 'X');
  begin
    if not known(a) or not known(b) or (sa /= '0' and sa /= '1') or (sb /= '0' and sb /= '1') then return u; end if;
    p := unsigned(ext(a, sa, u)) * unsigned(ext(b, sb, u));
    return std_logic_vector(p(a'length + b'length - 1 downto 0));
  end function;
  -- (a + b, or a - b with s)
  function add(a, b : std_logic_vector; s : std_ulogic) return std_logic_vector is
    variable u : std_logic_vector(a'length - 1 downto 0) := (others => 'X');
  begin
    if not known(a) or not known(b) or (s /= '0' and s /= '1') then return u; end if;
    if s = '1' then return std_logic_vector(unsigned(a) - unsigned(b)); end if;
    return std_logic_vector(unsigned(a) + unsigned(b));
  end function;
`;

const inVec = (names, w) => `${names} : in std_logic_vector(${w - 1} downto 0) := (others => '0')`;
const inBit = (names, v = '0') => `${names} : in std_ulogic := '${v}'`;
const gens = (regs) => `${regs.join(', ')} : string := "REGISTER"; GSR : string := "ENABLED"; RESETMODE : string := "SYNC"`;
const make = (name, regs, ports, parts, body) => entity(name, ports.join('; '),
  [...parts.map((p) => p.body).filter(Boolean), ...body].join('\n'),
  { gens: gens(regs), decls: FUNCS + parts.map((p) => p.decl).join('') });

// a multiplier, with its pre-adder (pre)
function multiplier(name, aw, bw, pre = false) {
  const zw = aw + bw, abc = pre ? ['A', 'B', 'C'] : ['A', 'B'];
  const parts = [
    reg('ar', 'SIGNEDA & A', aw + 1, 'REGINPUTA', 'CEA', 'RSTA'),
    reg('br', 'SIGNEDB & B', bw + 1, 'REGINPUTB', 'CEB', 'RSTB'),
    ...(pre ? [reg('cr', 'SIGNEDC & C', bw + 1, 'REGINPUTC', 'CEC', 'RSTC')] : []),
    wire('mb', bw), wire('sb', 0), wire('m', zw),
    reg('zr', 'm', zw, 'REGOUTPUT', 'CEOUT', 'RSTOUT'),
  ];
  return make(name, [...abc.map((x) => `REGINPUT${x}`), 'REGOUTPUT'], [
    `Z : out std_logic_vector(${zw - 1} downto 0)`, inVec('A', aw), inVec(pre ? 'B, C' : 'B', bw),
    inBit(['CLK', ...abc.map((x) => `SIGNED${x}`), ...abc.map((x) => `RST${x}`), 'RSTOUT'].join(', ')),
    inBit([...abc.map((x) => `CE${x}`), 'CEOUT'].join(', '), '1'),
  ], parts, [
    `  mb <= ${pre ? `add(br(${bw - 1} downto 0), cr(${bw - 1} downto 0), '0')` : `br(${bw - 1} downto 0)`};`,
    `  sb <= ${pre ? `br(${bw}) or cr(${bw})` : `br(${bw})`};`,
    `  m <= mul(ar(${aw - 1} downto 0), mb, ar(${aw}), sb);`,
    '  Z <= zr;',
  ]);
}

// the accumulators' C, LOADC: their two registers each
const zero = (name, w) => ({ decl: `  constant ${name} : ${type(w)} := ${zeros(w)};\n`, body: '' });
const LOAD = (zw) => [
  zero('z0', zw),
  reg('cr', 'C', zw, 'REGINPUTC', 'CEC', 'RSTC'), reg('cr2', 'cr', zw, 'REGPIPELINE', 'CEC', 'RSTC'),
  reg('lr', 'LOADC', 0, 'REGLOADC', 'CECTRL', 'RSTCTRL'), reg('lr2', 'lr', 0, 'REGLOADC2', 'CECTRL', 'RSTCTRL'),
  wire('base', zw), wire('zd', zw), reg('zr', 'zd', zw, 'REGOUTPUT', 'CEOUT', 'RSTOUT'),
];
const BASE = "  base <= cr2 when lr2 = '1' else zr when lr2 = '0' else (others => 'X');";

function accumulator(name, w) {
  const mw = 2 * w, zw = 3 * w;
  const parts = [
    reg('ar', 'SIGNED & A', w + 1, 'REGINPUTA', 'CEA', 'RSTA'), reg('br', 'SIGNED & B', w + 1, 'REGINPUTB', 'CEB', 'RSTB'),
    wire('m', mw), reg('mr', 'm', mw, 'REGPIPELINE', 'CEPIPE', 'RSTPIPE'),
    // (the product's sign and the subtraction, together)
    reg('sr', 'SIGNED & ADDSUB', 2, 'REGADDSUB', 'CECTRL', 'RSTCTRL'), reg('sr2', 'sr', 2, 'REGPIPELINE', 'CECTRL', 'RSTCTRL'),
    reg('ci', 'CIN', 0, 'REGCIN', 'CECIN', 'RSTCIN'), reg('ci2', 'ci', 0, 'REGPIPELINE', 'CECIN', 'RSTCIN'),
    ...LOAD(zw), wire('cv', zw),
  ];
  return make(name, ['REGINPUTA', 'REGINPUTB', 'REGINPUTC', 'REGADDSUB', 'REGLOADC', 'REGLOADC2', 'REGCIN', 'REGPIPELINE', 'REGOUTPUT'], [
    `Z : out std_logic_vector(${zw - 1} downto 0)`, inVec('A, B', w), inVec('C', zw),
    inBit('CLK, SIGNED, LOADC, ADDSUB, CIN, RSTA, RSTB, RSTC, RSTPIPE, RSTCTRL, RSTCIN, RSTOUT'),
    inBit('CEA, CEB, CEC, CEPIPE, CECTRL, CECIN, CEOUT', '1'),
  ], parts, [
    `  m <= mul(ar(${w - 1} downto 0), br(${w - 1} downto 0), ar(${w}), br(${w}));`,
    BASE,
    `  cv <= (0 => ci2, others => '0');`,
    `  zd <= add(add(base, cv, '0'), ext(mr, sr2(1), z0), sr2(0));`,
    '  Z <= zr;',
  ]);
}

function wide() {
  const n = [0, 1, 2, 3], pair = (x, i) => (i < 2 ? `${x}0${x}1` : `${x}2${x}3`);   // (A0A1, B2B3)
  const parts = [
    ...n.flatMap((i) => [
      reg(`a${i}r`, `SIGNED & A${i}`, 10, `REGINPUTAB${i}`, `CE${pair('A', i)}`, `RST${pair('A', i)}`),
      reg(`b${i}r`, `SIGNED & B${i}`, 10, `REGINPUTAB${i}`, `CE${pair('B', i)}`, `RST${pair('B', i)}`),
      wire(`m${i}`, 18), reg(`m${i}r`, `m${i}`, 18, 'REGPIPELINE', 'CEPIPE', 'RSTPIPE'),
    ]),
    // (the sums' sign and the four subtractions; their second register REGADDSUB's too)
    reg('sr', 'SIGNED & ADDSUB', 5, 'REGADDSUB', 'CECTRL', 'RSTCTRL'), reg('sr2', 'sr', 5, 'REGADDSUB', 'CECTRL', 'RSTCTRL'),
    ...LOAD(54), zero('z19', 19), wire('s0', 19), wire('s1', 19),
  ];
  return make('MULTADDSUB9X9WIDE', [...n.map((i) => `REGINPUTAB${i}`), 'REGINPUTC', 'REGADDSUB', 'REGLOADC', 'REGLOADC2', 'REGPIPELINE', 'REGOUTPUT'], [
    'Z : out std_logic_vector(53 downto 0)', inVec(n.flatMap((i) => [`A${i}`, `B${i}`]).join(', '), 9), inVec('C', 54), inVec('ADDSUB', 4),
    inBit('CLK, SIGNED, LOADC, RSTA0A1, RSTA2A3, RSTB0B1, RSTB2B3, RSTC, RSTCTRL, RSTPIPE, RSTOUT'),
    inBit('CEA0A1, CEA2A3, CEB0B1, CEB2B3, CEC, CECTRL, CEPIPE, CEOUT', '1'),
  ], parts, [
    ...n.map((i) => `  m${i} <= mul(a${i}r(8 downto 0), b${i}r(8 downto 0), a${i}r(9), b${i}r(9));`),
    '  s0 <= add(ext(m0r, sr2(4), z19), ext(m1r, sr2(4), z19), sr2(2));',
    '  s1 <= add(ext(m2r, sr2(4), z19), ext(m3r, sr2(4), z19), sr2(3));',
    BASE,
    '  zd <= add(add(base, ext(s1, sr2(4), z0), sr2(0)), ext(s0, sr2(4), z0), sr2(1));',
    '  Z <= zr;',
  ]);
}

/** VHDL source of the Nexus's multipliers (joined to nexus-prims.js's NEXUS_VHDL). */
export const NEXUS_DSP_VHDL = [
  multiplier('MULT9X9', 9, 9), multiplier('MULT18X18', 18, 18), multiplier('MULT18X36', 18, 36), multiplier('MULT36X36', 36, 36),
  multiplier('MULTPREADD9X9', 9, 9, true), multiplier('MULTPREADD18X18', 18, 18, true),
  accumulator('MULTADDSUB18X18', 18), accumulator('MULTADDSUB36X36', 36), wide(),
].join('\n');
