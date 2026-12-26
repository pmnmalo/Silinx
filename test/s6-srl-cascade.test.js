// The Spartan-6's shift registers of 64 bits or more through the Silinx toolchain's flow (#11082), on the parts of its four
// boards, in Verilog and in VHDL: SRLC32Es in a chain, each one's last stage (Q31, MC31 on DMUX) into the next one's data
// (DX) in a slice: nextpnr's timing took DMUX as DX's, not the clock's, a combinational loop, and stopped. Routed, simulated
// as the netlist, no warning.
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

// chain: 64, 96 (with a clock enable) and 128 bits; beside: one of 32, no chain, beside a counter and gates; srls: the SRLC32Es
const DESIGNS = {
  'of 64, 96 and 128 bits': { srls: 9, chained: true, verilog: `module top(input clk, input d, input en, output q, output r, output s);
  reg [63:0] a;
  reg [95:0] b;
  reg [127:0] c;
  always @(posedge clk) begin a <= {a[62:0], d}; if (en) b <= {b[94:0], d}; c <= {c[126:0], ~d}; end
  assign q = a[63];
  assign r = b[95];
  assign s = c[127];
endmodule
`, vhdl: `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk, d, en : in std_logic; q, r, s : out std_logic); end;
architecture rtl of top is
  signal a : std_logic_vector(63 downto 0);
  signal b : std_logic_vector(95 downto 0);
  signal c : std_logic_vector(127 downto 0);
begin
  process (clk) begin
    if rising_edge(clk) then
      a <= a(62 downto 0) & d; c <= c(126 downto 0) & (not d);
      if en = '1' then b <= b(94 downto 0) & d; end if;
    end if;
  end process;
  q <= a(63);
  r <= b(95);
  s <= c(127);
end;
` },
  'of 32 bits beside other logic': { srls: 1, chained: false, verilog: `module top(input clk, input d, input en, output q, output r, output s);
  reg [31:0] a;
  reg [7:0] n = 0;
  always @(posedge clk) begin a <= {a[30:0], d ^ n[3]}; if (en) n <= n + 1; end
  assign q = a[31];
  assign r = a[31] ^ n[7];
  assign s = &n;
endmodule
`, vhdl: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity top is port (clk, d, en : in std_logic; q, r, s : out std_logic); end;
architecture rtl of top is
  signal a : std_logic_vector(31 downto 0);
  signal n : unsigned(7 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then a <= a(30 downto 0) & (d xor n(3)); if en = '1' then n <= n + 1; end if; end if;
  end process;
  q <= a(31);
  r <= a(31) xor n(7);
  s <= '1' when n = 255 else '0';
end;
` },
};
// the ports' pins on each board's part, the clock's the board's
const BOARDS = {
  Nexys3: ['xc6slx16csg324-3', { clk: 'V10', d: 'T10', en: 'V9', q: 'U16', r: 'V16', s: 'T18' }],
  Atlys: ['xc6slx45csg324-3', { clk: 'L15', d: 'A10', en: 'D14', q: 'U18', r: 'M14', s: 'N14' }],
  'Mimas V2': ['xc6slx9csg324-2', { clk: 'V10', d: 'M16', en: 'L18', q: 'P15', r: 'P16', s: 'N15' }],
  'EDGE Spartan 6': ['xc6slx9tqg144-2', { clk: 'P84', d: 'P22', en: 'P21', q: 'P33', r: 'P32', s: 'P30' }],
};
let engine = null;
async function flow(part, pins, lang, source) {
  const store = {}, lines = [], [, device, pkg, speed] = /^(xc6slx\d+)([a-z]+\d+)(-\d)$/.exec(part);
  const ucf = Object.entries(pins).map(([p, loc]) => `NET "${p}" LOC = "${loc}" | IOSTANDARD = LVCMOS33;\n`).join('')
    + 'NET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 10 ns;\n';
  const r = await runOpenFlow({ top: 'top', part, device, pkg, speed, family: 'spartan6', seed: 1, effort: 1, engine: 'nextpnr',
    steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'] }, {
    log: l => lines.push(l), sources: () => [{ path: lang === 'vhdl' ? 'top.vhd' : 'top.v', lang, text: source }], simSources: () => [], ucf, ucfName: 'top.ucf',
    device: () => loadDeviceCache(part), bitDb: () => loadBitDbS6(part), yosys: yosysNode, nextpnr: { spartan6: (engine ||= nextpnrS6Node()) },
    write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => store[n] ?? null, save: () => {} });
  return { ...r, store, lines };
}

for (const [board, [part, pins]] of Object.entries(BOARDS)) for (const [what, { srls, chained, ...sources }] of Object.entries(DESIGNS)) for (const [lang, source] of Object.entries(sources)) {
  test(`#11082 shift registers ${what} on the ${board}, in ${lang}: routed, simulated as the netlist, no warning`, { timeout: 300000 }, async () => {
    const { ok, store, lines } = await flow(part, pins, lang, source);
    assert.equal(ok, true, lines.join('\n'));
    assert.deepEqual(lines.filter(l => /WARNING|ERROR/.test(l)), []);
    assert.ok(store['top.bit'].length > 300000);
    const design = parseXdl(store['open/routed.xdl']), nl = readYosysJson(store['open/top.json'], { top: 'top' });
    assert.equal(nl.cells.filter(c => c.type === 'SRLC32E').length, srls);
    // the case: a slice whose DMUX, a register's last stage, goes to its own DX
    const last = design.insts.filter(i => i.cfg?.some(c => c.attr === 'DOUTMUX' && c.value === 'MC31')).map(i => i.name);
    assert.equal(design.nets.some(n => n.outpins.some(o => o.pin === 'DMUX' && last.includes(o.inst) && n.inpins.some(i => i.inst === o.inst && i.pin === 'DX'))), chained);
    const r = compareS6(nl, design, { cycles: 400, starts: 3 });
    assert.equal(r && `${r.what} at cycle ${r.cycle} of start ${r.start}`, null);
  });
}
