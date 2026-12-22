// Joint debugging on the bench (#5497, #9617): the other processors' stops, each on a bench with another device, leave the
// whole run as it is, as the Arduino's (test/bench-joint-debug.test.js): the ESP32's, the micro:bit's and the Pico's
// Python on their examples' benches with an FPGA (each cable's line, the FPGA's every pin), and the PIC24's assembly,
// the STM32's, the MSP430's and the Pico's C cabled to an Arduino that answers each edge, stopped at each turn of the loop
// that reads its pin.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { avrAssemble } from '../core/avr-asm.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';
import { nodeBreaks } from '../core/bench-breaks.js';
import { SystemSim } from '../core/bench-sim.js';
import { recordNodes, systemWaves } from '../core/bench-waves.js';
import { wireFrames } from '../core/bench-build.js';
import { disposeSystem } from '../core/bench-run.js';
import { AvrNode, loadAvr8js } from '../core/bench-sim-avr.js';
import { pic24Contract } from '../core/bench-sim-pic24.js';
import { stm32Contract } from '../core/bench-sim-stm32.js';
import { stm32NodeDebug } from '../core/stm32-debug.js';
import { msp430Contract } from '../core/bench-sim-msp430.js';
import { msp430Debug } from '../core/msp430-debug.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { rp2040CContract } from '../core/bench-sim-rp2040-c.js';
import { loadRp2040 } from '../core/bench-sim-rp2040.js';
import { buildRp2040Node } from '../core/rp2040-device-build.js';
import { nodeRp2040 } from '../core/bench-plan.js';
import { programDebug } from '../core/program-vars.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { buildClang, clangRun } from './stm32-lib.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
await loadAvr8js();

