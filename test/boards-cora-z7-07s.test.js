// The Cora Z7-07S (#4692, core/boards-vivado.js): the Cora Z7's variant on the XC7Z007S, the XC7Z010's die with one ARM core
// and fewer resources: its device, its pins the Z7-10's, its examples' constraints too; a design past its 50 block RAMs refused with an
// error that says so, and built on the Z7-10; uart-zynq and regs-zynq on it with the MCP server: checked, simulated, their
// PL built, no warning. No bitstream of Vivado's and no board has confirmed it yet (test/vivado/xc7z007s.test.js will).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { rewrite } from './mcp-rewrite-helper.js';
import * as dev from '../server/devices.js';
import { resolveBoard } from '../core/devices.js';
import { PACKAGE_IO_XC7 } from '../core/package-io-xc7.js';
import { loadBitDbXc7 } from '../packages/silinx-fpga/src/node.js';
import { psOfBoard, psStarter } from '../core/zynq-ps.js';
import { EXAMPLES, exampleUcf } from './examples-lib.mjs';
import { run, warnings } from './xc7-examples-lib.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-cora-z7-07s-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const S07 = { family: 'zynq', part: 'xc7z007s', package: 'clg400', speed: '-1' };

test('#4692 the Cora Z7-07S: its device, its counts DS190\'s, its pins the Z7-10\'s, each an IOB of the part', () => {
  const { board, device } = resolveBoard('cora-z7', { variant: '07s' });
  assert.deepEqual(device, S07);
  assert.deepEqual(dev.validateDevice(S07), []);
  const p = dev.findPart('xc7z007s');
  assert.deepEqual([p.slices, p.luts, p.ffs, p.brams, p.dsp], [3600, 14400, 28800, 50, 66]);
  const db = loadBitDbXc7('xc7z007sclg400-1');
  for (const pin of board.resources.flatMap((r) => r.pins)) assert.ok(db.pins[pin], pin);
  assert.ok(PACKAGE_IO_XC7['xc7z007s-clg400']);
  assert.deepEqual(PACKAGE_IO_XC7['xc7z007s-clg400'], PACKAGE_IO_XC7['xc7z010-clg400']);
});

test('#4692 every example\'s constraints on it the Z7-10\'s, but the part they name', () => {
  for (const name of EXAMPLES) {
    const [a, b] = ['10', '07s'].map((variant) => exampleUcf(name, { board: 'cora-z7', variant }));
    assert.deepEqual([b.unmatched, b.text.replaceAll('xc7z007s', 'xc7z010')], [[], a.text], name);
  }
});

// a chain of n block RAMs of 36 Kb (1024 x 36), each one's output the next one's data
const rams = (n) => `module rams (input clk, input btn, output led);
  reg [9:0] a = 0;
  always @(posedge clk) a <= a + 1'b1;
  wire [36*${n + 1}-1:0] d;
  assign d[35:0] = {36{btn}};
  genvar i;
  generate for (i = 0; i < ${n}; i = i + 1) begin : g
    ram u (.clk(clk), .a(a), .d(d[36*i +: 36]), .q(d[36*(i+1) +: 36]));
  end endgenerate
  assign led = ^d[36*${n} +: 36];
endmodule
module ram (input clk, input [9:0] a, input [35:0] d, output reg [35:0] q);
  (* ram_style = "block" *) reg [35:0] m [0:1023];
  always @(posedge clk) begin m[a] <= d; q <= m[a]; end
endmodule
`;
const XDC = `set_property -dict { PACKAGE_PIN H16 IOSTANDARD LVCMOS33 } [get_ports {clk}]
create_clock -name clk -period 20.000 [get_ports {clk}]
set_property -dict { PACKAGE_PIN D20 IOSTANDARD LVCMOS33 } [get_ports {btn}]
set_property -dict { PACKAGE_PIN N15 IOSTANDARD LVCMOS33 } [get_ports {led}]
`;
test('#4692 a design of 51 block RAMs: refused on the XC7Z007S, which has 50, its reason said; built on the XC7Z010', { timeout: 900000 }, async () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'rams-'));
  fs.writeFileSync(path.join(dir, 'rams.v'), rams(51));
  fs.writeFileSync(path.join(dir, 'rams.xdc'), XDC);
  const project = (variant) => ({ name: 'rams', top: 'rams', board: 'cora-z7', boardVariant: variant, device: resolveBoard('cora-z7', { variant }).device, constraints: 'rams.xdc', files: [{ path: 'rams.v', lang: 'verilog', role: 'design' }] });
  const no = await run(dir, project('07s'), ['synth', 'translate', 'par']);
  assert.equal(no.error?.message, "Silinx toolchain failed in step 'par': see the messages above.");
  assert.deepEqual(warnings(no.lines), ['ERROR:Silinx - the design takes more than the xc7z007s has: 51 block RAMs of 50']);
  assert.ok(no.lines.join('\n').includes('Choose a larger device (Design Properties).'), no.lines.slice(-4).join('\n'));
  const yes = await run(dir, project('10'), ['synth', 'translate', 'par']);
  assert.equal(yes.error, undefined, yes.error?.message);
  assert.deepEqual(warnings(yes.lines), []);
  assert.deepEqual([yes.result.reports.map.utilization.find((u) => u.name === 'RAMB36')].map((u) => [u.used, u.total]), [[51, 60]]);
});

