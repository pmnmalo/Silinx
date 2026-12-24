// An instantiated Spartan-6 DSP48A1 (#10414, packages/silinx-fpga/src/fpga/s6/dsp-netlist.js): its cascade inputs open or at
// 0 and its registers left out at Xilinx's defaults, through the Silinx toolchain's flow: the configuration and the bitstream
// of the same one with all of them written out, in Verilog and in VHDL. What Place & Route cannot do is refused by Map, with
// what to use; an inferred one's netlist is left as it is.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { nextpnrS6Node } from '../packages/silinx-fpga/src/nextpnr-s6-node.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { DSP_REG_DEFAULTS, lowerDspsS6 } from '../packages/silinx-fpga/src/fpga/s6/dsp-netlist.js';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';

const PART = 'xc6slx16csg324-3', UCF = 'NET "clk" LOC = "V10";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns;\n';
const ALL = ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'], TO_MAP = ALL.slice(0, 3);
let engine = null;
async function run(source, lang, steps) {
  const store = {}, lines = [];
  const r = await runOpenFlow({ top: 'top', part: PART, device: 'xc6slx16', pkg: 'csg324', speed: '-3', family: 'spartan6', seed: 1, effort: 1, engine: 'nextpnr', steps }, {
    log: l => lines.push(l), sources: () => [{ path: lang === 'vhdl' ? 'top.vhd' : 'top.v', lang, text: source }], simSources: () => [], ucf: UCF, ucfName: 'top.ucf',
    device: () => loadDeviceCache(PART), bitDb: () => loadBitDbS6(PART), yosys: yosysNode, nextpnr: { spartan6: (engine ||= nextpnrS6Node()) },
    write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => store[n] ?? null, save: () => {} });
  assert.deepEqual(lines.filter(l => /^\s*WARNING/.test(l)), []);
  return { ok: r.ok, lines, store };
}
async function built(source, lang) {
  const { ok, lines, store } = await run(source, lang, ALL);
  assert.equal(ok, true, lines.join('\n'));
  // (the .bit from its sync word: its header has the time)
  const bit = Buffer.from(store['top.bit']), dsp = parseXdl(store['open/routed.xdl']).insts.filter(i => i.type === 'DSP48A1');
  assert.equal(dsp.length, 1);
  return { bits: bit.subarray(bit.indexOf(Buffer.from([0xaa, 0x99, 0x55, 0x66]))), cfg: Object.fromEntries(dsp[0].cfg.map(c => [c.attr, c.value])) };
}

// the defaults of the vendor's library (UNISIM; Yosys's copy, techlibs/xilinx/cells_xtra.v)
const DEFAULTS = { A0REG: 0, A1REG: 1, B0REG: 0, B1REG: 1, CARRYINREG: 1, CARRYOUTREG: 1, CREG: 1, DREG: 1, MREG: 1, OPMODEREG: 1, PREG: 1 };
const CE = ['A', 'B', 'C', 'CARRYIN', 'D', 'M', 'OPMODE', 'P'];
// a DSP48A1 `name`, P = A x B: its parameters, and its pins but those every one of them has (n: the registers inverted, so that
// Yosys packs none of them into the DSP48A1's own)
const dsp = (name, params, pins) => `DSP48A1 #(${Object.entries(params).map(([k, v]) => `.${k}(${typeof v === 'string' ? `"${v}"` : v})`).join(', ')}) ${name} (.CLK(clk), .A(n[35:18]), .B(n[17:0]), .C(48'd0), .D(18'd0),
    ${CE.map(r => `.CE${r}(1'b1), .RST${r}(1'b0)`).join(', ')}, ${pins});\n`;
const verilog = body => `module top(input clk, input d, output reg q);
  reg [35:0] s = 0; wire [35:0] n = ~s; wire [47:0] p;
  always @(posedge clk) begin s <= {s[34:0], d}; q <= ^p; end
  ${body}
endmodule
`;
const vhdl = (params, cascade) => `library ieee; use ieee.std_logic_1164.all; library unisim; use unisim.vcomponents.all;
entity top is port (clk, d : in std_logic; q : out std_logic); end;
architecture rtl of top is
  signal s : std_logic_vector(35 downto 0) := (others => '0'); signal n : std_logic_vector(35 downto 0); signal p : std_logic_vector(47 downto 0);
begin
  n <= not s;
  process (clk) variable x : std_logic; begin if rising_edge(clk) then
    s <= s(34 downto 0) & d; x := '0'; for i in p'range loop x := x xor p(i); end loop; q <= x;
  end if; end process;
  u : DSP48A1 ${params ? `generic map (${Object.entries(params).map(([k, v]) => `${k} => ${v}`).join(', ')})` : ''}
    port map (CLK => clk, A => n(35 downto 18), B => n(17 downto 0), C => (others => '0'), D => (others => '0'), OPMODE => "00000001", P => p,
      ${CE.map(r => `CE${r} => '1', RST${r} => '0'`).join(', ')}${cascade});
end;
`;
const X = ".OPMODE(8'b00000001), .P(p)";   // (P = M)
const DESIGNS = {
  verilog: { left: verilog(dsp('u', {}, X)), written: verilog(dsp('u', DEFAULTS, `${X}, .PCIN(48'd0), .CARRYIN(1'b0)`)), off: verilog(dsp('u', { MREG: 0, PREG: 0 }, X)) },
  vhdl: { left: vhdl(null, ", PCIN => (others => '0'), CARRYIN => '0'"), written: vhdl(DEFAULTS, ", PCIN => (others => '0'), CARRYIN => '0'"), off: vhdl({ MREG: 0, PREG: 0 }, ", PCIN => (others => '0'), CARRYIN => '0'") },
};
const regsOf = cfg => Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, +cfg[k]]));

