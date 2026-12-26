// The System example irq-zynq (#4692): a Zybo Z7 whose PL's counter interrupts its PS's program at each step (IRQ_F2P[0], its
// register map's `irq`), the program asleep until then. Its header is the map's; its counter, in VHDL and in Verilog (a twin of
// it), with Silinx's top: no error, no warning, its request high until it is acknowledged. Made with the MCP server: checked,
// its PL built by the Silinx toolchain, its program compiled (a stand-in arm-none-eabi-gcc; its ELF the browser edition's
// clang's) and simulated on the instruction engine: each step's count printed once, in order; its function called once a request, over and
// over when it does not acknowledge; its C interpreted refused, said. Not tried on a board.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { readRegmap } from '../core/regmap.js';
import { regmapHeader } from '../core/regmap-c.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { nodeConstraints } from '../core/bench-fpga-project.js';
import { withNodePins } from '../core/bench-constraints.js';
import { zynqPlTop } from '../core/zynq-pl-top.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { exampleFiles, exampleSystem } from './example-system.mjs';
import { rewrite } from './mcp-rewrite-helper.js';
import { benchLines } from './mcp-fidelity.js';
import { compilePs } from './zynq-ps-arm-lib.mjs';

const EX = path.join(ROOT, 'examples/irq-zynq'), GCC = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
const WIN = process.platform === 'win32' ? 'the stand-in for arm-none-eabi-gcc is a script run by its #! line, not on Windows' : false;
let tmp;
before(async () => { tmp = await scratchEnv('silinx-irq-zynq-'); await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': GCC } }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const file = (f) => fs.readFileSync(path.join(EX, f), 'utf8');
const MAP = readRegmap(file('zybo/cnt_regs.regs.json')).regmap;
const ZYBO = withNodePins(exampleSystem('irq-zynq').system, exampleFiles('irq-zynq').texts).system.nodes[0];
const PORTS = [['clk', 'in', 1], ['enable', 'in', 1], ['period', 'in', 32], ['ack', 'in', 1], ['ack_wr', 'in', 1], ['count', 'out', 16], ['tick', 'out', 1], ['led', 'out', 4]]
  .map(([name, dir, width]) => ({ name, dir, width }));
const COUNTER = { vhdl: file('zybo/counter.vhd'), verilog: `module counter (
  input  wire        clk,
  input  wire        enable,
  input  wire [31:0] period,
  input  wire        ack,
  input  wire        ack_wr,
  output wire [15:0] count,
  output wire        tick,
  output wire [3:0]  led
);
  reg [31:0] ticks = 32'd0;
  reg [15:0] c = 16'd0;
  reg        t = 1'b0;
  always @(posedge clk) begin
    if (ack_wr && ack) t <= 1'b0;
    if (enable) begin
      if (ticks + 32'd1 >= period) begin ticks <= 32'd0; c <= c + 16'd1; t <= 1'b1; end
      else ticks <= ticks + 32'd1;
    end
  end
  assign count = c;
  assign tick = t;
  assign led = c[3:0];
endmodule
` };

test('#4692 irq-zynq: its header is its map\'s, its XDC as Silinx makes it, its LEDs\' pins only', () => {
  assert.equal(file('zybo/ps/cnt_regs.h'), regmapHeader(MAP).code);
  assert.equal(file('zybo/counter.xdc'), nodeConstraints(ZYBO, PORTS.map((p) => ({ ...p, msb: p.width > 1 ? p.width - 1 : null, lsb: p.width > 1 ? 0 : null }))).text);
});

test('#4692 irq-zynq\'s counter in VHDL and in Verilog, with Silinx\'s top: no error nor warning; tick up at a step, down at its ack, up again when both come at one clock', () => {
  const vcomp = { path: 'vcomponents.vhd', text: 'package VCOMPONENTS is\nend VCOMPONENTS;\n' };
  const tb = `\`timescale 1ns/1ps
module tb;
  reg clk = 0, enable = 0, ack = 0, ack_wr = 0; wire tick; wire [15:0] count; wire [3:0] led;
  counter dut (.clk(clk), .enable(enable), .period(32'd4), .ack(ack), .ack_wr(ack_wr), .count(count), .tick(tick), .led(led));
  always #5 clk = ~clk;
  task go(input integer n); begin repeat (n) @(negedge clk); end endtask
  task say; $display("%0d %b", count, tick); endtask
  initial begin
    go(1); enable = 1; go(3); say; go(1); say; go(1); say;
    ack = 1; ack_wr = 1; go(1); ack_wr = 0; say; go(1); ack_wr = 1; go(1); ack_wr = 0; say;
    ack = 0; ack_wr = 1; go(1); ack_wr = 0; say;
    $finish;
  end
endmodule
`;
  for (const lang of ['vhdl', 'verilog']) {
    const t = zynqPlTop({ module: { name: 'counter', ports: PORTS }, map: MAP, pins: ZYBO.pins, lang, fixedIo: false }), slave = generateRegmap(MAP, { lang });
    assert.deepEqual(t.errors, [], lang);
    const counter = { path: `counter.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: COUNTER[lang] };
    const lib = compile([vcomp, { path: slave.file, text: slave.code }, counter, { path: t.file, text: t.code }]);
    assert.deepEqual(lib.errors.map((e) => `${e.severity}: ${e.message}`), [], lang);
    const alone = compile([counter]), d = elaborate(alone, 'counter');
    assert.deepEqual([...alone.errors, ...d.diags].map((e) => `${e.severity}: ${e.message}`), [], lang);
    const r = simulate([counter, { path: 'tb.v', text: tb }], 'tb', { until: 1e6 });
    assert.deepEqual(r.errors, [], lang);
    assert.deepEqual(r.sim.log.map((l) => l.text).filter((l) => /^\d+ [01]$/.test(l)), ['0 0', '1 1', '1 1', '1 0', '2 1', '2 1'], lang);
  }
});

// its program with a step every `clocks` of FCLK0 (12 500 000: a quarter of a second), each count then the number of calls, both taken before they are printed
const program = (clocks, change = (s) => s) => {
  const src = change(file('zybo/ps/main.c').replace('write_period(12500000u)', `write_period(${clocks}u)`).replace('seen = steps;', 'seen = steps; uint32_t n = count;').replace('uart_putu(count);', 'uart_putu(n); uart_put(\' \'); uart_putu(seen);'));
  assert.ok(src.includes(`write_period(${clocks}u)`) && src.includes('uint32_t n = count;') && src.includes('uart_putu(seen)'));
  return src;
};
// the project `name` with the program `src`, compiled; its terminal's lines after `ms`
// (its bitstream not built here: the compile's one warning, the boot image's)
const NO_BIT = 'WARNING: zybo: its boot image does not configure the PL, which this program uses: it has no bitstream yet: run Generate Programming File, then Compile PS Program.';
async function runs(name, src, ms) {
  await rewrite(ok, { project: name, path: 'zybo/ps/main.c', text: src });
  const c = await ok('run_process', { project: name, process: 'ps', node: 'zybo' });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], [NO_BIT]]);
  fs.writeFileSync(path.join(P.projectDir(name), 'build/nodes/zybo/ps/out/zybo.elf'), await compilePs(src, { texts: { 'ps/cnt_regs.h': file('zybo/ps/cnt_regs.h') }, sources: ['ps/cnt_regs.h', 'ps/main.c'], irq: 'cnt_regs_irq' }));
  const s = await ok('simulate', { project: name, time_ns: ms * 1e6 });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  const lines = s.data.terminals.term.split('\r\n').slice(0, -1);
  assert.equal(lines.shift(), 'The PL\'s counter, interrupting the Cortex-A9 of Digilent Zybo Z7');
  return lines.map((l) => /^count: (\d+) (\d+)$/.exec(l).slice(1).map(Number));
}

test('#4692 irq-zynq made with the MCP server: checked and simulated with no warning, a call and a count for each step; over and over with no ack; its C interpreted refused', { timeout: 600000, skip: WIN }, async () => {
  await ok('new_project_from_example', { name: 'iz', example: 'irq-zynq' });
  const c = await ok('check_drawing', { project: 'iz', file: 'bench.circ.json' });
  assert.match(benchLines(c.text)[1], /^device zybo: FPGA, module counter on zybo-z7-20, in VHDL; its PS's program zybo\/ps\/main\.c: .+, simulated as compiled ARM code; its PL built as counter_zynq/);
  assert.equal(benchLines(c.text).at(-1), 'Process "Check Bench" of bench.circ.json completed successfully.');
  const early = await call('simulate', { project: 'iz', time_ns: 1e6 });
  assert.match(early.text, /zybo: its PS's compiled program is not there yet: Compile PS Program, then run it again/);
  await P.updateProject('iz', (p) => ({ ...p, trusted: true }));
  // (a step every 2 ms, a line's 15 characters in 1.3 ms: none missed)
  const each = await runs('iz', program(100000), 21);
  assert.ok(each.length >= 6, `${each.length} lines`);
  assert.deepEqual(each, each.map((_, i) => [each[0][0] + i, each[0][1] + i]));
  assert.equal(each[0][0], each[0][1], 'a call a step from the first');
  // (a step every 10 µs, many a line: still a call a step)
  const fast = await runs('iz', program(500), 14);
  assert.ok(fast.length >= 4 && fast.at(-1)[0] > 300, JSON.stringify(fast));
  // (an interrupt between the two reads: one apart at most)
  for (const [n, calls] of fast) assert.ok(Math.abs(calls - n) <= 1, `${n} counted, ${calls} calls`);
  // (never acknowledged: called again at once, the program itself never on)
  const src = program(100000, (s) => s.replace(/ {2}cnt_regs_write_ack\(1\);.*\n/, '').replace('steps = steps + 1;', 'steps = steps + 1; if (steps == 100000u) { cnt_regs_irq_disable(); }'));
  const [[count, calls]] = await runs('iz', src, 40);
  assert.ok(calls === 100000 && count < 20, `${count} counted, ${calls} calls`);
  const set = await call('edit_circuit', { project: 'iz', path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', psEngine: '' }] });
  assert.equal(set.isError, false, set.text);
  const no = await call('simulate', { project: 'iz', time_ns: 1e6 });
  assert.equal(no.isError, true);
  assert.ok(no.text.includes('zybo: its register map zybo/cnt_regs.regs.json has an interrupt (tick), which its C interpreted cannot take: set PS program simulated as to Compiled ARM code in its Properties'), no.text);
});

test('#4692 irq-zynq\'s PL built by the Silinx toolchain as counter_zynq: no error, no warning', { timeout: 600000 }, async () => {
  await ok('new_project_from_example', { name: 'ib', example: 'irq-zynq' });
  const b = await ok('run_process', { project: 'ib', process: 'bitstream', node: 'zybo' });
  assert.deepEqual([b.data.errors, b.data.warnings], [[], []]);
  assert.match(fs.readFileSync(path.join(P.projectDir('ib'), 'build/nodes/zybo/zybo/counter_zynq.vhd'), 'utf8'), /its interrupt tick on IRQ_F2P\[0\]/);
});
