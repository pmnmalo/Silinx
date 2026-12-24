// An instantiated Spartan-6 block RAM whose parameters the source leaves out (#10413), through the Silinx toolchain's flow: the
// configuration and the bitstream of the same one with Xilinx's defaults written out, in Verilog and in VHDL.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { nextpnrS6Node } from '../packages/silinx-fpga/src/nextpnr-s6-node.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';

const PART = 'xc6slx16csg324-3', UCF = 'NET "clk" LOC = "V10";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns;\n';
let engine = null;
async function flow(source, lang) {
  const store = {}, lines = [];
  const r = await runOpenFlow({ top: 'top', part: PART, device: 'xc6slx16', pkg: 'csg324', speed: '-3', family: 'spartan6', seed: 1, effort: 1, engine: 'nextpnr',
    steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'] }, {
    log: l => lines.push(l), sources: () => [{ path: lang === 'vhdl' ? 'top.vhd' : 'top.v', lang, text: source }], simSources: () => [], ucf: UCF, ucfName: 'top.ucf',
    device: () => loadDeviceCache(PART), bitDb: () => loadBitDbS6(PART), yosys: yosysNode, nextpnr: { spartan6: (engine ||= nextpnrS6Node()) },
    write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => store[n] ?? null, save: () => {} });
  assert.equal(r.ok, true, lines.join('\n'));
  assert.deepEqual(lines.filter(l => /^\s*WARNING/.test(l)), []);
  // (the .bit from its sync word: its header has the time)
  const bit = Buffer.from(store['top.bit']), ram = parseXdl(store['open/routed.xdl']).insts.filter(i => /^RAMB/.test(i.type));
  assert.equal(ram.length, 1);
  return { bits: bit.subarray(bit.indexOf(Buffer.from([0xaa, 0x99, 0x55, 0x66]))), cfg: Object.fromEntries(ram[0].cfg.map(c => [c.attr, c.value])) };
}

