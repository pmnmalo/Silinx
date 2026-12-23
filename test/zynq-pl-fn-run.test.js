// A function of a Zynq's PS program run in the PL on the bench (#9246, step 2: the device's `psFn`; core/zynq-pl-fn.js,
// core/bench-ps-pl.js PlFunction, core/bench-run.js). The reference is the program itself: run whole by the simulated PS,
// then with each of its functions moved into the PL (core/zynq-partition.js), its hardware compiled by Yosys, in VHDL and in
// Verilog, the same lines on the terminal; with the register map beside it and alone. A function that never ends is said at
// the run's end; an interrupt's register and a word of no register once each. No warning but those.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../server/zynq-ps-spawn.js';
import { moveToPl } from '../core/zynq-partition.js';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { plFunction, runHdl } from '../core/zynq-pl-fn.js';
import { PlFunction } from '../core/bench-ps-pl.js';
import { netlistOf } from '../core/compiled-sim.js';
import { compile, elaborate } from '../core/compile.js';
import { writeRegmap } from '../core/regmap.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';

const LANGS = ['vhdl', 'verilog'], made = [];
after(() => { for (const r of made) disposeSystem(r); });

const HEAD = `#include <stdint.h>
#include <stdbool.h>
#define UART(a) (*(volatile uint32_t *)(0xE0001000u + (a)))
static void put(char c) { while (UART(0x2C) & 16u) { } UART(0x30) = (uint32_t)c; }
static void hex(uint32_t v) { for (int i = 28; i >= 0; i -= 4) put("0123456789abcdef"[(v >> i) & 15]); put('\\n'); }
static void start(void) { UART(0) = 0x28; UART(4) = 0x20; UART(0x18) = 124; UART(0x34) = 6; UART(0) = 3; UART(0) = 0x14; }
`;
// a loop of an unknown count, 64 bits signed with a bool, no clock at all (combinational), 8 bits signed, no result
const PROGRAM = `${HEAD}uint32_t gcd(uint32_t a, uint32_t b) { while (b) { uint32_t t = a % b; a = b; b = t; } return a; }
int64_t mix(int64_t x, int8_t k, bool n) { return n ? -(x + k) : x * k; }
uint32_t swap(uint32_t a) { return (a << 16) | (a >> 16); }
int8_t neg(int8_t a) { return -a; }
void nothing(uint16_t a) { }
int main(void) {
  start();
  hex(gcd(1071, 462)); hex(gcd(0xfffffffbu, 65536));
  int64_t m = mix(-5000000000LL, -3, false); hex((uint32_t)(m >> 32)); hex((uint32_t)m); hex((uint32_t)mix(7, -9, true));
  hex(swap(0x12345678u)); hex(swap(swap(0x9u))); hex((uint32_t)(int32_t)neg(5)); nothing(3); hex((uint32_t)neg(-128));
  return 0;
}
`;
// (the reference's own reference: the values worked out in JavaScript)
const u32 = (v) => BigInt.asUintN(32, BigInt(v)).toString(16).padStart(8, '0');
const LINES = [21, 1, 15000000000n >> 32n, 15000000000n, 2, 0x56781234, 9, -5, -128].map(u32);

const MAP = { name: 'led_regs', bus: 'axi', registers: [{ name: 'level', addr: 0, width: 4, access: 'rw', reset: 0 }, { name: 'twice', addr: 4, width: 5, access: 'ro' }] };
const MODULE = {
  map: { ports: [['clk', 'in', 1], ['level', 'in', 4], ['twice', 'out', 5]], text: 'module leds(input wire clk, input wire [3:0] level, output reg [4:0] twice);\n  always @(posedge clk) twice <= {level, 1\'b0};\nendmodule\n' },
  alone: { ports: [['clk', 'in', 1], ['sw', 'in', 4], ['led', 'out', 4]], text: 'module leds(input wire clk, input wire [3:0] sw, output reg [3:0] led);\n  always @(posedge clk) led <= sw;\nendmodule\n' },
};
/** The bench's run of `program` for `ms`, its function's HLS source `hls` in the PL (null: all in the PS). */
async function run(program, { hls = null, fn = 'f', lang = 'vhdl', map = false, ms = 9 } = {}) {
  const mod = MODULE[map ? 'map' : 'alone'], files = { 'zybo/ps/main.c': program, [`zybo/${fn}.c`]: hls, 'zybo/r.regs.json': writeRegmap(MAP) };
  const sys = { name: 'b', nodes: [
    { id: 'zybo', kind: 'fpga', module: 'leds', board: 'zybo-z7', variant: '20', lang, ps: 'zybo/ps/main.c', ...(hls != null ? { psFn: `zybo/${fn}.c` } : {}), ...(map ? { psMap: 'zybo/r.regs.json' } : {}), pins: {}, interfaces: [{ name: 'PS_UART1', kind: 'uart', ps: true, baud: 115200, frame: '8N1' }] },
    { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 115200, frame: '8N1' }] }],
  links: [{ id: 'serial', kind: 'uart', a: 'zybo.PS_UART1', b: 'term.serial' }] };
  const r = await prepareSystem(sys, { ports: { leds: mod.ports.map(([name, dir, width]) => ({ name, dir, width })) }, yosys: yosysNode, firmware: async (p) => files[p],
    netlist: () => netlistOf(elaborate(compile([{ path: 'leds.v', lang: 'verilog', text: mod.text }]), 'leds'), { run: yosysNode }) });
  if (r.error) return { error: r.error };
  made.push(r);
  r.sim.run(ms * 1e9);
  const rep = systemReport(r);
  return { lines: (rep.terminals.term ?? '').split('\n').filter(Boolean), warnings: rep.warnings, errors: rep.errors, waiting: rep.waiting, said: rep.lines.filter((l) => /^WARNING/.test(l)) };
}
const CLEAN = { warnings: [], errors: [], waiting: [], said: [] };

