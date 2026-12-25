// The System example gpio-zynq (#9245): a Zybo Z7 whose PS's program reads SW0 and drives LD0 over its EMIO lines 1 and
// 0, its PL's module blinking LD3. Its XDC as Silinx makes it; its program's registers UG585's; made with the MCP server:
// checked, its two sides run by Try it, LD0 following SW0 up and down, no warning; its PL built by the Silinx toolchain
// as blink_zynq in VHDL and in Verilog with no error and no warning, its lines on M14 and G15; its PS program
// compiled (a stand-in arm-none-eabi-gcc).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { withNodePins } from '../core/bench-constraints.js';
import { nodeConstraints } from '../core/bench-fpga-project.js';
import { exampleFiles, exampleSystem } from './example-system.mjs';

const EX = path.join(ROOT, 'examples/gpio-zynq'), BENCH = 'bench.circ.json';
const GCC = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-gpio-zynq-'); await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': GCC } }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const VERILOG = `module blink (input wire clk, output wire led);
  reg [26:0] count = 27'd0;
  always @(posedge clk) count <= count + 27'd1;
  assign led = count[26];
endmodule
`;

test('#9245 gpio-zynq\'s XDC as Silinx makes it; its EMIO lines; its program\'s registers', () => {
  const n = withNodePins(exampleSystem('gpio-zynq').system, exampleFiles('gpio-zynq').texts).system.nodes[0];
  const ports = [{ name: 'clk', dir: 'in', width: 1, msb: null, lsb: null }, { name: 'led', dir: 'out', width: 1, msb: null, lsb: null }];
  assert.equal(fs.readFileSync(path.join(EX, 'zybo/blink.xdc'), 'utf8'), nodeConstraints(n, ports).text);
  assert.deepEqual(n.psEmio, { 0: 'led[0]', 1: 'sw[0]' });
  const regs = Object.fromEntries([...fs.readFileSync(path.join(EX, 'zybo/ps/main.c'), 'utf8').matchAll(/#define (GPIO_\w+)\s+REG\((0x\w+)\)/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(regs, { GPIO_DATA_2: '0xE000A048', GPIO_DATA_2_RO: '0xE000A068', GPIO_DIRM_2: '0xE000A284', GPIO_OEN_2: '0xE000A288' });
});

test('#9245 gpio-zynq made with the MCP server: listed, checked with no warning, LD0 following SW0 in Try it, its PS program compiled', async () => {
  await ok('new_project_from_example', { name: 'gz', example: 'gpio-zynq' });
  const c = await ok('check_drawing', { project: 'gz', file: BENCH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  const leds = async (controls, time_ns = 200000) => { const r = await ok('try_it', { project: 'gz', bench: true, time_ns, controls }); assert.deepEqual(r.data.warnings ?? [], [], r.text); const l = r.data.boards.zybo.leds; return [0, 1, 2, 3].map((i) => (l[i] > 0.5 ? 1 : 0)); };
  const sw0 = (on, at_ns) => ({ node: 'zybo', control: 'sw0', on, at_ns });
  assert.deepEqual(await leds([]), [0, 0, 0, 0]);
  assert.deepEqual(await leds([sw0(true, 1000)]), [1, 0, 0, 0]);
  assert.deepEqual(await leds([sw0(true, 1000), sw0(false, 2e6)], 4e6), [0, 0, 0, 0]);
  // (the stand-in compiler is a script run by its #! line: not on Windows)
  if (process.platform === 'win32') return;
  await P.updateProject('gz', (x) => ({ ...x, trusted: true }));
  const p = await ok('run_process', { project: 'gz', process: 'ps' });
  // (its PL not built yet: its boot image without it, said, #4692)
  assert.deepEqual([p.data.errors ?? [], p.data.warnings ?? []], [[], ['WARNING: zybo: its boot image does not configure the PL, which this program uses: it has no bitstream yet: run Generate Programming File, then Compile PS Program.']], p.text);
});

for (const lang of ['vhdl', 'verilog']) {
  test(`#9245 gpio-zynq's PL built in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'} by the Silinx toolchain as blink_zynq: no error, no warning`, { timeout: 600000 }, async () => {
    const name = `g_${lang}`;
    await ok('new_project_from_example', { name, example: 'gpio-zynq' });
    if (lang === 'verilog') {
      await ok('delete_file', { project: name, path: 'zybo/blink.vhd' });
      await P.writeFile(name, 'zybo/blink.v', VERILOG);
      const bench = JSON.parse(await P.readFile(name, BENCH)), p = bench.parts.find((x) => x.id === 'F1');
      p.lang = 'verilog';
      delete p.vhdlStandard;
      await P.writeFile(name, BENCH, JSON.stringify(bench, null, 1));
      await ok('set_top', { project: name, top: 'blink' });   // (no module left the device without a top)
    }
    const r = await call('run_process', { project: name, process: 'bitstream' });
    assert.equal(r.isError, false, r.text);
    assert.deepEqual([r.data.errors, r.data.warnings], [[], []]);
    const at = (f) => path.join(P.projectDir(name), 'build', f);
    assert.ok(fs.existsSync(at('blink_zynq.bit')));
    assert.match(fs.readFileSync(at('zynq/zybo/blink.xdc'), 'utf8'), /PACKAGE_PIN M14 [^\n]*\{emio_0\}[\s\S]*PACKAGE_PIN G15 [^\n]*\{emio_1\}/);
  });
}
