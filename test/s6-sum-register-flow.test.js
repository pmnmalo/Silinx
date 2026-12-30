// A Spartan-6 carry's sum registered beside its select's register, through the Silinx toolchain's flow (#11934), on the parts of the
// Nexys3 and the EDGE Spartan 6, in Verilog and in VHDL: a number inverted and negated, a function and its sum with a carry in:
// routed, simulated as the netlist, the bitstream, no warning.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { nextpnrS6Node } from '../packages/silinx-fpga/src/nextpnr-s6-node.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { compareS6 } from '../packages/silinx-fpga/test/fpga-sim-s6.js';

const DESIGNS = {
  'a number inverted and negated (Verilog)': ['verilog', `module top(input clk, input en, input [4:0] sel, output reg q);
  reg [7:0] a = 0, p = 0, s = 0;
  always @(posedge clk) begin a <= {a[6:0], en}; p <= ~a; s <= -a; q <= sel[4] ? p[sel[2:0]] : s[sel[2:0]] ^ sel[3]; end
endmodule
`],
  'a number inverted and negated (VHDL)': ['vhdl', `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity top is port (clk, en : in std_logic; sel : in std_logic_vector(4 downto 0); q : out std_logic); end;
architecture rtl of top is
  signal a, p, s : signed(7 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      a <= a(6 downto 0) & en; p <= not a; s <= -a;
      if sel(4) = '1' then q <= p(to_integer(unsigned(sel(2 downto 0)))); else q <= s(to_integer(unsigned(sel(2 downto 0)))) xor sel(3); end if;
    end if;
  end process;
end;
`],
  'a function and its sum with a carry in, both registered (Verilog)': ['verilog', `module top(input clk, input en, input [4:0] sel, output reg q);
  reg [16:0] z = 0; reg [7:0] p = 0, s = 0;
  wire [7:0] f = z[7:0] ^ z[15:8];
  always @(posedge clk) begin z <= {z[15:0], en}; p <= f; s <= f + z[16]; q <= sel[4] ? p[sel[2:0]] : s[sel[2:0]] ^ sel[3]; end
endmodule
`],
};
const BOARDS = { Nexys3: ['xc6slx16csg324-3', 'V10'], 'EDGE Spartan 6': ['xc6slx9tqg144-2', 'P84'] };
let engine = null;
async function flow(part, clk, lang, text) {
  const store = {}, lines = [], [, device, pkg, speed] = /^(xc6slx\d+)([a-z]+\d+)(-\d)$/.exec(part);
  const ucf = `NET "clk" LOC = "${clk}" | IOSTANDARD = LVCMOS33;\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns;\n`;
  const r = await runOpenFlow({ top: 'top', part, device, pkg, speed, family: 'spartan6', seed: 1, effort: 1, engine: 'nextpnr',
    steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'] }, {
    log: l => lines.push(l), sources: () => [{ path: lang === 'vhdl' ? 'top.vhd' : 'top.v', lang, text }], simSources: () => [], ucf, ucfName: 'top.ucf',
    device: () => loadDeviceCache(part), bitDb: () => loadBitDbS6(part), yosys: yosysNode, nextpnr: { spartan6: (engine ||= nextpnrS6Node()) },
    write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => store[n] ?? null, save: () => {} });
  return { ...r, store, lines };
}

for (const [board, [part, clk]] of Object.entries(BOARDS)) for (const [name, [lang, text]] of Object.entries(DESIGNS)) {
  test(`#11934 ${name} on the ${board}: routed, simulated as the netlist, no warning`, { timeout: 300000 }, async () => {
    const { ok, store, lines } = await flow(part, clk, lang, text);   // (before: "its pin BMUX carries …" and a register, at Map)
    assert.equal(ok, true, lines.join('\n'));
    assert.deepEqual(lines.filter(l => /WARNING|ERROR/.test(l)), []);
    assert.ok(store['top.bit'].length > 300000);
    // (nextpnr's own packer would put a second flip-flop on the output: Silinx's Map's sites, placed by nextpnr)
    assert.equal(lines.filter(l => /^Placed \d+ sites by nextpnr/.test(l)).length, 1, lines.join('\n'));
    const nl = readYosysJson(store['open/top.json'], { top: 'top' }), d = compareS6(nl, parseXdl(store['open/routed.xdl']), { cycles: 100, starts: 10 });
    assert.equal(d && `${d.what} at cycle ${d.cycle} of start ${d.start}`, null);
  });
}