for (const [lang, d] of Object.entries(DESIGNS)) {
  test(`a DSP48A1 with nothing on its cascade and its registers left out, ${lang}: the bitstream with Xilinx's defaults written out`, async () => {
    const left = await built(d.left, lang), written = await built(d.written, lang), off = await built(d.off, lang);
    assert.deepEqual(regsOf(left.cfg), DEFAULTS);
    assert.deepEqual(left.cfg, written.cfg);
    assert.ok(left.bits.equals(written.bits), 'the bitstream differs');
    // the ones the source writes are kept
    assert.deepEqual(regsOf(off.cfg), { ...DEFAULTS, MREG: 0, PREG: 0 });
    assert.ok(!off.bits.equals(left.bits), 'the registers are not in the bitstream');
  });
}

const PC = 'wire [47:0] pc; wire co;\n  ';
const REFUSED = {
  'a cascade, PCOUT to PCIN': [PC + dsp('u0', {}, ".OPMODE(8'b00000001), .PCOUT(pc)") + dsp('u1', {}, ".OPMODE(8'b00000101), .PCIN(pc), .P(p)"),
    'u1 (DSP48A1): the cascade from u0, PCOUT to PCIN, is not implemented: use C in place of PCIN'],
  'a cascade, CARRYOUT to CARRYIN': [PC + dsp('u0', {}, ".OPMODE(8'b00000001), .CARRYOUT(co)") + dsp('u1', { CARRYINSEL: 'CARRYIN' }, `${X}, .CARRYIN(co)`),
    'u1 (DSP48A1): the cascade from u0, CARRYOUT to CARRYIN, is not implemented: use OPMODE(5), with CARRYINSEL OPMODE5, in place of CARRYIN'],
  'PCIN from the logic': [dsp('u', {}, `${X}, .PCIN({12'd0, s})`), 'u (DSP48A1): only another DSP48A1 can drive its PCIN, the logic has no wire to it: use C in place of PCIN'],
  'CARRYIN from the logic': [dsp('u', {}, `${X}, .CARRYIN(d)`),
    'u (DSP48A1): only another DSP48A1 can drive its CARRYIN, the logic has no wire to it: use OPMODE(5), with CARRYINSEL OPMODE5, in place of CARRYIN'],
  'PCIN added, with nothing on it': [dsp('u', {}, ".OPMODE(8'b00000101), .P(p)"), 'u (DSP48A1): its OPMODE(3:2) = 01 adds PCIN, which nothing drives: OPMODE(3:2) = 00 adds 0'],
  'CARRYIN selected, with nothing on it': [dsp('u', { CARRYINSEL: 'CARRYIN' }, X), 'u (DSP48A1): its CARRYINSEL = CARRYIN takes CARRYIN, which nothing drives: use OPMODE(5), with CARRYINSEL OPMODE5'],
  'PCOUT to the logic': [dsp('u', {}, ".OPMODE(8'b00000001), .PCOUT(p)"), 'u (DSP48A1): its PCOUT reaches another DSP48A1 only, not the logic: use P'],
  'CARRYOUT to the logic': [`${PC}assign p[47:1] = 47'd0;\n  ${dsp('u', {}, ".OPMODE(8'b00000001), .CARRYOUT(p[0])")}`, 'u (DSP48A1): its CARRYOUT reaches another DSP48A1 only, not the logic: use CARRYOUTF'],
  'BCOUT to the logic': [`assign p[47:18] = 30'd0;\n  ${dsp('u', {}, ".OPMODE(8'b00000001), .BCOUT(p[17:0])")}`, 'u (DSP48A1): its BCOUT reaches another DSP48A1 only, not the logic: use B'],
};
for (const [name, [body, message]] of Object.entries(REFUSED)) {
  test(`refused by Map: ${name}`, async () => {
    const { ok, lines } = await run(verilog(body), 'verilog', TO_MAP);
    assert.equal(ok, false);
    assert.deepEqual(lines.filter(l => l.startsWith('ERROR:Silinx - ')), [`ERROR:Silinx - ${message}`]);
  });
}

test('the netlist: only what is left out is changed', () => {
  const json = (parameters, connections) => JSON.stringify({ modules: { top: { cells: { u: { type: 'DSP48A1', parameters, port_directions: { A: 'input', PCIN: 'input', CARRYIN: 'input' }, connections } } } } });
  const cell = text => JSON.parse(text).modules.top.cells.u;
  assert.deepEqual(DSP_REG_DEFAULTS, DEFAULTS);
  const inferred = json(Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, '0'])), { A: [2, '0'] });
  assert.equal(lowerDspsS6(inferred), inferred);
  const other = '{"modules": {"top": {"cells": {"m": {"type": "MULT18X18SIO", "connections": {"PCIN": ["0"]}}}}}}';
  assert.equal(lowerDspsS6(other), other);
  const u = cell(lowerDspsS6(json({ MREG: '00000000000000000000000000000000' }, { A: [2, '0'], PCIN: ['0', 'x'], CARRYIN: ['0'] })));
  assert.deepEqual(u.connections, { A: [2, '0'] });
  assert.deepEqual(u.port_directions, { A: 'input' });
  assert.deepEqual(Object.fromEntries(Object.entries(u.parameters).map(([k, v]) => [k, parseInt(v, 2)])), { ...DEFAULTS, MREG: 0 });
  // (a net on one bit: the pin stays, for the check to name)
  assert.deepEqual(cell(lowerDspsS6(json({}, { PCIN: ['0', 5] }))).connections, { PCIN: ['0', 5] });
});
