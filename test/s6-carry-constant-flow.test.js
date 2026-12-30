// A Spartan-6 carry stage's constant and carry in beside a LUT of six inputs, through the Silinx toolchain's flow (#11904), on the
// parts of the Nexys3 and the EDGE Spartan 6, in Verilog and in VHDL: a counter that stops at a value with a copy of it, and
// a sum of functions of six signals with a constant and a carry in: routed, simulated as the netlist, the bitstream, no warning.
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
  'a counter that stops, copied (Verilog)': ['verilog', `module top(input clk, input en, input [4:0] sel, output reg q);
  reg [31:0] i = 0, r = 0;
  wire [31:0] n = i + 1;
  always @(posedge clk) begin if (n < 32'd16) i <= n; if (en) r <= i; q <= r[sel]; end
endmodule
`],
  'a counter that stops, copied (VHDL)': ['vhdl', `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity top is port (clk, en : in std_logic; sel : in std_logic_vector(4 downto 0); q : out std_logic); end;
architecture rtl of top is
  signal i, r, n : unsigned(31 downto 0) := (others => '0');
begin
  n <= i + 1;
  process (clk) begin
    if rising_edge(clk) then
      if n < 16 then i <= n; end if;
      if en = '1' then r <= i; end if;
      q <= r(to_integer(unsigned(sel)));
    end if;
  end process;
end;
`],
  'a constant and a carry in added to functions of six (Verilog)': ['verilog', `module top(input clk, input en, input [4:0] sel, output reg q);
  reg [63:0] s = 64'h1234_9876_fedc_0f1e;
  always @(posedge clk) s <= {s[62:0], s[63] ^ en};
  wire [7:0] f;
  genvar k;
  generate for (k = 0; k < 8; k = k + 1) begin : g
    assign f[k] = s[k] ^ (s[k + 8] & s[k + 16]) ^ (s[k + 24] | s[k + 32]) ^ s[k + 40];
  end endgenerate
  reg [7:0] r = 0;
  always @(posedge clk) begin r <= f + 8'd90 + s[63]; q <= r[sel[2:0]] ^ (sel[4] & sel[3]); end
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
  test(`#11904 ${name} on the ${board}: routed, simulated as the netlist, no warning`, { timeout: 300000 }, async () => {
    const { ok, store, lines } = await flow(part, clk, lang, text);   // (before: "its pin CX carries i<1> and GLOBAL_LOGIC0" at Map)
    assert.equal(ok, true, lines.join('\n'));
    assert.deepEqual(lines.filter(l => /WARNING|ERROR/.test(l)), []);
    assert.ok(store['top.bit'].length > 300000);
    // (nextpnr's own packer would put the flip-flop on the pin: Silinx's Map's sites, placed by nextpnr)
    assert.equal(lines.filter(l => /^Placed \d+ sites by nextpnr/.test(l)).length, 1, lines.join('\n'));
    const nl = readYosysJson(store['open/top.json'], { top: 'top' }), d = compareS6(nl, parseXdl(store['open/routed.xdl']), { cycles: 100, starts: 10 });
    assert.equal(d && `${d.what} at cycle ${d.cycle} of start ${d.start}`, null);
  });
}
