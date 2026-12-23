// A latch on the 7-series (#9964): nextpnr's xilinx has no place for one and stopped on "no BELs remaining to implement cell type
// 'LDCE'"; Place & Route refuses the design before it, naming the latch's signal and its place in the sources, in VHDL and in
// Verilog, and says what to do. A design with registers alone is placed and routed as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { yosysNode, nextpnrXc7Node, loadBitDbXc7 } from '../packages/silinx-fpga/src/node.js';
import { LATCH_HINT, latchError, xc7Latches } from '../packages/silinx-fpga/src/xc7-latches.js';

const SPEC = { top: 'top', steps: ['synth', 'translate', 'par'], family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: 'xc7a35tcpg236-1' };
const pin = (loc, port) => `set_property -dict { PACKAGE_PIN ${loc} IOSTANDARD LVCMOS33 } [get_ports {${port}}]\n`;
const XDC = `${pin('W5', 'clk')}${pin('V17', 'd[0]')}${pin('V16', 'd[1]')}${pin('W16', 'e')}${pin('U16', 'q[0]')}${pin('E19', 'q[1]')}create_clock -period 10 -name clk [get_ports clk]\n`;
const flow = async (sources, { spec = SPEC, ...more } = {}) => {
  const files = {}, log = [];
  const r = await runOpenFlow(spec, { log: l => log.push(l), sources: () => sources, ucf: XDC, ucfName: 'top.xdc', yosys: yosysNode, nextpnr: { xc7: nextpnrXc7Node() }, bitDb: () => loadBitDbXc7(SPEC.part),
    write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save() {}, ...more });
  return { r, log, files };
};
const V = always => [{ path: 'src/top.v', lang: 'verilog', text: `module top(input clk, input [1:0] d, input e, output reg [1:0] q);
  reg [1:0] held;
  ${always}
  always @(posedge clk) q <= held;
endmodule
` }];
const VHDL = [{ path: 'src/top.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
entity top is
  port (clk, e : in std_logic; d : in std_logic_vector(1 downto 0); q : out std_logic_vector(1 downto 0));
end top;
architecture rtl of top is
  signal held : std_logic_vector(1 downto 0);
begin
  process (e, d)
  begin
    if e = '1' then
      held <= d;
    end if;
  end process;
  process (clk)
  begin
    if rising_edge(clk) then
      q <= held;
    end if;
  end process;
end rtl;
` }];
const refused = place => `the Silinx toolchain cannot place a latch on the 7-series yet: the design has a latch for <held> (${place})`;

for (const [lang, sources, place] of [['Verilog', V('always @* if (e) held = d;'), 'src/top.v:3'], ['VHDL', VHDL, 'src/top.vhd:9']]) {
  test(`#9964 a latch in ${lang}: Place & Route refuses it before nextpnr, its signal and its line said`, { timeout: 180000 }, async () => {
    let ran = false;
    const { r, log, files } = await flow(sources, { nextpnr: { xc7: { ...nextpnrXc7Node(), run: async () => { ran = true; throw new Error('nextpnr run'); } } } });
    assert.deepEqual([r.ok, r.error, ran], [false, refused(place), false], log.slice(-6).join('\n'));
    assert.ok(log.join('\n').includes(`ERROR:Silinx - ${refused(place)}`));
    assert.ok(log.join('\n').includes(LATCH_HINT));
    assert.equal(files['open/routed.fasm'], undefined);
  });
}

test('#9964 a latch in a design with the logic analyzer: refused the same, though the netlist\'s top is the analyzer\'s wrapper', { timeout: 180000 }, async () => {
  const spec = { ...SPEC, capture: { clock: 'clk', probes: ['q'], depth: 16, pre: 4, trigger: null } };
  const { r, log } = await flow(V('always @* if (e) held = d;'), { spec });
  assert.equal(r.error, refused('src/top.v:3').replace('<held>', '<dut.held>'), log.slice(-6).join('\n'));
});

test('#9964 the same design with a register in place of the latch: placed and routed, no warning', { timeout: 180000 }, async () => {
  const { r, log } = await flow(V('always @(posedge clk) if (e) held <= d;'));
  assert.ok(r.ok, r.error);
  assert.deepEqual(log.filter(l => /WARNING|ERROR|latch for/.test(l)), []);
});

test('xc7Latches, latchError: every kind of latch, one line for each signal, none known, more than five; null with none', () => {
  const nets = { a: { bits: [2, 3] }, 'u1.b': { bits: [4] }, $x: { hide_name: 1, bits: [5] } };
  for (const b of [6, 7, 8, 9]) nets[`n${b}`] = { bits: [b] };
  const of = list => {
    const cells = {};
    list.forEach(([type, bit], i) => { cells[`$auto$ff.cc:337:slice$${i}`] = { type, attributes: {}, port_directions: { Q: 'output' }, connections: { Q: [bit] } }; });
    return xc7Latches(JSON.stringify({ modules: { top: { cells, netnames: nets } } }), () => '', 'top');
  };
  assert.deepEqual(of([['LDCE', 2], ['LDCE', 3], ['LDPE_1', 4], ['FDCE', 6]]), [{ signal: 'a', file: null, line: null }, { signal: 'u1.b', file: null, line: null }]);
  assert.match(latchError(of([['LDCE', 2], ['LDPE', 4]])), /: the design has latches for <a>, <u1\.b>$/);
  assert.match(latchError(of([['LDCE_1', 5]])), /: the design has a latch for a signal with no name$/);
  assert.match(latchError(of([2, 4, 6, 7, 8, 9].map(b => ['LDCE', b]))), /<a>, <u1\.b>, <n6>, <n7>, <n8> and 1 more$/);
  assert.match(latchError([{ signal: 'a', file: 'src/a.v', line: 4 }]), /a latch for <a> \(src\/a\.v:4\)$/);
  assert.deepEqual([of([['FDRE', 2]]), xc7Latches(null, () => '', 'top'), latchError([])], [[], [], null]);
});
