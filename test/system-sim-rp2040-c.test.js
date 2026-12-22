// A Raspberry Pi Pico's C program run on the bench (#9231, phase 3; core/bench-sim-rp2040-c.js, core/bench-kinds.js,
// core/bench-build.js, core/bench-run.js): programs built by clang-arm as the Build builds them, run by the scheduler on
// rp2040js from boot2, the bootrom alone read (no Python firmware): its printf on UART0 to a terminal and a line typed
// back, its LED's times, a button with its pull-up, its UART's TX FIFO (a program waits for room, a byte written with it
// full is lost and said, its interrupt), its clocks its own, two Picos (C and MicroPython) talking; its state saved and
// replayed; a firmware that is not one, and a Pico W's MQTT link, refused with their reasons.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { normalizeSystem } from '../core/bench-doc.js';
import { systemPlan } from '../core/bench-build.js';
import { checkSystem } from '../core/bench-check.js';
import { contractProblems } from '../core/bench-contract.js';
import { prepareSystem, systemReport } from '../core/bench-run.js';
import { loadRp2040, rp2040Source, setRp2040Source } from '../core/bench-sim-rp2040.js';
import { rp2040CContract, RP2040_C_FIDELITY } from '../core/bench-sim-rp2040-c.js';
import { buildRp2040Node } from '../core/rp2040-device-build.js';
import { picoCStarter } from '../core/processor-board.js';
import { clangRun } from './stm32-lib.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
const MS = 1e9;   // (ps)
before(async () => { await import('../server/rp2040-firmware.js'); });

const hexes = new Map();
async function hexOf(text, board = 'pico') {
  const key = `${board}\n${text}`;
  if (!hexes.has(key)) {
    const r = await buildRp2040Node({ id: 'pico', kind: 'mcu', board, lang: 'c' }, { part: 'rp2040', sources: ['pico/main.c'], hex: 'pico/build/pico.hex', led: board === 'pico' ? 25 : null }, async () => text, clangRun);
    assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
    hexes.set(key, r.hex);
  }
  return hexes.get(key);
}
const FILE = 'pico/build/pico.hex';
const nodeOf = async (text, opts = {}) => { await loadRp2040([]); return rp2040CContract({ board: 'pico', program: { name: FILE, data: await hexOf(text) }, ...opts }); };
// a pin's changes, [ms, value] each, from the outputs of a run
const changes = (outputs, pin) => outputs.filter(o => o.pin === pin).map(o => [o.t / MS, o.value]);

const C = (id, extra = {}) => ({ id, kind: 'mcu', board: 'pico', lang: 'c', firmware: `${id}/build/${id}.hex`, interfaces: [{ name: 'UART0', kind: 'uart', baud: 115200, frame: '8N1' }], ...extra });
const TERM = { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 115200, frame: '8N1' }] };
const SYS = (nodes, links) => normalizeSystem({ format: 'silinx-system', name: 's', nodes, links });
const CABLE = { id: 'cable', kind: 'uart', a: 'pico.UART0', b: 'term.serial' };

test('#9231 a Pico in C: the bootrom alone read, no Python firmware; its node behind the contract, its pins at 3.3 V, its fidelity said', async () => {
  const kept = [], source = rp2040Source;
  const { RP2040_FILES } = await import('../core/rp2040-firmware.js');
  const files = new Map(await Promise.all(RP2040_FILES.map(async f => [f.file, await source(f.file)])));
  setRp2040Source(async f => { kept.push(f); return files.get(f); });
  const node = await nodeOf(picoCStarter('pico'));
  assert.deepEqual(kept, [RP2040_FILES.find(f => f.words).file]);
  assert.deepEqual(contractProblems(node), []);
  assert.equal(node.fidelity, RP2040_C_FIDELITY);
  assert.deepEqual([node.ports.length, node.ports[0]], [30, { name: 'GP0', dir: 'inout', kind: 'pin', volts: 3.3, width: 1, protocol: null, role: null }]);
});

const HELLO = `#include <stdio.h>
#include "pico.h"
int main(void) {
  stdio_init_all();
  gpio_init(PICO_DEFAULT_LED_PIN);
  gpio_set_dir(PICO_DEFAULT_LED_PIN, GPIO_OUT);
  gpio_put(PICO_DEFAULT_LED_PIN, 1);
  printf("ready %d\\n", 6 * 7);
  for (;;) {
    int c = getchar();
    printf("got %c\\n", c);
    gpio_xor_mask(1u << PICO_DEFAULT_LED_PIN);
  }
}
`;

