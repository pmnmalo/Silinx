// The driver of a function moved into the PL (#9246, core/zynq-partition.js), compiled (@silinx/clang-arm, the options of a PS
// program, -O2) as it runs on the board: its accesses to the function's registers in the machine code, in the C's order, none
// left out, joined or moved across a call, also where the function is inlined twice; and the compiled program run on the
// Cortex-A9 emulator (core/zynq-ps-arm.js) with the function's hardware, clock by clock (core/bench-ps-pl.js PlFunction):
// the same exit code as the program compiled with the function in the PS. Clang's enum: 4 bytes and unsigned, not C's int,
// why an enum type is refused (arm-none-eabi-gcc's is of 1 byte).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlFunction } from '../core/bench-ps-pl.js';
import { compiledNodeModel, CompiledNode } from '../core/bench-sim-compiled.js';
import { moveToPl } from '../core/zynq-partition.js';
import { plFunction, runNetlist } from '../core/zynq-pl-fn.js';
import { PsArm } from '../core/zynq-ps-arm.js';
import { CLANG_TARGET, psClangMessages, psClangSteps, psClangTree } from '../core/zynq-ps-clang.js';
import { PS_CFLAGS } from '../core/zynq-ps-compile.js';
import { GP0_BASE } from '../core/zynq-ps-sim.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { clangRun } from './stm32-lib.mjs';

const PS = psOfBoard('zybo-z7', '20'), FCLK = 20000;
const NODE = { id: 'zybo', kind: 'fpga', module: 'leds', board: 'zybo-z7', variant: '20', lang: 'verilog', ps: 'zybo/ps/main.c' };
const SOURCE = `#include <stdint.h>
#include <stdbool.h>
uint64_t mac(uint64_t a, int16_t b, bool c) { return c ? a * (uint64_t)b : a; }
uint32_t gcd(uint32_t a, uint32_t b) { while (b) { uint32_t t = a % b; a = b; b = t; } return a; }
uint64_t twice(uint64_t x, int16_t y) { return mac(x, y, true) + mac(x, y, false); }
volatile uint32_t out[4];
int main(void) {
  uint64_t t = twice(0x123456789ull, -3);
  out[0] = (uint32_t)t; out[1] = (uint32_t)(t >> 32); out[2] = gcd(1071, 462); out[3] = gcd(0xfffffffbu, 65536);
  for (int i = 0; i < 4; i++) *(volatile uint32_t *)(0x40000000u + 4 * i) = out[i];
  return 0;
}
`;
// (worked out here: x * -3 + x, in 64 bits)
const T = BigInt.asUintN(64, 0x123456789n * -2n), EXPECTED = [T & 0xffffffffn, T >> 32n, 21n, 1n].map(Number);
const moved = (fn) => { const r = moveToPl(SOURCE, fn, { lang: 'verilog' }); assert.deepEqual(r.errors, []); return r; };

async function elf(c) {
  const prog = { dir: 'ps', sources: ['ps/main.c'], units: ['ps/main.c'], startup: null, script: null, elf: 'out/a.elf' };
  let tree = psClangTree(prog, { 'ps/main.c': c }), said = '';
  for (const s of psClangSteps({ prog, units: ['src/main.c'] })) { const r = await clangRun(s.tool, s.args, tree); assert.ok(r.ok, r.output); tree = r.tree; said += r.output; }
  assert.deepEqual([psClangMessages(said), said], [{ errors: [], warnings: [] }, ''], 'no warning');
  return tree.out['a.elf'];
}
/** What main writes at 0x40000000, the program `c` compiled and run; `pl` its function in the PL, if any. */
async function results(c, pl = null) {
  const out = [], at = pl ? pl.base - GP0_BASE : -1, own = (off) => pl && off >= at && off < at + 0x1000;
  const run = new PsArm({ ps: PS, elf: await elf(c), pl: {
    read: (off, t) => (own(off) ? pl.read(off - at, t) : assert.fail(`read at ${off.toString(16)}`)),
    write: (off, v, t) => { if (own(off)) pl.write(off - at, v, t); else out[off / 4] = Number(v); } } });
  run.runTo(1e9);
  assert.deepEqual([run.error, run.messages()], [null, []]);
  return out;
}

test('#9246 the driver\'s machine code: each access of the C in its order, a call after the other, the ap_done read again in its loop', async () => {
  const built = await clangRun('clang', [`--target=${CLANG_TARGET}`, ...PS_CFLAGS, '-c', 'main.c', '-o', 'main.o'], { 'main.c': moved('mac').program });
  assert.deepEqual([built.ok, built.output], [true, '']);
  const { output } = await clangRun('objdump', ['-d', '--no-show-raw-insn', 'main.o'], built.tree);
  const body = (fn) => output.split(`<${fn}>:\n`)[1].split('\n\n')[0];
  const accesses = (fn) => [...body(fn).matchAll(/\b(ldr|str)\s+\w+, \[r\d+(?:, #(0x[\da-f]+))?\]/g)].map((m) => `${m[1]} ${Number(m[2] ?? 0).toString(16)}`);
  // (a in two words, b, c; ap_start; ap_done; the result's two words, the high one first)
  const CALL = ['str 18', 'str 1c', 'str 24', 'str 2c', 'str 0', 'ldr 0', 'ldr 14', 'ldr 10'];
  assert.deepEqual(accesses('mac'), CALL);
  assert.deepEqual(accesses('twice'), [...CALL, ...CALL]);
  assert.match(body('mac'), /ldr\s+(r\d+), \[r\d+\]\n[^\n]*tst\s+\1, #2\n[^\n]*beq/);
});

test('#9246 the program compiled and run on the Cortex-A9 emulator: its results with each function in the PL are those with all in the PS', async () => {
  assert.deepEqual(await results(SOURCE), EXPECTED);
  for (const fn of ['mac', 'gcd']) {
    const m = moved(fn), f = plFunction({ ...NODE, psFn: `zybo/${fn}.c` }, m.hls), net = await runNetlist(f, yosysNode);
    const pl = new PlFunction(f, new CompiledNode({ ...compiledNodeModel(net.json, { top: net.top, clock: 'clk' }), period: FCLK }));
    assert.deepEqual(await results(m.program, pl), EXPECTED, fn);
  }
});

test('#9246 clang\'s enum on the Cortex-A9: 4 bytes, unsigned when no value is negative, C\'s int in Silinx HLS', async () => {
  const says = async (c) => { const r = await clangRun('clang', [`--target=${CLANG_TARGET}`, ...PS_CFLAGS, '-c', 'e.c', '-o', 'e.o'], { 'e.c': c }); return [r.ok, r.output]; };
  assert.deepEqual(await says('enum S { A, B };\n_Static_assert(sizeof(enum S) == 4, "size");\n_Static_assert((enum S)-1 > 0, "unsigned");\n'), [true, '']);
  assert.deepEqual(moveToPl('enum S { A, B };\nint f(int a) { return (enum S)a > A; }\nint main(void) { return f(1); }\n', 'f').errors.map((e) => e.message),
    ['f uses an enum type, whose size is the compiler\'s choice on the Cortex-A9 and 32 bits in Silinx HLS: write int32_t (the enum\'s constants may be used)']);
});
