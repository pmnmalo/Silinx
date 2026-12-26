// The Spartan-6's tri-state and bidirectional pins through the Silinx toolchain's flow (#10755), on the parts of its four
// boards, in Verilog and in VHDL: an output with an enable from a pin, an open-drain pin read back (an I2C bus's SDA) and a
// bidirectional pin whose enable is a flip-flop's: routed, each enable at its pad's T, simulated as its netlist, in the
// timing report, no warning.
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

const VERILOG = `module top(input clk, input en, input a, output reg r, output y, inout sda, inout io);
  reg low, ie, id;
  always @(posedge clk) begin low <= a & ~en; ie <= en; id <= a ^ r; r <= sda ^ io; end
  assign y = en ? a : 1'bz;
  assign sda = low ? 1'b0 : 1'bz;
  assign io = ie ? id : 1'bz;
endmodule
`;
const VHDL = `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk, en, a : in std_logic; r, y : out std_logic; sda, io : inout std_logic); end;
architecture rtl of top is
  signal low, ie, id, ri : std_logic;
begin
  process (clk) begin
    if rising_edge(clk) then low <= a and not en; ie <= en; id <= a xor ri; ri <= sda xor io; end if;
  end process;
  r <= ri;
  y <= a when en = '1' else 'Z';
  sda <= '0' when low = '1' else 'Z';
  io <= id when ie = '1' else 'Z';
end;
`;
// the ports' pins on each board's part, the clock's the board's
const BOARDS = {
  Nexys3: ['xc6slx16csg324-3', { clk: 'V10', en: 'V9', a: 'T10', r: 'U16', y: 'V16', sda: 'T18', io: 'U18' }],
  Atlys: ['xc6slx45csg324-3', { clk: 'L15', en: 'A10', a: 'D14', r: 'U18', y: 'M14', sda: 'N14', io: 'L14' }],
  'Mimas V2': ['xc6slx9csg324-2', { clk: 'V10', en: 'M16', a: 'L18', r: 'P15', y: 'P16', sda: 'N15', io: 'N16' }],
  'EDGE Spartan 6': ['xc6slx9tqg144-2', { clk: 'P84', en: 'P22', a: 'P21', r: 'P33', y: 'P32', sda: 'P30', io: 'P29' }],
};
let engine = null;
async function flow(part, pins, lang, source) {
  const store = {}, lines = [], [, device, pkg, speed] = /^(xc6slx\d+)([a-z]+\d+)(-\d)$/.exec(part);
  const ucf = Object.entries(pins).map(([p, loc]) => `NET "${p}" LOC = "${loc}" | IOSTANDARD = LVCMOS33;\n`).join('')
    + 'NET "sda" PULLUP;\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 10 ns;\n';
  const r = await runOpenFlow({ top: 'top', part, device, pkg, speed, family: 'spartan6', seed: 1, effort: 1, engine: 'nextpnr',
    steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'] }, {
    log: l => lines.push(l), sources: () => [{ path: lang === 'vhdl' ? 'top.vhd' : 'top.v', lang, text: source }], simSources: () => [], ucf, ucfName: 'top.ucf',
    device: () => loadDeviceCache(part), bitDb: () => loadBitDbS6(part), yosys: yosysNode, nextpnr: { spartan6: (engine ||= nextpnrS6Node()) },
    write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => store[n] ?? null, save: () => {} });
  return { ...r, store, lines };
}

for (const [board, [part, pins]] of Object.entries(BOARDS)) for (const [lang, source] of [['verilog', VERILOG], ['vhdl', VHDL]]) {
  test(`#10755 tri-state and bidirectional pins on the ${board}, in ${lang}: routed, simulated as the netlist, timed, no warning`, { timeout: 300000 }, async () => {
    const { ok, store, lines } = await flow(part, pins, lang, source);
    assert.equal(ok, true, lines.join('\n'));
    assert.deepEqual(lines.filter(l => /WARNING|ERROR/.test(l)), []);
    assert.ok(store['top.bit'].length > 300000);
    const design = parseXdl(store['open/routed.xdl']), pad = p => design.insts.find(i => i.name === p);
    const at = (p, pin) => design.nets.find(n => n.inpins.some(q => q.inst === p && q.pin === pin));
    // each enabled pad's data and enable, two nets, each to its pin; a plain output has none
    for (const [p, tri] of Object.entries({ r: false, y: true, sda: true, io: true })) {
      assert.equal(pad(p).cfg.find(c => c.attr === 'TUSED').value, tri ? '0' : '#OFF', p);
      assert.equal(!!at(p, 'T'), tri, p);
      if (tri) assert.ok(at(p, 'O') && at(p, 'O') !== at(p, 'T') && at(p, 'T').pips.length > 0, p);
    }
    const nl = readYosysJson(store['open/top.json'], { top: 'top' }), run = d => { const r = compareS6(nl, d, { cycles: 100, starts: 10 }); return r && `${r.what} at cycle ${r.cycle} of start ${r.start}`; };
    assert.equal(run(design), null);
    // (the comparison sees the enables: those of the two bidirectional pins exchanged are a difference)
    const other = { sda: 'io', io: 'sda' };
    assert.match(run({ ...design, nets: design.nets.map(n => ({ ...n, inpins: n.inpins.map(q => (q.pin === 'T' && other[q.inst] ? { ...q, inst: other[q.inst] } : q)) })) }), /^outputs at cycle /);
    // the clock's paths to the bidirectional pins, io's data and its enable; the enable's from its own pin
    const report = store['open/timing.txt'], out = /OFFSET OUT[^\n]*\n((?:  \S+ +[\d.]+ ns\n)+)/.exec(report)[1].trim().split('\n').map(l => l.trim().split(' ')[0]);
    assert.deepEqual(out.sort(), ['io', 'io', 'r', 'sda']);
    assert.match(report, /^  a +-> y +[\d.]+ ns$/m);
    assert.match(report, /^  en +-> y +[\d.]+ ns$/m);
  });
}