test('#9231 run on the bench: its printf on UART0 to a terminal, a line typed back to it, its LED; no console of its own, no warning', async () => {
  const sys = SYS([C('pico'), TERM], [CABLE]);
  assert.deepEqual(checkSystem(sys, { files: ['pico/main.c'] }), []);
  const r = await prepareSystem(sys, { firmware: async () => hexOf(HELLO), nodeFiles: async () => ['pico/main.c', 'pico/data.bin', FILE] });
  assert.ok(!r.error, r.error);
  r.sim.run(5 * MS);
  assert.equal(r.sim.nodes.get('pico').node.value('GP25'), 1);
  r.terminals.get('term').send([...Buffer.from('x')]);
  r.sim.run(10 * MS);
  const rep = systemReport(r);
  assert.deepEqual([rep.warnings, rep.errors, rep.starting], [[], [], []]);
  assert.deepEqual(rep.terminals, { term: 'ready 42\r\ngot x\r\n' });
  assert.equal(r.sim.nodes.get('pico').node.value('GP25'), 0);
});

test('#9231 its times: sleep_ms\'s on the timer, a button on a pin with its pull-up; saved and replayed the same', async () => {
  const text = `#include "pico.h"
int main(void) {
  gpio_init(25); gpio_set_dir(25, GPIO_OUT);
  gpio_init(14); gpio_set_dir(14, GPIO_IN); gpio_pull_up(14);
  for (int on = 1; ; on = !on) { gpio_put(25, on); sleep_ms(gpio_get(14) ? 10 : 2); }
}
`;
  const node = await nodeOf(text);
  const a = changes(node.run(35 * MS, []).outputs, 'GP25').filter(([, v]) => v != null);
  const gaps = c => c.slice(1).map(([t], i) => Math.round((t - c[i][0]) * 100) / 100);
  assert.deepEqual(gaps(a.slice(-4)), [10, 10, 10]);
  assert.equal(node.engine.pulled('GP14'), true);
  const state = node.save();
  const b = node.run(60 * MS, [{ pin: 'GP14', t: 36 * MS, value: 0 }]).outputs;
  assert.deepEqual(gaps(changes(b, 'GP25').slice(-4)), [2, 2, 2]);
  assert.deepEqual(node.messages(), []);
  node.restore(state);
  assert.deepEqual(node.run(60 * MS, [{ pin: 'GP14', t: 36 * MS, value: 0 }]).outputs, b);
});

// the bytes a UART's TX pin's changes carry (8N1), sampled at the middle of each bit: a reference of its own
function bytesOf(outputs, pin, baud) {
  const bit = 1e12 / baud, ch = outputs.filter(o => o.pin === pin && o.value != null), out = [];
  const at = t => { let v = 1; for (const c of ch) { if (c.t > t) break; v = c.value; } return v; };
  for (let k = 0; k < ch.length;) {
    if (ch[k].value !== 0) { k++; continue; }
    const t0 = ch[k].t;
    let b = 0;
    for (let i = 0; i < 8; i++) b |= at(t0 + (i + 1.5) * bit) << i;
    assert.equal(at(t0 + 9.5 * bit), 1, 'its stop bit');
    out.push(b);
    while (k < ch.length && ch[k].t < t0 + 9.5 * bit) k++;
  }
  return out;
}

test('#9716 uart_putc and uart_puts send what they are given, as the Pico SDK\'s; printf a line feed as CR LF, one after the program\'s own CR as it is', async () => {
  const node = await nodeOf(`#include <stdio.h>
#include "pico.h"
int main(void) {
  stdio_init_all();
  uart_puts(uart0, "a\\n");
  uart_putc(uart0, '\\n');
  uart_puts(uart0, "\\r\\n");
  printf("b\\n\\n");
  printf("c\\r\\n");
  printf("d\\r");
  printf("\\ne\\n");
  for (;;) { }
}
`);
  const { outputs } = node.run(5 * MS, []);
  assert.equal(String.fromCharCode(...bytesOf(outputs, 'GP0', 115200)), 'a\n\n\r\nb\r\n\r\nc\r\nd\r\ne\r\n');
  assert.deepEqual(node.messages(), []);
});