const NODE = (module) => `device zybo: FPGA, module ${module} on cora-z7-07s, in VHDL; its PS's program zybo/ps/main.c: the Cortex-A9 at 650 MHz, UART0 on MIO 15 (TX) and 14 (RX), FCLK0 100 MHz`;
const moved = async (project, example) => {
  await ok('new_project_from_example', { name: project, example });
  const r = await ok('change_device', { project, device: 'zybo', board: 'cora-z7', variant: '07s' });
  assert.match(r.text, /^zybo: its Digilent Zybo Z7 the Digilent Cora Z7 \(07s\) now, where it was\n/);
};

test('#4692 uart-zynq on the Cora Z7-07S: checked, simulated (its hello on the terminal), its PL built, no warning', { timeout: 600000 }, async () => {
  await moved('uz', 'uart-zynq');
  await rewrite(ok, { project: 'uz', path: 'zybo/ps/main.c', text: psStarter(psOfBoard('cora-z7'), 'Digilent Cora Z7') });
  const c = (await ok('check_drawing', { project: 'uz', file: 'bench.circ.json' })).text.split('\n');
  assert.equal(c[1], NODE('leds'));
  assert.equal(c.at(-1), 'Process "Check Bench" of bench.circ.json completed successfully.');
  const s = await ok('simulate', { project: 'uz', time_ns: 5e6 });
  assert.deepEqual([s.data.warnings, s.data.errors, s.data.terminals], [[], [], { term: 'Hello from the Cortex-A9 of Digilent Cora Z7\r\n' }]);
  const b = await ok('run_process', { project: 'uz', process: 'bitstream', node: 'zybo' });
  assert.deepEqual([b.data.errors, b.data.warnings], [[], []]);
});

test('#4692 regs-zynq on the Cora Z7-07S: checked, simulated (its program driving the PL\'s counter), its PL built as counter_zynq, no warning', { timeout: 600000 }, async () => {
  await moved('rz', 'regs-zynq');
  // (its constraints the LEDs' alone, as the example's: LD0's three and LD1's red)
  await rewrite(ok, { project: 'rz', path: 'zybo/counter.xdc', text: ['N15', 'G17', 'L15', 'M15'].map((p, i) => `set_property -dict { PACKAGE_PIN ${p} IOSTANDARD LVCMOS33 } [get_ports {led[${i}]}]\n`).join('') });
  const text = fs.readFileSync(new URL('../examples/regs-zynq/zybo/ps/main.c', import.meta.url), 'utf8');
  const c = text.replace(/0xE0001/g, '0xE0000').replaceAll('Zybo Z7', 'Cora Z7').replace('CNT_PERIOD = 12500000u;', 'CNT_PERIOD = 10u;').replace('i < 20000000u', 'i < 200u');
  await rewrite(ok, { project: 'rz', path: 'zybo/ps/main.c', text: c });
  const d = (await ok('check_drawing', { project: 'rz', file: 'bench.circ.json' })).text.split('\n');
  assert.equal(d[1], `${NODE('counter')}; its PL built as counter_zynq: the PS7, its M_AXI_GP0 on the registers of zybo/cnt_regs.regs.json, and counter`);
  const s = await ok('simulate', { project: 'rz', time_ns: 12e6 });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  const lines = s.data.terminals.term.split('\r\n'), counts = lines.filter((l) => /^count: \d+$/.test(l)).map((l) => Number(l.slice(7)));
  assert.equal(lines[0], 'The PL\'s counter, driven by the Cortex-A9 of Digilent Cora Z7');
  assert.ok(counts.length >= 3 && counts.every((n, i) => !i || n > counts[i - 1]), lines.join(' | '));
  const b = await ok('run_process', { project: 'rz', process: 'bitstream', node: 'zybo' });
  assert.deepEqual([b.data.errors, b.data.warnings], [[], []]);
});
