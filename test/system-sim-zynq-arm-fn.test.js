// A function of a Zynq's PS program in the PL (#9246) with the program run instruction by instruction (#4690, the device's
// `psEngine: 'arm'`): the driver of core/zynq-partition.js compiled with the program, its hardware the PS node's, clock by
// clock. The same lines as the C interpreter's run and as the program with the function in the PS, the values worked out
// here; a function that never ends said at the run's end; a word of no register once. No warning but those. The notes of
// the engine that runs, before the run and in the device's Part Info.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../server/zynq-ps-spawn.js';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { partFidelity, systemFidelity } from '../core/bench-kinds.js';
import { PS_ARM_FIDELITY } from '../core/bench-sim-zynq-arm.js';
import { PS_FIDELITY } from '../core/bench-sim-zynq.js';
import { partDef } from '../core/circuit-parts.js';
import { compile, elaborate } from '../core/compile.js';
import { netlistOf } from '../core/compiled-sim.js';
import { moveToPl } from '../core/zynq-partition.js';
import { psProgram, psRecord } from '../core/zynq-ps-compile.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { compilePs } from './zynq-ps-arm-lib.mjs';

const made = [];
after(() => { for (const r of made) disposeSystem(r); });

const HEAD = `#include <stdint.h>
#include <stdbool.h>
#define UART(a) (*(volatile uint32_t *)(0xE0001000u + (a)))
static void put(char c) { while (UART(0x2C) & 16u) { } UART(0x30) = (uint32_t)c; }
static void hex(uint32_t v) { for (int i = 28; i >= 0; i -= 4) put("0123456789abcdef"[(v >> i) & 15]); put('\\n'); }
static void start(void) { UART(0) = 0x28; UART(4) = 0x20; UART(0x18) = 124; UART(0x34) = 6; UART(0) = 3; UART(0) = 0x14; }
`;
const PROGRAM = `${HEAD}uint32_t gcd(uint32_t a, uint32_t b) { while (b) { uint32_t t = a % b; a = b; b = t; } return a; }
int64_t mix(int64_t x, int8_t k, bool n) { return n ? -(x + k) : x * k; }
int main(void) {
  start();
  hex(gcd(1071, 462)); hex(gcd(0xfffffffbu, 65536));
  int64_t m = mix(-5000000000LL, -3, false); hex((uint32_t)(m >> 32)); hex((uint32_t)m); hex((uint32_t)mix(7, -9, true));
  return 0;
}
`;
const u32 = (v) => BigInt.asUintN(32, BigInt(v)).toString(16).padStart(8, '0');
const LINES = [21, 1, 15000000000n >> 32n, 15000000000n, 2].map(u32);
const LEDS = 'module leds(input wire clk, input wire [3:0] sw, output reg [3:0] led);\n  always @(posedge clk) led <= sw;\nendmodule\n';

/** The bench's run of `program` for `ms` on the engine `engine`, its function's HLS source `hls` in the PL (null: all in the PS). */
async function run(program, { engine = 'arm', hls = null, fn = 'f', lang = 'vhdl', ms = 6, module = 'leds' } = {}) {
  const node = { id: 'zybo', kind: 'fpga', board: 'zybo-z7', variant: '20', lang, ps: 'zybo/ps/main.c', pins: {}, ...(module ? { module } : { psEmio: { 0: 'M14' } }),
    ...(engine ? { psEngine: engine } : {}), ...(hls != null ? { psFn: `zybo/${fn}.c` } : {}), interfaces: [{ name: 'PS_UART1', kind: 'uart', ps: true, baud: 115200, frame: '8N1' }] };
  const files = { 'zybo/ps/main.c': program, [`zybo/${fn}.c`]: hls }, paths = Object.keys(files), read = async (p) => files[p];
  if (engine) {
    const prog = psProgram(node, paths);
    files[`build/nodes/zybo/ps/${prog.elf}`] = await compilePs(program);
    files['build/nodes/zybo/ps/built-from.json'] = JSON.stringify(await psRecord(prog, read));
  }
  const sys = { name: 'b', nodes: [node, { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 115200, frame: '8N1' }] }],
    links: [{ id: 'serial', kind: 'uart', a: 'zybo.PS_UART1', b: 'term.serial' }] };
  const r = await prepareSystem(sys, { ports: { leds: [['clk', 'in', 1], ['sw', 'in', 4], ['led', 'out', 4]].map(([name, dir, width]) => ({ name, dir, width })) }, yosys: yosysNode,
    firmware: read, projectFiles: async () => paths, netlist: () => netlistOf(elaborate(compile([{ path: 'leds.v', lang: 'verilog', text: LEDS }]), 'leds'), { run: yosysNode }) });
  assert.equal(r.error, undefined);
  made.push(r);
  r.sim.run(ms * 1e9);
  const rep = systemReport(r);
  return { lines: (rep.terminals.term ?? '').split('\n').filter(Boolean), warnings: rep.warnings, errors: rep.errors, waiting: rep.waiting };
}
const CLEAN = { warnings: [], errors: [], waiting: [] };