test('#9231 its UART\'s TX FIFO: uart_putc waits for room, uart_tx_wait_blocking for the last bit; a byte written with it full is lost, said once', async () => {
  // (100 bytes at 115200 baud, 86.8 us each: 32 in the FIFO and 1 leaving, so the 100th is taken after about 67 have left)
  const node = await nodeOf(`#include "pico.h"
int main(void) {
  uart_init(uart0, 115200);
  gpio_set_function(0, GPIO_FUNC_UART);
  gpio_init(2); gpio_set_dir(2, GPIO_OUT); gpio_init(3); gpio_set_dir(3, GPIO_OUT);
  gpio_put(2, 1);
  for (int i = 0; i < 100; i++) uart_putc_raw(uart0, (char) i);
  gpio_put(3, 1);
  uart_tx_wait_blocking(uart0);
  gpio_put(2, 0);
  for (;;) { }
}
`);
  const { outputs } = node.run(20 * MS, []);
  assert.deepEqual(bytesOf(outputs, 'GP0', 115200), Array.from({ length: 100 }, (_, i) => i));
  const at = (pin, value) => outputs.filter(o => o.pin === pin && o.value === value).at(-1).t / MS;
  const byte = 10 / 115.2, start = at('GP2', 1);
  assert.ok(Math.abs(at('GP3', 1) - start - 67 * byte) < 0.05, `the last taken after ${at('GP3', 1) - start} ms`);
  assert.ok(Math.abs(at('GP2', 0) - start - 100 * byte) < 0.05, `the last sent after ${at('GP2', 0) - start} ms`);
  assert.deepEqual(node.messages(), []);
  // (no wait for room: the first 33 sent)
  const rush = await nodeOf(`#include "pico.h"
int main(void) {
  uart_init(uart0, 115200);
  gpio_set_function(0, GPIO_FUNC_UART);
  for (int i = 0; i < 60; i++) uart0->dr = i;
  for (;;) { }
}
`);
  assert.deepEqual(bytesOf(rush.run(20 * MS, []).outputs, 'GP0', 115200), Array.from({ length: 33 }, (_, i) => i));
  assert.deepEqual(rush.messages().map(({ kind, text }) => [kind, text]), [['warning', 'UART0 TX: a byte written with its FIFO full, lost (wait while UART_FR_TXFF is set)']]);
});

test('#9231 its UART sent from its interrupt: the FIFO filled again each time it is half empty, every byte once', async () => {
  const node = await nodeOf(`#include "pico.h"
static volatile int next, calls;
void UART0_IRQ_IRQHandler(void) {
  calls++;
  while (next < 80 && uart_is_writable(uart0)) uart0->dr = next++;
  if (next >= 80) uart0->imsc = 0;
}
int main(void) {
  uart_init(uart0, 115200);
  gpio_set_function(0, GPIO_FUNC_UART);
  *(volatile uint32_t *) 0xe000e100u = 1u << 20;
  uart0->imsc = 1u << 5;
  while (next < 80) __asm volatile ("wfi");
  gpio_init(3); gpio_set_dir(3, GPIO_OUT);
  for (int i = 0; i < calls; i++) { gpio_put(3, 1); gpio_put(3, 0); }
  for (;;) __asm volatile ("wfi");
}
`);
  const { outputs } = node.run(20 * MS, []);
  assert.deepEqual(bytesOf(outputs, 'GP0', 115200), Array.from({ length: 80 }, (_, i) => i));
  // (33 at first, 16 or 17 each time after: 80 in 4 calls)
  assert.equal(outputs.filter(o => o.pin === 'GP3' && o.value === 1).length, 4);
  assert.deepEqual(node.messages(), []);
});

test('#9231 its clocks its own: a program whose SystemInit keeps the 12 MHz crystal takes 125 / 12 as long for the same loop', async () => {
  const text = init => `#include "pico.h"
${init}
int main(void) {
  gpio_init(2); gpio_set_dir(2, GPIO_OUT);
  gpio_put(2, 1);
  for (uint32_t i = 0; i < 20000; i++) __asm volatile ("nop");
  gpio_put(2, 0);
  for (;;) { }
}
`;
  const slow = `void SystemInit(void) {
  XOSC_CTRL = XOSC_CTRL_FREQ_RANGE_1_15MHZ; XOSC_STARTUP = 47;
  REG_SET(XOSC_BASE) = XOSC_CTRL_ENABLE;
  while (!(XOSC_STATUS & XOSC_STATUS_STABLE)) { }
  CLOCKS_CLK_REF_CTRL = CLOCKS_CLK_REF_SRC_XOSC;
  CLOCKS_CLK_SYS_CTRL = 0;
  REG_CLR(RESETS_BASE) = RESETS_IO_BANK0 | RESETS_PADS_BANK0;
}`;
  const width = async init => { const o = (await nodeOf(text(init))).run(60 * MS, []).outputs.filter(x => x.pin === 'GP2'); return o.findLast(x => x.value === 0).t - o.find(x => x.value === 1).t; };
  const ratio = await width(slow) / await width('');
  assert.ok(Math.abs(ratio - 125 / 12) < 0.05, `${ratio}`);
});