test('#9246 the program all in the PS: the reference, its values those worked out here', async () => {
  assert.deepEqual(await run(PROGRAM), { lines: LINES, ...CLEAN });
});

for (const lang of LANGS) {
  test(`#9246 each function in the PL in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: the same lines as the program all in the PS, no warning`, async () => {
    for (const fn of ['gcd', 'mix', 'swap', 'neg', 'nothing']) {
      const m = moveToPl(PROGRAM, fn, { lang });
      assert.deepEqual(m.errors, []);
      assert.deepEqual(await run(m.program, { hls: m.hls, fn, lang }), { lines: LINES, ...CLEAN }, fn);
    }
  });
}

test('#9246 the function beside the PS–PL register map: each on its own window; the module\'s register read back', async () => {
  const src = PROGRAM.replace('hex(gcd(1071, 462));', '*(volatile uint32_t *)0x43C00000u = 5; hex(gcd(1071, 462));').replace('  return 0;', '  hex(*(volatile uint32_t *)0x43C00004u); return 0;');
  const m = moveToPl(src, 'gcd', { lang: 'vhdl' });
  assert.deepEqual(await run(m.program, { hls: m.hls, fn: 'gcd', map: true, ms: 10 }), { lines: [...LINES, u32(10)], ...CLEAN });
});

test('#9246 a function that never ends in the PL: its lines before it, then said at the run\'s end; one called over and over is not', async () => {
  const src = `${HEAD}uint32_t f(uint32_t a) { while (a) { a = a | 1; } return 7; }\nint main(void) { start(); hex(f(0)); hex(f(2)); return 0; }\n`;
  const m = moveToPl(src, 'f', { lang: 'verilog' });
  assert.deepEqual(m.errors, []);
  const r = await run(m.program, { hls: m.hls, lang: 'verilog', ms: 2 });
  assert.deepEqual([r.lines, r.warnings, r.errors, r.waiting.length, r.said], [[u32(7)], [], [], 1, [`WARNING: ${r.waiting[0]}`]]);
  assert.match(r.waiting[0], /^zybo_ps: f, in the PL, had not finished when the run ended: started at \d+(\.\d+)? µs, its ap_done still 0 at \d+(\.\d+)? µs \(a function that never ends, or a run too short\)$/);
  const loop = `${HEAD}uint32_t gcd(uint32_t a, uint32_t b) { while (b) { uint32_t t = a % b; a = b; b = t; } return a; }\nint main(void) { start(); hex(gcd(1071, 462)); for (;;) gcd(1071, 462); }\n`;
  const l = moveToPl(loop, 'gcd', { lang: 'vhdl' });
  // (ended at several instants, some of them inside a call)
  for (const ms of [2, 2.0003, 2.0007, 2.0011]) assert.deepEqual(await run(l.program, { hls: l.hls, fn: 'gcd', ms }), { lines: [u32(21)], ...CLEAN });
});

test('#9246 the function\'s window: an interrupt\'s register and a word with no register said once each, read as 0', async () => {
  const src = PROGRAM.replace('hex(gcd(1071, 462));', '#define F(o) (*(volatile uint32_t *)(0x43C10000u + (o)))\n  F(4) = 1; F(4) = 1; hex(F(4) + F(8) + F(0x800) + F(0x800)); *(volatile uint32_t *)0x43C20000u = 1; hex(gcd(1071, 462)); hex(F(0x18) * 65536u + F(0x20));');
  const m = moveToPl(src, 'gcd', { lang: 'vhdl' });
  assert.deepEqual(m.errors, []);
  assert.deepEqual(m.gen.axi.lite[0].regs.map((r) => r.off), [0x10, 0x18, 0x20]);
  const r = await run(m.program, { hls: m.hls, fn: 'gcd', ms: 11 });
  // (the arguments read back as written)
  assert.deepEqual(r.lines, [u32(0), u32(21), u32(1071 * 65536 + 462), ...LINES.slice(1)]);
  assert.deepEqual([r.errors, r.waiting, r.warnings.map((w) => w.replace(/^.*?zybo_ps: /, ''))], [[], [], [
    'its program writes 0x43C10004, an interrupt register of gcd in the PL, not simulated: written to nothing',
    'its program reads 0x43C10008, an interrupt register of gcd in the PL, not simulated: read as 0',
    'its program reads 0x43C10800, where gcd in the PL has no register: read as 0',
    'its program writes 0x43C20000, where the PL has no register: written to nothing']]);
});