test('#4690 the compiled program and each function in the PL, in VHDL and in Verilog: the lines of the program all in the PS, the interpreter\'s too', async () => {
  assert.deepEqual(await run(PROGRAM), { lines: LINES, ...CLEAN });
  for (const [fn, lang] of [['gcd', 'vhdl'], ['mix', 'verilog']]) {
    const m = moveToPl(PROGRAM, fn, { lang });
    assert.deepEqual(m.errors, []);
    for (const engine of ['arm', null]) assert.deepEqual(await run(m.program, { engine, hls: m.hls, fn, lang }), { lines: LINES, ...CLEAN }, `${fn} ${engine}`);
  }
});

test('#4690 a device with no module of its own (#9657), its program alone and with a function in the PL: the same lines on both engines', async () => {
  const m = moveToPl(PROGRAM, 'gcd', { lang: 'vhdl' });
  for (const engine of ['arm', null]) {
    assert.deepEqual(await run(PROGRAM, { engine, module: null }), { lines: LINES, ...CLEAN }, `alone ${engine}`);
    assert.deepEqual(await run(m.program, { engine, module: null, hls: m.hls, fn: 'gcd' }), { lines: LINES, ...CLEAN }, `gcd ${engine}`);
  }
});

test('#4690 a function that never ends in the PL said at the run\'s end; a word of its window with no register said once', async () => {
  const src = `${HEAD}uint32_t f(uint32_t a) { while (a) { a = a | 1; } return 7; }\nint main(void) { start(); hex(f(0) + *(volatile uint32_t *)0x43C10800u + *(volatile uint32_t *)0x43C10800u); hex(f(2)); return 0; }\n`;
  const m = moveToPl(src, 'f', { lang: 'verilog' });
  assert.deepEqual(m.errors, []);
  const r = await run(m.program, { hls: m.hls, lang: 'verilog', ms: 2 });
  assert.deepEqual([r.lines, r.errors, r.waiting.length, r.warnings.map((w) => w.replace(/^.*?zybo_ps: /, ''))], [[u32(7)], [], 1, ['its program reads 0x43C10800, where f in the PL has no register: read as 0']]);
  assert.match(r.waiting[0], /^zybo_ps: f, in the PL, had not finished when the run ended: started at \d+(\.\d+)? µs, its ap_done still 0 at \d+(\.\d+)? µs \(a function that never ends, or a run too short\)$/);
});

test('#4690 the notes of the engine that runs the program, before a run; both engines\' in the device\'s Part Info', () => {
  const N = { id: 'zybo', kind: 'fpga', module: 'leds', board: 'zybo-z7', variant: '20', ps: 'zybo/ps/main.c' };
  assert.equal(systemFidelity({ nodes: [{ ...N, psEngine: 'arm' }] }).zybo_ps, PS_ARM_FIDELITY);
  assert.equal(systemFidelity({ nodes: [N] }).zybo_ps, PS_FIDELITY);
  assert.deepEqual(partFidelity(partDef('fpga-zybo-z7')).filter((f) => f.notes === PS_FIDELITY || f.notes === PS_ARM_FIDELITY).map((f) => f.name),
    ['Its processing system (PS)', 'Its processing system (PS), its program compiled']);
});
