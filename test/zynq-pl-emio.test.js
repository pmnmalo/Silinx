// The PS's GPIO over EMIO in the Zynq PL's top (#9245; core/zynq-pl-top.js `emio`): an output, an input and a pin both
// ways, with no register map and with one, in VHDL and in Verilog: compiled, elaborated (no error, no warning) and
// simulated against a stand-in of the PS7 that drives EMIOGPIOO and EMIOGPIOTN and prints EMIOGPIOI; what cannot be a line,
// said; then built by the Silinx toolchain on the Zybo Z7's pins, with no warning (Vivado's build and the board: #5985).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { zynqPlTop } from '../core/zynq-pl-top.js';
import { normalizeRegmap } from '../core/regmap.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { otherPs7Ports } from './ps7-standin.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-zynq-pl-emio-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;

const EMIO = [{ line: 33, dir: 'inout' }, { line: 0, dir: 'out' }, { line: 1, dir: 'in' }];
const MODULE = { name: 'blink', ports: [{ name: 'clk', dir: 'in', width: 1 }, { name: 'led', dir: 'out', width: 1 }] };
const PINS = { clk: 'K17', led: 'M15' };
const SRC = { vhdl: `library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity blink is
    Port ( clk : in  STD_LOGIC;
           led : out STD_LOGIC);
end blink;

architecture rtl of blink is
    signal c : unsigned (25 downto 0) := (others => '0');
begin
    process (clk)
    begin
        if rising_edge(clk) then
            c <= c + 1;
        end if;
    end process;
    led <= c(25);
end rtl;
`, verilog: `module blink (
    input  wire clk,
    output wire led
);
    reg [25:0] c = 26'd0;
    always @(posedge clk) c <= c + 26'd1;
    assign led = c[25];
endmodule
` };
const ext = (lang) => (lang === 'vhdl' ? 'vhd' : 'v');
const MAP = normalizeRegmap({ name: 'led_regs', bus: 'axi', registers: [{ name: 'run', addr: 0, width: 1, access: 'rw', reset: 0 }] });

test('#9245 what cannot be an EMIO line of the top, said: out of 0 to 63, given twice, no direction, a port of the module with its name; neither a map nor a line', () => {
  const errors = (emio, module = MODULE) => zynqPlTop({ module, emio, pins: PINS }).errors;
  assert.deepEqual(errors([{ line: 0, dir: 'out' }, { line: 63, dir: 'in' }]), []);
  assert.deepEqual(errors([{ line: 64, dir: 'out' }, { line: -1, dir: 'in' }, { line: 1.5, dir: 'in' }]), [64, -1, 1.5].map((n) => `the PS's EMIO line ${n} is not one of its GPIO's 0 to 63`));
  assert.deepEqual(errors([{ line: 2, dir: 'out' }, { line: 2, dir: 'in' }]), ['the PS\'s EMIO line 2 is given twice']);
  assert.deepEqual(errors([{ line: 2 }]), ['the PS\'s EMIO line 2 has no direction (in, out or inout): undefined']);
  assert.deepEqual(errors([{ line: 2, dir: 'out' }], { name: 'blink', ports: [...MODULE.ports, { name: 'EMIO_2', dir: 'in', width: 1 }] }), ['blink\'s port EMIO_2 has the name of the PS\'s EMIO line 2 in the PL\'s top']);
  assert.deepEqual(errors([]), ['blink has no PS–PL register map and no EMIO line: its PL needs no top of Silinx\'s']);
});

// the PS7's stand-in: its GPIO's lines driven one step after another, the inputs printed; its other ports the Verilog top's
const OWN = new Set(['EMIOGPIOI', 'EMIOGPIOO', 'EMIOGPIOTN']);
const standin = (lang) => ['`timescale 1ns/1ps',
  `module PS7 (${['input [63:0] EMIOGPIOI', 'output reg [63:0] EMIOGPIOO = 0', 'output reg [63:0] EMIOGPIOTN = 0', ...otherPs7Ports(OWN, lang)].join(', ')});`,
  '  initial begin',
  '    #10 $display("in %h", EMIOGPIOI);',
  '    EMIOGPIOO[0] = 1; EMIOGPIOO[33] = 1; #10 $display("in %h", EMIOGPIOI);',   // (33's enable low: its pin the bench's)
  '    EMIOGPIOTN[33] = 1; #10 $display("in %h", EMIOGPIOI);',
  '    EMIOGPIOO = 0; #10 $display("in %h", EMIOGPIOI); $finish;', '  end', 'endmodule', ''].join('\n');
const VCOMP = { path: 'vcomponents.vhd', text: 'package VCOMPONENTS is\nend VCOMPONENTS;\n' };
const TB = `\`timescale 1ns/1ps
module tb;
  wire led, e0, e33; reg clk = 0, e1 = 1, hold = 1;
  assign e33 = hold ? 1'b0 : 1'bz;   // (the board's pin low until 21 ns, then let go)
  initial #21 hold = 0;
  blink_zynq dut (.clk(clk), .led(led), .emio_0(e0), .emio_1(e1), .emio_33(e33));
  initial begin #15 $display("pins %b %b", e0, e33); e1 = 0; #10 $display("pins %b %b", e0, e33); #10 $display("pins %b %b", e0, e33); end
endmodule
`;