const NODE = { id: 'zybo', kind: 'fpga', module: 'leds', board: 'zybo-z7', variant: '20', lang: 'vhdl', ps: 'zybo/ps/main.c', psFn: 'zybo/gcd.c' };
test('#9246 the function takes in the run the clocks its HDL takes: ap_start to ap_done of its core alone', async () => {
  const { simulate } = await import('../core/compile.js');
  const { runNetlist } = await import('../core/zynq-pl-fn.js');
  const { compiledNodeModel, CompiledNode } = await import('../core/bench-sim-compiled.js');
  const f = plFunction({ ...NODE, lang: 'verilog' }, moveToPl(PROGRAM, 'gcd', { lang: 'verilog' }).hls);
  assert.deepEqual([f.name, f.base, f.fclkHz, f.sequential], ['gcd', 0x43C10000, 50e6, true]);
  const tb = `\`timescale 1ns/1ps
module tb; reg clk = 0, rst = 1, start = 0; wire done, idle, ready; wire [31:0] r; integer n = 0;
  gcd_core dut (.ap_clk(clk), .ap_rst(rst), .ap_start(start), .ap_done(done), .ap_idle(idle), .ap_ready(ready), .${f.regs[1].port}(32'd1071), .${f.regs[2].port}(32'd462), .ap_return(r));
  always #10 clk = ~clk;
  initial begin repeat (3) @(negedge clk); rst = 0; start = 1; #1; while (!done) begin @(negedge clk); n = n + 1; #1; end $display("clocks %0d %0d", n, r); $finish; end
endmodule\n`;
  const s = simulate([{ path: 'gcd.v', lang: 'verilog', text: f.hdl }, { path: 'tb.v', lang: 'verilog', text: tb }], 'tb', { until: 1e8 });
  const said = s.sim.log.map((l) => l.text).find((l) => /clocks/.test(l));
  assert.match(said, /clocks \d+ 21$/);
  const clocks = Number(/clocks (\d+)/.exec(said)[1]);
  const net = await runNetlist(f, yosysNode), T = 20000;
  const pl = new PlFunction(f, new CompiledNode({ ...compiledNodeModel(net.json, { top: net.top, clock: 'clk' }), period: T }));
  pl.write(0x18, 1071, 10 * T); pl.write(0x20, 462, 10 * T); pl.write(0, 1, 10 * T);
  // (ap_start set at the edge after the write; ap_done latched, as the slave latches it, at the edge that ends its clock)
  let k = 0;
  while (!(pl.read(0, (11 + k) * T) & 2)) assert.ok(++k < 1000);
  assert.equal(k, clocks + 1);
  assert.deepEqual([pl.read(0x10, (11 + k) * T), pl.read(0, (11 + k) * T) & 2], [21, 0], 'its result; ap_done cleared by the read');
});

test('#9246 a source that cannot be the device\'s function: said', async () => {
  const why = (text, o = {}) => plFunction({ ...NODE, ...o }, text).error;
  assert.equal(why('int f(int a) { return a; }\n'), 'zybo: its PL function\'s source zybo/gcd.c: it defines no function gcd');
  assert.equal(why('int gcd(int a) { return a; }\n'), 'zybo: its PL function\'s source zybo/gcd.c: gcd\'s arguments and its return are all on s_axilite, with no other port (#pragma HLS INTERFACE s_axilite port=…): ap_rst, ap_start, ap_done, ap_idle, ap_ready, a, ap_return');
  assert.match(why('int gcd(int a) { return a +; }\n'), /^zybo: its PL function's source zybo\/gcd\.c: line 1: /);
  const m = moveToPl(PROGRAM, 'gcd', { lang: 'vhdl' });
  assert.deepEqual(await run(m.program, { hls: 'int f(int a) { return a; }\n', fn: 'gcd' }), { error: why('int f(int a) { return a; }\n') });
});

test('#9246 the run\'s wrapper of a function with no clock: its core\'s ports only', () => {
  const f = plFunction({ ...NODE, psFn: 'zybo/swap.c' }, moveToPl(PROGRAM, 'swap', { lang: 'vhdl' }).hls);
  assert.equal(f.sequential, false);
  assert.doesNotMatch(runHdl(f), /ap_clk/);
});
