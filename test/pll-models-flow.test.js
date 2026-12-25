// The MMCME2_BASE and the EHXPLLJ (#10609) through the Silinx toolchain, from VHDL and from Verilog, against their simulation
// models: the clock nextpnr works out for each output from the same parameters is the model's, to nextpnr's hundredth of a MHz, and is met.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runFlow, yosysNode, loadBitDbXc7, nextpnrMachxo2Node, nextpnrXc7Node } from '../packages/silinx-fpga/src/node.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { simulate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';

const PERIOD = 83333;   // (ps: 12 MHz)
const VHDL = (lib, body, sigs) => `library IEEE; use IEEE.STD_LOGIC_1164.ALL; use IEEE.NUMERIC_STD.ALL;
${lib}
entity top is port (clk : in std_logic; led : out std_logic); end top;
architecture a of top is signal ${sigs} : std_logic; signal n : unsigned(15 downto 0) := (others => '0'); begin
${body}
process (c) begin if rising_edge(c) then n <= n + 1; end if; end process; led <= n(15); end a;`;
const VLOG = (body, sigs) => `module top(input clk, output led); wire ${sigs}; reg [15:0] n = 0;
${body}
always @(posedge c) n <= n + 1; assign led = n[15]; endmodule`;
const CASES = [
  { name: 'MMCME2_BASE on the Cmod A7\'s XC7A35T', spec: { family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: 'xc7a35tcpg236-1' }, ext: 'xdc',
    ucf: `set_property -dict { PACKAGE_PIN L17 IOSTANDARD LVCMOS33 } [get_ports clk]\nset_property -dict { PACKAGE_PIN A17 IOSTANDARD LVCMOS33 } [get_ports led]\ncreate_clock -name sys -period 83.333 [get_ports {clk}]\n`,
    tools: () => ({ nextpnr: { xc7: nextpnrXc7Node() }, bitDb: () => loadBitDbXc7('xc7a35tcpg236-1') }), mhz: 25.2,
    vhdl: VHDL('library UNISIM; use UNISIM.VComponents.all;', `u : MMCME2_BASE generic map (CLKIN1_PERIOD => 83.333, CLKFBOUT_MULT_F => 63.0, CLKOUT0_DIVIDE_F => 30.0) port map (CLKIN1 => clk, CLKFBIN => f, CLKFBOUT => f, CLKOUT0 => o, RST => '0', PWRDWN => '0');
b : BUFG port map (I => o, O => c);`, 'f, o, c'),
    verilog: VLOG(`MMCME2_BASE #(.CLKIN1_PERIOD(83.333), .CLKFBOUT_MULT_F(63.0), .CLKOUT0_DIVIDE_F(30.0)) u (.CLKIN1(clk), .CLKFBIN(f), .CLKFBOUT(f), .CLKOUT0(o), .RST(1'b0), .PWRDWN(1'b0));
BUFG b (.I(o), .O(c));`, 'f, o, c') },
  { name: 'EHXPLLJ on the MachXO3LF Starter Kit\'s LCMXO3LF-6900C', spec: { family: 'machxo3', device: 'lcmxo3lf-6900c', pkg: 'bg256', speed: '-5' }, ext: 'lpf',
    ucf: 'LOCATE COMP "clk" SITE "C8";\nLOCATE COMP "led" SITE "H11";\nFREQUENCY PORT "clk" 12 MHZ;\n',
    tools: () => ({ nextpnr: { machxo3: nextpnrMachxo2Node(), machxo2: nextpnrMachxo2Node() } }), mhz: 25.2,
    vhdl: VHDL('library machxo3l; use machxo3l.components.all;', `u : EHXPLLJ generic map (CLKI_DIV => 1, CLKFB_DIV => 3, CLKOP_DIV => 14, CLKOS_DIV => 20, CLKOP_CPHASE => 13, CLKOS_CPHASE => 19) port map (CLKI => clk, CLKFB => f, CLKOP => f, CLKOS => c, RST => '0', STDBY => '0');`, 'f, c'),
    verilog: VLOG(`EHXPLLJ #(.CLKI_DIV(1), .CLKFB_DIV(3), .CLKOP_DIV(14), .CLKOS_DIV(20), .CLKOP_CPHASE(13), .CLKOS_CPHASE(19)) u (.CLKI(clk), .CLKFB(f), .CLKOP(f), .CLKOS(c), .RST(1'b0), .STDBY(1'b0));`, 'f, c') },
];

for (const c of CASES) for (const lang of ['vhdl', 'verilog']) {
  test(`#10609 ${c.name}, in ${lang}: built, its clock ${c.mhz} MHz to nextpnr and to the simulation model`, { timeout: 600000 }, async () => {
    const source = { path: `top.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text: c[lang] }, log = [], files = {};
    const r = await runFlow({ top: 'top', steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'], ...c.spec }, { log: (l) => log.push(l), sources: () => [source], ucf: c.ucf, ucfName: `top.${c.ext}`,
      yosys: yosysNode, frontEnd: flowFrontEnd, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: (n) => files[n] ?? null, save: () => {}, ...c.tools() });
    assert.equal(r.ok, true, `${r.error || ''}\n${log.slice(-10).join('\n')}`);
    assert.deepEqual(log.filter((l) => /^WARNING/i.test(l)), []);
    const clock = r.report.par.fmax.find((f) => Math.abs(f.constraint - 12) > 0.01);
    assert.ok(Math.abs(clock.constraint - c.mhz) <= 0.01 && clock.achieved > c.mhz, JSON.stringify(r.report.par.fmax));
    const sim = simulate([...primitiveSources([source]), source, { path: 'tb.v', lang: 'verilog', text: `\`timescale 1ps/1ps\nmodule tb; reg clk = 0; always #${PERIOD / 2} clk = ~clk; wire led; top t (.clk(clk), .led(led)); endmodule` }], 'tb', { until: 100 * PERIOD });
    assert.deepEqual([...sim.lib.errors, ...sim.design.diags, ...sim.sim.log].map((d) => d.message ?? d.text), []);
    const w = sim.design.signals.find((s) => /(^|[./:])c$/.test(s.name)).wave, up = w.t.filter((t, i) => i && w.v[i].v === 1n);
    assert.ok(Math.abs((1e6 * (up.length - 1)) / (up.at(-1) - up[0]) - clock.constraint) <= 0.01, `${(1e6 * (up.length - 1)) / (up.at(-1) - up[0])} MHz`);
  });
}