// the defaults of the vendor's library (UNISIM; Yosys's copy, techlibs/xilinx/cells_xtra.v), port B unused
const DEFAULTS = { DATA_WIDTH_B: 0, DOA_REG: 0, DOB_REG: 0, EN_RSTRAM_A: 'TRUE', EN_RSTRAM_B: 'TRUE', RSTTYPE: 'SYNC', RST_PRIORITY_A: 'CE', RST_PRIORITY_B: 'CE', WRITE_MODE_A: 'WRITE_FIRST', WRITE_MODE_B: 'WRITE_FIRST' };
const defaults = type => ({ ...DEFAULTS, ...(type === 'RAMB8BWER' ? { RAM_MODE: 'TDP' } : {}) });
const quoted = v => (typeof v === 'string' ? `"${v}"` : v);
const PORT_A = {
  RAMB16BWER: { clk: 'CLKA', en: 'ENA', we: ['WEA', 4], addr: ['ADDRA', 14], di: ['DIA', 32], dip: ['DIPA', 4], dout: 'DOA' },
  RAMB8BWER: { clk: 'CLKAWRCLK', en: 'ENAWREN', we: ['WEAWEL', 2], addr: ['ADDRAWRADDR', 13], di: ['DIADI', 16], dip: ['DIPADIP', 2], dout: 'DOADO' },
};
const HDL = {
  verilog: (type, params) => {
    const p = PORT_A[type], a = p.addr[1] - 3, dw = p.di[1];
    return `module top(input clk, input d, output reg q);
  reg [23:0] s = 0; wire [${dw - 1}:0] o;
  always @(posedge clk) begin s <= {s[22:0], d}; q <= ^o[7:0]; end
  ${type} #(.DATA_WIDTH_A(9), .INIT_00(256'h1234567890abcdef)${Object.entries(params).map(([k, v]) => `, .${k}(${quoted(v)})`).join('')}) m (.${p.clk}(clk), .${p.en}(1'b1), .RSTA(1'b0), .REGCEA(1'b0),
    .${p.we[0]}({${p.we[1]}{s[0]}}), .${p.addr[0]}({s[${a}:1], 3'b000}), .${p.di[0]}({${dw - 8}'b0, s[23:16]}), .${p.dip[0]}(${p.dip[1]}'b0), .${p.dout}(o));
endmodule
`;
  },
  vhdl: (type, params) => {
    const p = PORT_A[type], a = p.addr[1] - 3, dw = p.di[1];
    return `library ieee; use ieee.std_logic_1164.all; library unisim; use unisim.vcomponents.all;
entity top is port (clk, d : in std_logic; q : out std_logic); end;
architecture rtl of top is
  signal s : std_logic_vector(23 downto 0) := (others => '0'); signal o, di : std_logic_vector(${dw - 1} downto 0);
  signal we : std_logic_vector(${p.we[1] - 1} downto 0); signal ad : std_logic_vector(${p.addr[1] - 1} downto 0);
begin
  process (clk) begin if rising_edge(clk) then
    s <= s(22 downto 0) & d; q <= o(0) xor o(1) xor o(2) xor o(3) xor o(4) xor o(5) xor o(6) xor o(7);
  end if; end process;
  we <= (others => s(0)); ad <= s(${a} downto 1) & "000"; di(${dw - 1} downto 8) <= (others => '0'); di(7 downto 0) <= s(23 downto 16);
  m : ${type} generic map (DATA_WIDTH_A => 9, INIT_00 => X"${'1234567890ABCDEF'.padStart(64, '0')}"${Object.entries(params).map(([k, v]) => `, ${k} => ${quoted(v)}`).join('')})
    port map (${p.clk} => clk, ${p.en} => '1', RSTA => '0', REGCEA => '0', ${p.we[0]} => we, ${p.addr[0]} => ad, ${p.di[0]} => di, ${p.dip[0]} => (others => '0'), ${p.dout} => o,
      ${type === 'RAMB16BWER' ? "CLKB => '0', ENB => '0', RSTB => '0', REGCEB => '0', WEB => (others => '0'), ADDRB => (others => '0'), DIB => (others => '0'), DIPB => (others => '0'), DOPA => open, DOB => open, DOPB => open"
    : "CLKBRDCLK => '0', ENBRDEN => '0', RSTBRST => '0', REGCEBREGCE => '0', WEBWEU => (others => '0'), ADDRBRDADDR => (others => '0'), DIBDI => (others => '0'), DIPBDIP => (others => '0'), DOPADOP => open, DOBDO => open, DOPBDOP => open"});
end;
`;
  },
};
for (const type of Object.keys(PORT_A)) {
  for (const lang of Object.keys(HDL)) {
    test(`#10413 a ${type} with its parameters left out, in ${lang}: the defaults' configuration and bitstream; no warning`, { timeout: 300000 }, async () => {
      const want = defaults(type), out = await flow(HDL[lang](type, {}), lang), written = await flow(HDL[lang](type, want), lang);
      for (const r of [out, written]) for (const [k, v] of Object.entries({ DATA_WIDTH_A: 9, ...want })) assert.equal(r.cfg[k], String(v), k);
      assert.deepEqual(out.cfg, written.cfg);
      assert.ok(out.bits.length > 100000 && out.bits.equals(written.bits));
      // (a parameter written otherwise is kept)
      if (lang === 'verilog') {
        const other = await flow(HDL[lang](type, { DATA_WIDTH_B: 18, RST_PRIORITY_A: 'SR', EN_RSTRAM_B: 'FALSE', WRITE_MODE_A: 'READ_FIRST' }), lang);
        assert.deepEqual(['DATA_WIDTH_B', 'RST_PRIORITY_A', 'EN_RSTRAM_B', 'WRITE_MODE_A', 'RST_PRIORITY_B'].map(k => other.cfg[k]), ['18', 'SR', 'FALSE', 'READ_FIRST', 'CE']);
      }
    });
  }
}