for (const lang of ['vhdl', 'verilog']) {
  test(`#9245 the top with EMIO lines alone in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: no error, no warning; an output its data, an input read, a pin both ways driven only while its enable is high, the other lines low`, () => {
    const t = zynqPlTop({ module: MODULE, emio: EMIO, pins: PINS, lang, fixedIo: false });
    assert.deepEqual([t.top, t.file, t.errors, t.emio], ['blink_zynq', `blink_zynq.${ext(lang)}`, [], [{ line: 0, dir: 'out', port: 'emio_0' }, { line: 1, dir: 'in', port: 'emio_1' }, { line: 33, dir: 'inout', port: 'emio_33' }]]);
    // (no map: no bridge, no clock of the PS's)
    assert.doesNotMatch(t.code, /gp0_|\bfclk|BUFG/);
    const files = [VCOMP, { path: `blink.${ext(lang)}`, text: SRC[lang] }, { path: t.file, text: t.code }, { path: 'standin.v', text: standin(lang) }];
    const lib = compile(files), d = elaborate(lib, 'blink_zynq');
    assert.deepEqual([...lib.errors, ...d.diags].map((e) => `${e.severity}: ${e.message}`), []);
    const r = simulate([...files, { path: 'tb.v', text: TB }], 'tb', { until: 1e6 });
    assert.deepEqual(r.errors, []);
    const log = r.sim.log.map((l) => l.text);
    assert.deepEqual(log.filter((l) => l.startsWith('in ')), ['in 0000000000000002', 'in 0000000000000000', 'in 0000000200000000', 'in 0000000000000000']);
    assert.deepEqual(log.filter((l) => l.startsWith('pins ')), ['pins 1 0', 'pins 1 1', 'pins 0 0']);
  });

  test(`#9245 the top with a register map and EMIO lines in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: both in it, Silinx's own PS7 model, no error and no warning`, () => {
    const module = { name: 'blink', ports: [...MODULE.ports, { name: 'run', dir: 'in', width: 1 }] };
    const text = lang === 'vhdl' ? SRC.vhdl.replace('Port ( clk : in  STD_LOGIC;', 'Port ( clk : in  STD_LOGIC;\n           run : in  STD_LOGIC;').replace('if rising_edge(clk) then', 'if rising_edge(clk) and run = \'1\' then')
      : SRC.verilog.replace('input  wire clk,', 'input  wire clk,\n    input  wire run,').replace('c <= c + 26\'d1', 'if (run) c <= c + 26\'d1');
    const t = zynqPlTop({ module, map: MAP, emio: EMIO, lang, fixedIo: false }), s = generateRegmap(MAP, { lang });
    assert.deepEqual(t.errors, []);
    assert.match(t.code, /M_AXI_GP0 bridged to the register\n(--|\/\/) map led_regs's AXI4-Lite slave, its GPIO's EMIO lines 0, 1, 33, and the module/);
    const files = [{ path: s.file, text: s.code }, { path: `blink.${ext(lang)}`, text }, { path: t.file, text: t.code }];
    const lib = compile([...primitiveSources(files), ...files]), d = elaborate(lib, 'blink_zynq');
    assert.deepEqual([...lib.errors, ...d.diags].map((e) => `${e.severity}: ${e.message}`), []);
  });

  test(`#9245 the top with EMIO lines built by the Silinx toolchain in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: an LED, a switch and a Pmod pin of the Zybo Z7; no error, no warning; their lines routed to the PS7`, { timeout: 600000 }, async () => {
    const name = `emio_${lang}`;
    await call('new_project', { name, board: 'zybo-z7' });
    const t = zynqPlTop({ module: MODULE, emio: EMIO, pins: PINS, lang, fixedIo: false });
    for (const [p, x] of [[`zybo-z7/src/blink.${ext(lang)}`, SRC[lang]], [`zybo-z7/src/${t.file}`, t.code]]) assert.equal((await call('write_file', { project: name, path: p, text: x })).isError, false);
    assert.equal((await call('set_top', { project: name, top: 'blink_zynq', update_constraints: true })).isError, false);
    const xdc = Object.entries({ clk: 'K17', led: 'M15', emio_0: 'M14', emio_1: 'G15', emio_33: 'V12' }).map(([port, pin]) => `set_property -dict { PACKAGE_PIN ${pin} IOSTANDARD LVCMOS33 } [get_ports ${port}]`).join('\n');
    const files = (await P.fileTree(name)).filter((f) => f.endsWith('.xdc'));
    assert.equal(files.length, 1);
    assert.equal((await call('write_file', { project: name, path: files[0], text: `${xdc}\n` })).isError, false);
    const r = await call('run_process', { project: name, process: 'bitstream', toolchain: 'silinx' });
    assert.equal(r.isError, false, r.content[0].text);
    assert.deepEqual([r.structuredContent.errors, r.structuredContent.warnings], [[], []]);
    const fasm = fs.readFileSync(path.join(P.projectDir(name), 'build/open/routed.fasm'), 'utf8');
    for (const pin of ['EMIOGPIOI1', 'EMIOGPIOI33']) assert.match(fasm, new RegExp(`^PSS\\d_X\\d+Y\\d+\\.PS7_${pin}\\.`, 'm'), pin);
    for (const pin of ['EMIOGPIOO0', 'EMIOGPIOO33', 'EMIOGPIOTN33']) assert.match(fasm, new RegExp(`PS7_${pin}\\b`), pin);
    assert.ok(fs.existsSync(path.join(P.projectDir(name), 'build/blink_zynq.bit')), 'its bitstream');
  });
}