test('#9231 a clk_sys its program stops (a PLL with no feedback, a GPIN source rp2040js does not model): the last clock kept, the run ends at its time, no hang', { timeout: 60000 }, async () => {
  for (const [what, stop] of [['the PLL', 'MMIO(0x40028008) = 0;'], ['GPIN0', 'CLOCKS_CLK_SYS_CTRL = (4u << 5) | 1u;']]) {
    const node = await nodeOf(`#include "pico.h"
#define MMIO(a) (*(volatile uint32_t *) (a))
int main(void) {
  gpio_init(2); gpio_set_dir(2, GPIO_OUT);
  gpio_put(2, 1);
  ${stop}
  for (uint32_t i = 0; i < 20000; i++) __asm volatile ("nop");
  gpio_put(2, 0);
  for (;;) { }
}
`);
    const o = node.run(60 * MS, []).outputs.filter(x => x.pin === 'GP2'), up = o.find(x => x.value === 1), down = o.findLast(x => x.value === 0);
    assert.ok(up && down && down.t > up.t && down.t - up.t < 5 * MS, `${what}: ${JSON.stringify(o)}`);
    const { mcu, cycleNs } = node.engine;
    assert.deepEqual([mcu.clocks.sysFreq, mcu.clkSys, cycleNs], [0, 125e6, 8], what);
  }
});

test('#9231 two devices: a Pico in C and one in MicroPython on a UART, each with its own engine; the MicroPython\'s console kept', async () => {
  const sys = SYS([C('pico', { interfaces: [{ name: 'UART0', kind: 'uart', baud: 9600, frame: '8N1' }] }),
    { id: 'py', kind: 'mcu', board: 'pico', lang: 'micropython', firmware: 'py/main.py', interfaces: [{ name: 'UART0', kind: 'uart', baud: 9600, frame: '8N1' }] }],
  [{ id: 'link', kind: 'uart', a: 'pico.UART0', b: 'py.UART0' }]);
  const c = await hexOf(`#include "pico.h"
int main(void) {
  uart_init(uart0, 9600);
  gpio_set_function(0, GPIO_FUNC_UART); gpio_set_function(1, GPIO_FUNC_UART);
  for (;;) uart_putc_raw(uart0, uart_getc(uart0) + 1);
}
`);
  const py = 'from machine import UART, Pin\nimport time\nu = UART(0, 9600, tx=Pin(0), rx=Pin(1))\nu.write(b"AB")\ntime.sleep_ms(20)\nprint(u.read())\n';
  const r = await prepareSystem(sys, { firmware: async f => (/\.py$/.test(f) ? py : c) });
  assert.ok(!r.error, r.error);
  r.sim.run(150 * MS);
  const rep = systemReport(r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.deepEqual(rep.terminals, { 'py.repl': "b'BC'\r\n>>> " });
  assert.deepEqual(rep.traffic.map(t => [t.from, t.to, String.fromCharCode(...t.bytes.map(b => b.byte))]), [['pico.GP0', 'py.GP1', 'BC'], ['py.GP0', 'pico.GP1', 'AB']]);
});

test('#9231 what does not run, said: no firmware, one that is no .hex or is damaged; a Pico W\'s MQTT link in C, by Check Bench and by the run', async () => {
  const errors = sys => systemPlan(sys).errors;
  assert.deepEqual(errors(SYS([C('pico', { firmware: undefined })], [])), ['pico: no firmware: a .hex of the project (its Build\'s)']);
  await loadRp2040([]);
  const said = program => { const n = rp2040CContract({ program }); n.run(MS, []); return [n.finished, n.messages().map(m => `${m.kind}: ${m.text}`)]; };
  assert.deepEqual(said({ name: 'pico/main.py', data: '' }), ['error', ['error: its program pico/main.py is not a .hex']]);
  assert.deepEqual(said({ name: FILE, data: ':00000001FF\n' }), ['error', [`error: its firmware ${FILE}: nothing to load`]]);
  assert.deepEqual(said({ name: FILE, data: (await hexOf(HELLO)).replace(':00000001FF\n', '') }), ['error', [`error: its firmware ${FILE}: no end-of-file record: the file is cut short`]]);
  const w = SYS([C('pico', { board: 'pico-w', interfaces: [{ name: 'mqtt', kind: 'mqtt' }] }), { id: 'broker', kind: 'broker', interfaces: [{ name: 'mqtt', kind: 'mqtt' }] }], [{ id: 'net', kind: 'mqtt', a: 'pico.mqtt', b: 'broker.mqtt' }]);
  const why = 'pico: its program is in C, which has no Wi-Fi in Silinx yet: its MQTT link needs its Base language to be MicroPython, in its Properties';
  assert.deepEqual(errors(w), [why]);
  assert.deepEqual(checkSystem(w, { files: [] }).map(d => d.message), [why]);
  // (the same Pico W with no link: its C program runs)
  const alone = SYS([C('pico', { board: 'pico-w', interfaces: [{ name: 'mqtt', kind: 'mqtt' }] })], []);
  const r = await prepareSystem(alone, { firmware: async () => hexOf(picoCStarter('pico-w'), 'pico-w') });
  assert.ok(!r.error, r.error);
  r.sim.run(5 * MS);
  assert.deepEqual([systemReport(r).errors, r.sim.nodes.get('pico').node.value('GP15')], [[], 1]);
});