let tmp;
before(async () => { tmp = await scratchEnv('silinx-joint-cpu-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { systemRun } = await import('../server/mcp-bench-sim.js');
let id = 0;
const ok = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
};
const wavesOf = (sim, frames = {}) => new Map(systemWaves(sim, { frames }).design.signals.map(s => [s.path, `${s.wave.t.join()}|${s.wave.v.map(String).join()}`]));
const differ = (a, b, of = () => true) => [...new Set([...a.keys(), ...b.keys()])].filter(k => of(k) && a.get(k) !== b.get(k));
// run to `until`, resumed after each stop: how many
async function through(sim, until) {
  let n = 0;
  for (let x = await sim.runAsync(until); x.stopped; x = await sim.runAsync(until)) { n++; sim.resume(); }
  return n;
}

// the example's bench run for `ms` with a breakpoint on the line `line` of `file` (null: none): its stops, its waves
async function example(project, file, line, ms) {
  await ok('set_process_properties', { project, simulation: { breakpoints: line ? [{ file, line }] : [] } });
  const r = await systemRun(project, 'bench.circ.json', { ms });
  assert.equal(r.ready.error, undefined);
  try {
    recordNodes(r.ready.sim, r.sys);
    const stops = await through(r.ready.sim, ms * 1e9);
    assert.deepEqual([r.ready.sim.stats.late, r.ready.sim.messages('warning'), r.ready.sim.messages('error')], [0, [], []]);
    return { stops, waves: wavesOf(r.ready.sim, wireFrames(r.ready.wires)) };
  } finally { disposeSystem(r.ready); }
}
const lineOf = (ex, file, text) => fs.readFileSync(path.join(import.meta.dirname, '../examples', ex, file), 'utf8').split('\n').findIndex(l => l.includes(text)) + 1;

for (const [ex, file, text, ms, least] of [['uart-fpga-esp32', 'esp/main.py', 'if uart.any()', 40, 30], ['uart-fpga-microbit', 'microbit/main.py', 'data = uart.read(1)', 40, 30]]) {
  test(`#5497 ${ex}: stopped at every turn of its loop, the bench's whole run the same as with no stop`, { timeout: 120000 }, async () => {
    await ok('new_project_from_example', { name: ex, example: ex });
    const plain = await example(ex, file, null, ms), r = await example(ex, file, lineOf(ex, file, text), ms);
    assert.equal(plain.stops, 0);
    assert.ok(r.stops >= least, `${r.stops} stops`);
    assert.ok(plain.waves.has('system.fpga.tx'));
    assert.deepEqual(differ(plain.waves, r.waves), []);
  });
}

// (a hooked program starts later than a plain one, by its setup: both runs hooked, one stopping once, one at each byte. Its
// LED after its print over the USB is left out: its engine's to the width of the windows, stops or none)
test('#5497 uart-fpga-pico (CircuitPython): stopped at each byte, the cable and the FPGA as stopped once', { timeout: 180000 }, async () => {
  const ex = 'uart-fpga-pico', file = 'pico/code.py';
  await ok('new_project_from_example', { name: ex, example: ex });
  const once = await example(ex, file, lineOf(ex, file, 'uart.write('), 420), r = await example(ex, file, lineOf(ex, file, 'data = uart.read(1)'), 420);
  assert.equal(once.stops, 1);
  assert.ok(r.stops >= 20, `${r.stops} stops`);
  assert.deepEqual(differ(once.waves, r.waves, k => k !== 'system.pico.GP25'), []);
});

// a processor `node(breakpoints)` whose pin `out` copies its pin `in`, cabled to an Arduino that sends back the opposite: an
// oscillation through both programs, stopped at the copy's line
const INVERT = ['sbi 0x0a, 2', 'loop: sbic 0x09, 3', 'rjmp hi', 'sbi 0x0b, 2', 'rjmp loop', 'hi: cbi 0x0b, 2', 'rjmp loop'];
async function copies(node, pins, ps = 2e8) {
  const run = async lines => {
    const sim = new SystemSim();
    sim.addNode('uno', new AvrNode({ firmware: { name: 'p.hex', data: avrAssemble(INVERT).hex } }));
    sim.addNode('cpu', node(lines));
    sim.link({ from: 'uno.D2', to: `cpu.${pins.in}`, name: 'there', latency: 1e6 });
    sim.link({ from: `cpu.${pins.out}`, to: 'uno.D3', name: 'back', latency: 1e6 });
    sim.record('uno'); sim.record('cpu');
    const stops = await through(sim, ps);
    assert.deepEqual([sim.stats.late, sim.messages('error')], [0, []]);
    return { stops, edges: sim.links.get('back').sent.length / 2, waves: wavesOf(sim) };
  };
  const plain = await run(false), r = await run(true);
  assert.ok(plain.edges > 10, `${plain.edges} edges`);
  assert.ok(r.stops > 10, `${r.stops} stops`);
  assert.deepEqual(differ(plain.waves, r.waves), []);
}

test('#5497 a PIC24 cabled to an Arduino: stopped at each turn, the run the same', async () => {
  const p = assembleProgram(['.include "p24FJ1024GB610.inc"', '.global __reset', '.text', '__reset: clr ANSA', 'clr ANSD', 'mov #0xfffe, w0', 'mov w0, TRISA', 'loop: mov PORTD, w1', 'lsr w1, #6, w1', 'mov w1, LATA', 'bra loop',
    'config __FWDT, FWDTEN_OFF', 'config __FICD, JTAGEN_OFF']);
  const debug = { file: 'pic/main.s', code: p.code };
  await copies(on => pic24Contract({ firmware: { name: 'p.hex', data: p.hex, debug, breaks: nodeBreaks(debug, on ? [{ file: 'pic/main.s', line: 8 }] : []) } }), { in: 'RD6', out: 'RA0' });
});

test('#5497 an STM32 cabled to an Arduino: stopped at each turn, the run the same', { timeout: 120000 }, async () => {
  const c = '#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;\n  GPIOA->MODER = (GPIOA->MODER & ~GPIO_MODER_MODER5) | GPIO_MODER_MODER5_0;\n  for (;;) {\n    GPIOA->ODR = (GPIOA->IDR & 1u) << 5;\n  }\n}\n';
  const { elf } = await buildClang('stm32f401re', { 'n/main.c': c }, { dir: 'n', name: 'n' }), d = stm32NodeDebug({ id: 'n' }, ['n/main.c'], elf);
  await copies(on => stm32Contract({ part: 'stm32f401re', hse: { hz: 8e6, bypassOnly: true }, firmware: { name: 'n/out/n.elf', data: elf, vars: d.vars, debug: d, breaks: nodeBreaks(d, on ? [{ file: 'n/main.c', line: 6 }] : []) } }), { in: 'PA0', out: 'PA5' });
});

test('#5497 an MSP430 cabled to an Arduino: stopped at each turn, the run the same', { timeout: 120000 }, async () => {
  const gcc = await (await import('../server/msp430-gcc.js')).serverMsp430Gcc({ log: () => {} });
  const c = '#include <msp430.h>\nint main(void) {\n  WDTCTL = WDTPW | WDTHOLD;\n  P1DIR = 1;\n  for (;;) {\n    P1OUT = (P1IN >> 3) & 1;\n  }\n}\n';
  const r = await gcc.build({ files: { 'main.c': c }, device: 'msp430g2553', debug: true });
  assert.equal(r.ok, true, r.log);
  const d = msp430Debug(r.elf, { 'main.c': 'lp/main.c' }, 'msp430g2553');
  await copies(on => msp430Contract({ device: 'MSP430G2553', crystal: false, firmware: { name: 'lp/lp.elf', data: r.elf, debug: d, vars: [], breaks: nodeBreaks(d, on ? [{ file: 'lp/main.c', line: 6 }] : []) } }), { in: 'P1_3', out: 'P1_0' }, 1e9);
});

test('#5497 a Pico\'s C cabled to an Arduino: stopped at each turn, the run the same', { timeout: 120000 }, async () => {
  await import('../server/rp2040-firmware.js');
  await loadRp2040([]);
  const node = { id: 'pico', kind: 'mcu', board: 'pico', lang: 'c', firmware: 'pico/build/pico.hex' }, file = 'pico/main.c';
  const c = '#include "pico.h"\nint main(void) {\n  gpio_init(2); gpio_set_dir(2, GPIO_OUT); gpio_init(3);\n  for (;;) {\n    gpio_put(2, gpio_get(3));\n  }\n}\n';
  const r = await buildRp2040Node(node, nodeRp2040(node, [file]), async () => c, clangRun);
  assert.equal(r.ok, true, r.lines.join('\n'));
  const stored = { [file]: c, [debugElfPath('pico')]: elfText(r.elf) }, d = await programDebug(node, [file], async p => stored[p], r.hex);
  await copies(on => rp2040CContract({ board: 'pico', program: { name: node.firmware, data: r.hex, vars: d.vars, debug: d, breaks: nodeBreaks(d, on ? [{ file, line: 5 }] : []) } }), { in: 'GP3', out: 'GP2' });
});
