// Silinx's library of the ESP32-C3 (#9232, phase 3; core/esp32c3-header.js): its C compiled by clang with no warning and
// run on the emulated chip's peripherals (test/esp32c3-program-lib.mjs: by a Cortex-M3, or as RISC-V code with SILINX_CLANG_RISCV):
// the clock, the pins, the time, the UARTs, printf; its registers' addresses against the emulator's tests' own table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESP32C3_H, SILINX_H, SILINX_C } from '../core/esp32c3-header.js';
import { PICO_H as PICO, PICO_C } from '../core/rp2040-header.js';
import { REGS } from './esp32c3-lib.mjs';
import { runHost } from './esp32c3-program-lib.mjs';

const HEAD = '#include <stdio.h>\n#include "silinx.h"\n#define STOP() __asm volatile("bkpt 0")\nextern void SystemInit(void);\n';
const text = (bytes) => String.fromCharCode(...bytes);
const US = 1e6;

test('#9232 esp32c3.h: the registers\' addresses, the manual\'s', async () => {
  const names = { GPIO_OUT_REG: REGS.GPIO_OUT, GPIO_OUT_W1TS_REG: REGS.GPIO_OUT_W1TS, GPIO_OUT_W1TC_REG: REGS.GPIO_OUT_W1TC, GPIO_ENABLE_REG: REGS.GPIO_ENABLE, GPIO_ENABLE_W1TS_REG: REGS.GPIO_ENABLE_W1TS,
    GPIO_ENABLE_W1TC_REG: REGS.GPIO_ENABLE_W1TC, GPIO_IN_REG: REGS.GPIO_IN, GPIO_STATUS_REG: REGS.GPIO_STATUS, GPIO_STATUS_W1TC_REG: REGS.GPIO_STATUS_W1TC, 'GPIO_PIN(3)': REGS.GPIO_PIN0 + 12,
    'GPIO_FUNC_IN_SEL(6)': REGS.GPIO_FUNC0_IN_SEL + 24, 'GPIO_FUNC_OUT_SEL(21)': REGS.GPIO_FUNC0_OUT_SEL + 84, 'IO_MUX_GPIO(21)': REGS.IO_MUX_GPIO0 + 84,
    SYSTEM_SYSCLK_CONF: REGS.SYSTEM + 0x58, RTC_CNTL_SWD_CONF: REGS.RTC_CNTL + 0xac, 'TIMG_WDTCONFIG0(TIMG1_BASE)': REGS.TIMG1 + 0x48, SYSTIMER_UNIT0_VALUE_LO: REGS.SYSTIMER + 0x44,
    'uart0->status': REGS.UART0 + 0x1c, 'uart1->conf1': REGS.UART1 + 0x24, 'uart1->fsm_status': REGS.UART1 + 0x6c, 'uart1->clk_conf': REGS.UART1 + 0x78, 'uart1->id': REGS.UART1 + 0x80, 'REG(INTERRUPT_BASE)': REGS.INTERRUPT };
  const c = await runHost(`${HEAD}volatile uint32_t at[] = { ${Object.keys(names).map((n) => `(uint32_t) (uintptr_t) &(${n})`).join(', ')} };
int main(void) { at[0] = at[0]; STOP(); return 0; }`);
  assert.equal(c.output, '', 'no warning');
  assert.deepEqual(Object.keys(names).map((n, i) => `${n} ${c.global('at', i).toString(16)}`), Object.entries(names).map(([n, v]) => `${n} ${v.toString(16)}`));
  assert.doesNotMatch(ESP32C3_H, /#define GPIO_(OUT|IN) /, 'the Pico\'s directions stay the library\'s');
});

// a header's functions: name -> its declaration, without `static inline` and the parameters' names
const functions = (h) => new Map([...h.matchAll(/^(?:SILINX_INLINE )?((?:const )?\w+ \*?)(\w+)\(([^()]*)\)(?=;| \{|$)/gm)].map(([, type, name, args]) => [name, `${type}${name}(${args})`]));

test('#9232 the names shared with the Raspberry Pi Pico\'s library: the same arguments and results, the same constants', () => {
  const [c3, pico] = [functions(SILINX_H), functions(PICO)];
  assert.deepEqual([...pico.keys()].filter((n) => !c3.has(n)), []);
  assert.deepEqual([...c3.keys()].filter((n) => !pico.has(n)), ['uart_set_pins']);
  for (const [n, d] of c3) if (pico.has(n)) assert.equal(d, pico.get(n));
  for (const n of ['GPIO_OUT', 'GPIO_IN', 'PICO_DEFAULT_UART', 'PICO_DEFAULT_UART_BAUD_RATE']) {
    const value = (h) => new RegExp(`#define ${n} (\\w+)`).exec(h)[1];
    assert.equal(value(SILINX_H), value(PICO), n);
  }
  const enums = (h) => Object.fromEntries([.../enum gpio_function \{([^}]*)\}/.exec(h)[1].matchAll(/(\w+) = (\w+)/g)].map(([, n, v]) => [n, v]));
  for (const [n, v] of Object.entries(enums(SILINX_H))) assert.equal(v, enums(PICO)[n], n);
  // what is not a register's is the same C: busy_wait_us, uart_puts
  for (const n of ['void busy_wait_us', 'void uart_puts']) {
    const body = (c) => c.slice(c.indexOf(n), c.indexOf('\n}', c.indexOf(n)));
    assert.equal(body(SILINX_C), body(PICO_C), n);
  }
});

test('#9232 SystemInit: the CPU at 160 MHz, the APB at 80 MHz', async () => {
  const c = await runHost(`${HEAD}uint32_t hz; int main(void) { SystemInit(); hz = SystemCoreClock; STOP(); return 0; }`);
  assert.deepEqual([c.system.clocks.cpu, c.system.clocks.apb, c.global('hz')], [160e6, 80e6, 160e6]);
  assert.deepEqual([c.output, c.messages()], ['', []]);
});

test('#9232 the pins and the time: a pin driven every 100 us, another read with its pull-up', async () => {
  const c = await runHost(`${HEAD}uint32_t up, low, all; int main(void) {
    gpio_init(4); gpio_set_dir(4, GPIO_OUT);
    gpio_init(5); gpio_set_dir(5, GPIO_IN); gpio_pull_up(5);
    up = gpio_get(5); gpio_pull_down(5); low = gpio_get(5);
    for (int i = 0; i < 3; i++) { gpio_put(4, 1); sleep_us(100); gpio_put(4, 0); sleep_us(100); }
    gpio_xor_mask(1u << 4); all = gpio_get_all() >> 4 & 1u;
    gpio_set_dir(4, GPIO_IN); STOP(); return 0; }`);
  assert.deepEqual([c.output, c.messages()], ['', []]);
  assert.deepEqual([c.global('up'), c.global('low'), c.global('all')], [1, 0, 1]);
  const ch = c.changes.filter(([p]) => p === 'GPIO4');
  assert.deepEqual(ch.map(([, v]) => v), [0, 1, 0, 1, 0, 1, 0, 1, null]);
  for (let i = 2; i < 7; i++) assert.ok(Math.abs(ch[i][2] - ch[i - 1][2] - 100 * US) < 15 * US, `${(ch[i][2] - ch[i - 1][2]) / US} us`);
  assert.deepEqual(c.changes.filter(([p]) => p === 'GPIO5'), []);
});

test('#9232 a Pico\'s program, its #include \"pico.h\" kept: gpio_init leaves the pulls, a put before gpio_set_dir shows after it', async () => {
  const c = await runHost(`#include "pico.h"
#define STOP() __asm volatile("bkpt 0")
uint32_t kept, driven; int main(void) {
    gpio_init(5); gpio_pull_up(5); gpio_init(5); kept = gpio_get(5);
    gpio_init(4); gpio_put(4, 1); gpio_set_dir(4, GPIO_OUT); driven = gpio_get(4); STOP(); return 0; }`);
  assert.deepEqual([c.output, c.messages(), c.global('kept'), c.global('driven')], ['', [], 1, 1]);
  assert.deepEqual(c.changes.filter(([p]) => p === 'GPIO4').map(([, v]) => v), [1], 'no 0 before its 1');
});

test('#9232 the time: 64 bits of microseconds, past 2^32 counts of the timer', async () => {
  // (the counter's own 2^32 of its 16 MHz: 268 s; the unit loaded just before)
  const c = await runHost(`${HEAD}uint32_t a, b; int main(void) {
    REG(SYSTIMER_BASE + 0x0c) = 0; REG(SYSTIMER_BASE + 0x10) = 0xffffff00u; REG(SYSTIMER_BASE + 0x5c) = 1;
    a = time_us_32(); sleep_us(50); b = time_us_32(); STOP(); return 0; }`);
  assert.deepEqual(c.messages(), []);
  assert.ok(c.global('a') >= 268435440 && c.global('a') < 268435456, `${c.global('a')}`);
  assert.ok(c.global('b') - c.global('a') >= 50 && c.global('b') - c.global('a') < 70);
});

test('#9232 printf on UART0 at 115200 baud, whatever the CPU\'s clock; nothing before stdio_init_all', async () => {
  const c = await runHost(`${HEAD}int main(void) { printf("lost"); stdio_init_all(); SystemInit(); printf("n = %d\\n", -42); uart_tx_wait_blocking(uart0); STOP(); return 0; }`);
  assert.deepEqual([c.output, c.messages()], ['', []]);
  assert.equal(text(c.sent[0]), 'n = -42\r\n');
  assert.ok(Math.abs(c.uarts[0].bit() / (1e12 / 115200) - 1) < 0.002);
  const edges = c.changes.filter(([p]) => p === 'GPIO21');
  assert.ok(edges.length > 20, 'on GPIO21');
});

test('#9232 the UARTs: the pins, the bytes received, the baud rates from 300 to 5000000', async () => {
  const rates = [300, 9600, 115200, 921600, 5000000];
  const c = await runHost(`${HEAD}uint32_t got[2], baud[${rates.length}]; int main(void) {
    static const unsigned want[] = { ${rates.join(', ')} };
    for (int i = 0; i < ${rates.length}; i++) baud[i] = uart_set_baudrate(uart1, want[i]);
    uart_init(uart1, 1000000); uart_set_pins(uart1, 4, 5);
    uart_puts(uart1, "ok\\n"); got[0] = (uint8_t) uart_getc(uart1); got[1] = uart_is_readable(uart1); uart_tx_wait_blocking(uart1); STOP(); return 0; }`, {
    during: (chip, t) => { if (t > 60 * US && !chip.done) { chip.done = true; chip.type(1, 0x9c); } },
  });
  assert.deepEqual([c.output, c.messages()], ['', []]);
  assert.deepEqual([c.global('got'), c.global('got', 1), text(c.sent[1])], [0x9c, 0, 'ok\r\n']);
  rates.forEach((r, i) => assert.ok(Math.abs(c.global('baud', i) / r - 1) < 0.005, `${r}: ${c.global('baud', i)}`));
  assert.ok(c.changes.some(([p]) => p === 'GPIO4'));
});

test('#9232 gpio_set_function: UART0 on its own pins, as a Pico\'s program has it; a plain pin again; another pin an error at the build', async () => {
  const uart = (tx, rx) => `#include "pico.h"
#define STOP() __asm volatile("bkpt 0")
uint32_t got; int main(void) {
    uart_init(uart0, 1000000); gpio_set_function(${tx}, GPIO_FUNC_UART); gpio_set_function(${rx}, GPIO_FUNC_UART);
    uart_puts(uart0, "hi"); got = (uint8_t) uart_getc(uart0); uart_tx_wait_blocking(uart0);
    gpio_put(21, 0); gpio_set_dir(21, GPIO_OUT); gpio_set_function(21, GPIO_FUNC_SIO); STOP(); return 0; }`;
  const c = await runHost(uart('PICO_DEFAULT_UART_TX_PIN', 'PICO_DEFAULT_UART_RX_PIN'), {
    during: (chip, t) => { if (t > 60 * US && !chip.done) { chip.done = true; chip.type(0, 0x41); } },
  });
  assert.deepEqual([c.output, c.messages(), text(c.sent[0]), c.global('got')], ['', [], 'hi', 0x41]);
  assert.equal(c.word(REGS.GPIO_FUNC0_IN_SEL + 24), 0x40 | 20, 'UART0\'s RX from GPIO20');
  assert.equal(c.changes.filter(([p]) => p === 'GPIO21').at(-1)[1], 0, 'GPIO21 its GPIO_OUT again');
  await assert.rejects(runHost(uart(4, 20)), (e) => {
    assert.equal([...e.message.matchAll(/error: (.*)/g)].map((m) => m[1]).join(), 'on the ESP32-C3 only GPIO21 and GPIO20 are a UART\'s own (uart0\'s): give a UART other pins by uart_set_pins(uart, tx, rx)');
    return true;
  });
});
