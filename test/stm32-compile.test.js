// An STM32 program compiled (#6647, phase 2; core/stm32-compile.js, core/stm32-clang.js, core/stm32-header-*.js,
// core/stm32-parts.js): Silinx's register headers against ST's reference manuals (each register's address and the
// interrupts' numbers as RM0008 and RM0368 list them, the core's as ARM's ARMv7-M ARM does, typed here from the
// manuals), the startup's vector table (each handler at its exception's position, the reserved ones 0, the program's
// own handlers in place of Default_Handler), the linker script (.data's initial values copied from the flash, .bss
// zeroed), programs built by clang (@silinx/clang-arm, as the browser builds them) with no warning and run on the
// Cortex-M emulator, the browser's C library (#7037, clang-arm's Thumb multilibs: compiler-rt's 64-bit divisions against
// BigInt's, picolibc's floating point and <math.h> against JavaScript's, snprintf, printf writing nothing), the program's
// files and gcc's command, and the compiler's messages by the project's file and line (an error, a warning, the flash
// and the SRAM overflowed, an undefined function).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stm32Program, stm32GccCommand, stm32Startup, stm32LinkerScript, stm32Messages, stm32SilinxFiles, STACK } from '../core/stm32-compile.js';
import { stm32ClangSteps } from '../core/stm32-clang.js';
import { STM32_PARTS, stm32Part, IRQ_F1, IRQ_F4 } from '../core/stm32-parts.js';
import { buildClang, boot, callIn } from './stm32-lib.mjs';

const A = (list) => list.map(([expr]) => `(uint32_t) &${expr}`).join(', ');
const CORE_REGS = [
  ['SCB->VTOR', 0xe000ed08], ['SCB->AIRCR', 0xe000ed0c], ['SCB->SHP[11]', 0xe000ed23], ['SCB->SHCSR', 0xe000ed24],
  ['SCB->CFSR', 0xe000ed28], ['SCB->BFAR', 0xe000ed38], ['SCB->CPACR', 0xe000ed88], ['NVIC->ISER[1]', 0xe000e104],
  ['NVIC->ICER[0]', 0xe000e180], ['NVIC->ISPR[0]', 0xe000e200], ['NVIC->ICPR[2]', 0xe000e288], ['NVIC->IABR[0]', 0xe000e300],
  ['NVIC->IP[28]', 0xe000e41c], ['NVIC->STIR', 0xe000ef00], ['SysTick->CTRL', 0xe000e010], ['SysTick->VAL', 0xe000e018],
  ['DWT->CYCCNT', 0xe0001004], ['CoreDebug->DEMCR', 0xe000edfc],
];
// RM0008's register maps (the STM32F103)
const F1_REGS = [
  ['RCC->CFGR', 0x40021004], ['RCC->APB2ENR', 0x40021018], ['RCC->APB1ENR', 0x4002101c], ['RCC->CSR', 0x40021024],
  ['GPIOA->CRL', 0x40010800], ['GPIOC->CRH', 0x40011004], ['GPIOC->ODR', 0x4001100c], ['GPIOC->BSRR', 0x40011010],
  ['GPIOC->BRR', 0x40011014], ['GPIOB->IDR', 0x40010c08], ['AFIO->EXTICR[0]', 0x40010008], ['AFIO->MAPR2', 0x4001001c],
  ['EXTI->IMR', 0x40010400], ['EXTI->PR', 0x40010414], ['USART1->DR', 0x40013804], ['USART1->BRR', 0x40013808],
  ['USART2->SR', 0x40004400], ['USART3->CR1', 0x4000480c], ['TIM2->ARR', 0x4000002c], ['TIM2->CCR1', 0x40000034],
  ['TIM3->DMAR', 0x4000044c], ['TIM4->PSC', 0x40000828], ['TIM1->BDTR', 0x40012c44], ['ADC1->SQR3', 0x40012434],
  ['ADC1->DR', 0x4001244c], ['FLASH->ACR', 0x40022000], ['FLASH->WRPR', 0x40022020], ['SPI1->DR', 0x4001300c],
  ['I2C1->TRISE', 0x40005420], ['IWDG->KR', 0x40003000],
];
// RM0368's (the STM32F401)
const F4_REGS = [
  ['RCC->PLLCFGR', 0x40023804], ['RCC->AHB1ENR', 0x40023830], ['RCC->APB1ENR', 0x40023840], ['RCC->APB2ENR', 0x40023844],
  ['RCC->CSR', 0x40023874], ['RCC->DCKCFGR', 0x4002388c], ['GPIOA->MODER', 0x40020000], ['GPIOA->ODR', 0x40020014],
  ['GPIOA->BSRR', 0x40020018], ['GPIOA->AFR[1]', 0x40020024], ['GPIOC->IDR', 0x40020810], ['GPIOH->MODER', 0x40021c00],
  ['SYSCFG->EXTICR[3]', 0x40013814], ['SYSCFG->CMPCR', 0x40013820], ['EXTI->PR', 0x40013c14], ['USART2->DR', 0x40004404],
  ['USART2->BRR', 0x40004408], ['USART6->CR1', 0x4001140c], ['USART1->SR', 0x40011000], ['TIM2->CNT', 0x40000024],
  ['TIM5->OR', 0x40000c50], ['TIM1->BDTR', 0x40010044], ['TIM11->CCR1', 0x40014834], ['ADC1->DR', 0x4001204c],
  ['ADC->CCR', 0x40012304], ['FLASH->ACR', 0x40023c00], ['FLASH->OPTCR', 0x40023c14], ['PWR->CR', 0x40007000],
  ['I2C1->FLTR', 0x40005424], ['SPI4->CR1', 0x40013400],
];
// the data sheets' vector tables: a few interrupts' numbers, and bits RM0008 and RM0368 give
const F1_IRQS = [['TIM2_IRQn', 28], ['USART1_IRQn', 37], ['USART2_IRQn', 38], ['EXTI0_IRQn', 6], ['EXTI15_10_IRQn', 40], ['ADC1_2_IRQn', 18], ['USBWakeUp_IRQn', 42], ['SysTick_IRQn', -1], ['HardFault_IRQn', -13]];
const F4_IRQS = [['TIM2_IRQn', 28], ['USART2_IRQn', 38], ['USART6_IRQn', 71], ['EXTI15_10_IRQn', 40], ['ADC_IRQn', 18], ['TIM5_IRQn', 50], ['DMA2_Stream0_IRQn', 56], ['FPU_IRQn', 81], ['SPI4_IRQn', 84], ['PendSV_IRQn', -2]];
const F1_BITS = [['RCC_APB2ENR_IOPCEN', 1 << 4], ['RCC_APB1ENR_USART2EN', 1 << 17], ['GPIO_CRH_MODE13_1', 2 << 20], ['GPIO_CRH_CNF13', 3 << 22],
  ['GPIO_CRL_CNF2_1', 2 << 10], ['USART_SR_TXE', 0x80], ['USART_CR1_UE', 1 << 13], ['TIM_CCMR1_OC1M_PWM1', 0x60], ['RCC_CFGR_PPRE1_DIV2', 0x400],
  ['RCC_CFGR_PLLMULL9', 0x1c0000], ['ADC_CR2_SWSTART', 1 << 22], ['GPIO_BSRR_BR13', 1 << 29]];
const F4_BITS = [['RCC_AHB1ENR_GPIOAEN', 1], ['RCC_APB2ENR_SYSCFGEN', 1 << 14], ['RCC_APB1ENR_USART2EN', 1 << 17], ['GPIO_MODER_MODER5_0', 1 << 10],
  ['GPIO_PUPDR_PUPD13_1', 2 << 26], ['USART_CR1_OVER8', 1 << 15], ['TIM_CCMR2_OC4M_PWM1', 0x6000], ['RCC_CFGR_PPRE1_DIV2', 0x1000],
  ['ADC_CR2_SWSTART', 1 << 30], ['FLASH_ACR_LATENCY_2WS', 2], ['GPIO_BSRR_BR5', 1 << 21]];

const table = (regs, irqs, bitList) => `#include "stm32.h"
__attribute__((used, retain)) const uint32_t addrs[] = { ${A(regs)} };
__attribute__((used, retain)) const int irqs[] = { ${irqs.map(([n]) => n).join(', ')} };
__attribute__((used, retain)) const uint32_t bitv[] = { ${bitList.map(([n]) => n).join(', ')} };
__attribute__((used, retain)) const uint32_t sizes[] = { sizeof(SCB_Type), sizeof(NVIC_Type) };
int main(void) { return 0; }
`;

for (const [part, regs, irqs, bitList] of [['stm32f103c8', F1_REGS, F1_IRQS, F1_BITS], ['stm32f401re', F4_REGS, F4_IRQS, F4_BITS]]) {
  test(`#6647 the ${part}'s header: each register's address, the interrupts' numbers and the bits as the reference manual's`, async () => {
    const all = [...CORE_REGS, ...regs];
    const r = await buildClang(part, { 'node/main.c': table(all, irqs, bitList) });
    assert.deepEqual([r.errors, r.warnings], [[], []]);
    const mcu = boot(r.elf, part);
    const word = (sym, i) => mcu.bus.read(mcu.sym(sym) + 4 * i, 4);
    const got = all.map(([e], i) => [e, word('addrs', i)]);
    assert.deepEqual(got, all.map(([e, a]) => [e, a]));
    assert.deepEqual(irqs.map(([n], i) => [n, word('irqs', i) | 0]), irqs);
    assert.deepEqual(bitList.map(([n], i) => [n, word('bitv', i)]), bitList.map(([n, v]) => [n, v >>> 0]));
    assert.deepEqual([word('sizes', 0), word('sizes', 1)], [0x8c, 0xe04]);
  });
}

test('#6647 the parts: their vector names (43 and 85 positions, the F401\'s reserved ones null), cores, targets, memories', () => {
  assert.deepEqual([IRQ_F1.length, IRQ_F4.length], [43, 85]);
  assert.deepEqual([19, 20, 21, 22, 39, 43, 48, 52, 61, 74, 82, 83].map((i) => IRQ_F4[i]), Array(12).fill(null));
  assert.deepEqual(Object.entries(STM32_PARTS).map(([id, p]) => [id, p.core, p.target, p.flash, p.sram, p.hz]), [
    ['stm32f103c8', 'cortex-m3', 'thumbv7m-none-eabi', 65536, 20480, 8000000],
    ['stm32f401re', 'cortex-m4', 'thumbv7em-none-eabi', 524288, 98304, 16000000],
    ['stm32f411ce', 'cortex-m4', 'thumbv7em-none-eabi', 524288, 131072, 16000000],
    ['stm32f446re', 'cortex-m4', 'thumbv7em-none-eabi', 524288, 131072, 16000000]]);
  assert.equal(stm32Part('STM32F401RE'), STM32_PARTS.stm32f401re);
  assert.equal(stm32Part('stm32f407vg'), null);
});

const BLINKY_F1 = `#include "stm32.h"
volatile uint32_t ticks;            /* .bss */
uint32_t seed = 0x12345678;         /* .data */
long long big = 9876543210123LL;    /* .data, 8 bytes */
void SysTick_Handler(void) { ticks++; }
void halt(void) { __BKPT(); }
int main(void) {
  RCC->APB2ENR |= RCC_APB2ENR_IOPCEN;
  GPIOC->CRH = (GPIOC->CRH & ~(GPIO_CRH_MODE13 | GPIO_CRH_CNF13)) | GPIO_CRH_MODE13_1;
  SysTick_Config(SystemCoreClock / 1000);
  while (ticks < 5) __WFI();
  GPIOC->BSRR = GPIO_BSRR_BR13;
  halt();
  return (int) (big / seed);
}
`;

test('#6647 a blinky built by clang for the Blue Pill and run: .data copied from the flash, .bss zeroed, SysTick_Handler in its vector, its registers written', async () => {
  const r = await buildClang('stm32f103c8', { 'node/main.c': BLINKY_F1 });
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  const mcu = boot(r.elf, 'stm32f103c8');
  // the vector table: the stack's top, Reset_Handler, the program's SysTick_Handler at 15, Default_Handler where none
  const vec = (n) => mcu.bus.read(0x08000000 + 4 * n, 4);
  assert.equal(vec(0), 0x20005000);
  assert.equal(vec(1), mcu.sym('Reset_Handler'));
  assert.equal(vec(15), mcu.sym('SysTick_Handler'));
  assert.deepEqual([2, 3, 11, 14, 16 + 28, 16 + 42].map(vec), Array(6).fill(mcu.sym('Default_Handler')));
  assert.deepEqual([7, 8, 9, 10, 13].map(vec), [0, 0, 0, 0, 0]);
  mcu.cpu.run(100000);
  assert.equal(mcu.cpu.halted?.reason, 'breakpoint');
  assert.equal(mcu.bus.read(mcu.sym('ticks'), 4), 5);
  assert.equal(mcu.bus.read(mcu.sym('seed'), 4), 0x12345678);
  assert.equal(mcu.per(0x40021018) & 0x10, 0x10, 'RCC->APB2ENR: IOPCEN');
  assert.equal(mcu.per(0x40011004), 0x00200000, 'GPIOC->CRH: PC13 an output at 2 MHz, push-pull (the rest 0: plain memory)');
  assert.equal(mcu.per(0x40011010), 1 << 29, 'GPIOC->BSRR: BR13');
  assert.equal(mcu.bus.read(0xe000e014, 4), 7999, 'SysTick\'s reload: 8 MHz / 1000 - 1');
  assert.deepEqual(mcu.cpu.log, []);
  assert.equal(mcu.image.sram, 20, '.data 16 bytes (seed, then big aligned to 8), .bss 4');
});

test('#6647 a blinky built by clang for the Nucleo-F401RE and run: LD2 (PA5) an output, toggled by SysTick at 16 MHz / 1000', async () => {
  const r = await buildClang('stm32f401re', { 'node/main.c': `#include "stm32.h"
volatile uint32_t ticks;
void SysTick_Handler(void) { ticks++; GPIOA->ODR ^= GPIO_ODR_OD5; }
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  GPIOA->MODER = (GPIOA->MODER & ~GPIO_MODER_MODER5) | GPIO_MODER_MODER5_0;
  SysTick_Config(SystemCoreClock / 1000);
  while (ticks < 3) __WFI();
  __BKPT();
  return 0;
}
` });
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  const mcu = boot(r.elf, 'stm32f401re');
  mcu.cpu.run(200000);
  assert.equal(mcu.cpu.halted?.reason, 'breakpoint');
  assert.deepEqual([mcu.per(0x40023830), mcu.per(0x40020000), mcu.per(0x40020014)], [1, 1 << 10, 1 << 5], 'GPIOAEN; PA5 an output; toggled 3 times');
  assert.equal(mcu.bus.read(0xe000e014, 4), 15999);
  assert.equal(mcu.bus.read(0x08000000 + 4 * (16 + 81), 4), mcu.sym('Default_Handler'), 'FPU_IRQHandler: the default');
  assert.equal(mcu.bus.read(0x08000000 + 4 * (16 + 19), 4), 0, 'a reserved position');
});

const DIVIDE = `#include <stdint.h>
__attribute__((used, retain)) void halt(void) { __asm volatile ("bkpt #0"); }
__attribute__((used, retain)) uint64_t udiv(uint64_t a, uint64_t b) { return a / b; }
__attribute__((used, retain)) uint64_t umod(uint64_t a, uint64_t b) { return a % b; }
__attribute__((used, retain)) int64_t sdiv(int64_t a, int64_t b) { return a / b; }
__attribute__((used, retain)) int64_t smod(int64_t a, int64_t b) { return a % b; }
int main(void) { return 0; }
`;

test('#6647 #7037 the browser\'s C library: compiler-rt\'s __aeabi_uldivmod and __aeabi_ldivmod against BigInt\'s division, on both cores', async () => {
  const V = [1n, 3n, 7n, 10n, 0xffffffffn, 0x100000000n, 0x123456789abcdefn, 0x7fffffffffffffffn, 0xfffffffffffffffen, 0xffffffffffffffffn];
  for (const part of ['stm32f103c8', 'stm32f401re']) {
    const r = await buildClang(part, { 'node/main.c': DIVIDE });
    assert.deepEqual([r.errors, r.warnings], [[], []]);
    const mcu = boot(r.elf, part);
    const words = (x) => [Number(x & 0xffffffffn), Number((x >> 32n) & 0xffffffffn)];
    const call = (f, a, b) => { const c = callIn(mcu, f, [...words(a), ...words(b)]); return BigInt(c.r[0]) | (BigInt(c.r[1]) << 32n); };
    for (const a of [0n, ...V]) for (const b of V) {
      assert.equal(call('udiv', a, b), a / b, `${part} ${a} / ${b}`);
      assert.equal(call('umod', a, b), a % b);
      const sa = BigInt.asIntN(64, a), sb = BigInt.asIntN(64, b);
      if (sa === -(2n ** 63n) && sb === -1n) continue;
      assert.equal(BigInt.asIntN(64, call('sdiv', a, b)), sa / sb, `${part} ${sa} / ${sb}`);
      assert.equal(BigInt.asIntN(64, call('smod', a, b)), sa % sb);
    }
  }
});

const LIBC = `#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
__attribute__((used, retain)) void halt(void) { __asm volatile ("bkpt #0"); }
typedef union { float f; uint32_t u; } F;
typedef union { double d; uint64_t u; } D;
__attribute__((used, retain)) uint32_t fsqrt(uint32_t a) { F x = { .u = a }; x.f = sqrtf(x.f); return x.u; }
__attribute__((used, retain)) uint32_t fmuldiv(uint32_t a, uint32_t b) { F x = { .u = a }, y = { .u = b }; x.f = x.f * y.f / (y.f + 1.0f); return x.u; }
__attribute__((used, retain)) uint64_t dexp(uint64_t a) { D x = { .u = a }; x.d = exp(x.d); return x.u; }
__attribute__((used, retain)) uint64_t dsin(uint64_t a) { D x = { .u = a }; x.d = sin(x.d); return x.u; }
__attribute__((used, retain)) int32_t ftoi(uint32_t a) { F x = { .u = a }; return (int32_t) x.f; }
char buf[64];
__attribute__((used, retain)) int fmt(int a, uint32_t b) { F x = { .u = b }; return snprintf(buf, sizeof buf, "%d %08x %.3f %lld|", a, (unsigned) a, (double) x.f, (long long) a * 1000000000LL); }
__attribute__((used, retain)) int say(int a) { return printf("hi %d\\n", a); }
int main(void) { halt(); return 0; }
`;

test('#7037 the browser\'s C library: picolibc\'s floating point and <math.h> against JavaScript\'s, snprintf; printf links and writes nothing (as gcc\'s nosys), on both cores', async () => {
  const fbits = (v) => new Uint32Array(new Float32Array([v]).buffer)[0];
  const fval = (u) => new Float32Array(new Uint32Array([u]).buffer)[0];
  const dwords = (v) => [...new Uint32Array(new Float64Array([v]).buffer)];
  const dval = (lo, hi) => new Float64Array(new Uint32Array([lo, hi]).buffer)[0];
  for (const part of ['stm32f103c8', 'stm32f401re']) {
    const r = await buildClang(part, { 'node/main.c': LIBC });
    assert.deepEqual([r.errors, r.warnings], [[], []]);
    const mcu = boot(r.elf, part);
    // (from its reset: .data copied, the streams Silinx's stdio sets up)
    mcu.cpu.run(1e6);
    assert.equal(mcu.cpu.halted?.reason, 'breakpoint');
    const f = (name, ...a) => callIn(mcu, name, a).r[0] >>> 0;
    const d = (name, v) => { const c = callIn(mcu, name, dwords(v)); return dval(c.r[0] >>> 0, c.r[1] >>> 0); };
    // (IEEE's correctly rounded operations: the same bits as JavaScript's)
    for (const v of [0, 1, 2, 0.25, 3.14159, 1e-30, 123456.789, 1e30]) {
      assert.equal(f('fsqrt', fbits(v)), fbits(Math.sqrt(Math.fround(v))), `${part} sqrtf(${v})`);
      const [x, y] = [Math.fround(v), Math.fround(v / 3 + 0.5)];
      assert.equal(f('fmuldiv', fbits(x), fbits(y)), fbits(Math.fround(Math.fround(x * y) / Math.fround(y + 1))), `${part} ${x} * ${y} / (${y} + 1)`);
    }
    assert.ok(Number.isNaN(fval(f('fsqrt', fbits(-1)))), 'sqrtf(-1): NaN');
    assert.deepEqual([-2.75, 1e9, -0.5].map((v) => f('ftoi', fbits(v)) | 0), [-2, 1000000000, 0]);
    // (exp and sin: within an ulp or two of JavaScript's)
    for (const v of [0, 1, -1, 0.5, 2.302585092994046, 10, -20]) {
      assert.ok(Math.abs(d('dexp', v) - Math.exp(v)) <= 4 * Number.EPSILON * Math.exp(v), `${part} exp(${v}): ${d('dexp', v)}`);
      assert.ok(Math.abs(d('dsin', v) - Math.sin(v)) <= 4 * Number.EPSILON, `${part} sin(${v}): ${d('dsin', v)}`);
    }
    const n = f('fmt', -42 >>> 0, fbits(3.14159));
    const text = String.fromCharCode(...Array.from({ length: n }, (_, i) => mcu.bus.read(mcu.sym('buf') + i, 1)));
    assert.equal(text, '-42 ffffffd6 3.142 -42000000000|', part);
    assert.equal(f('say', 42), 6, 'printf: its count, its characters nowhere');
  }
});

test('#6647 the program\'s files: its C, headers, assembly and linker script under its folder; a startup or a linker script of its own; its refusals', () => {
  const p = stm32Program('stm32f401re', ['n/main.c', 'n/lib/uart.c', 'n/lib/uart.h', 'n/notes.txt', 'other/x.c'], { dir: 'n', name: 'n' });
  assert.deepEqual([p.sources, p.units, p.startup, p.script, p.elf], [['n/lib/uart.c', 'n/lib/uart.h', 'n/main.c'], ['n/lib/uart.c', 'n/main.c'], null, null, 'out/n.elf']);
  const own = stm32Program('stm32f103c8', ['n/main.c', 'n/startup_stm32f103.s', 'n/my.ld'], { dir: 'n', name: 'n' });
  assert.deepEqual([own.startup, own.script], ['n/startup_stm32f103.s', 'n/my.ld']);
  assert.deepEqual(Object.keys(stm32SilinxFiles('stm32f103c8', { startup: true, script: true })), ['cortex_m.h', 'stm32f1.h', 'stm32.h', 'system.c']);
  assert.deepEqual(stm32Program('stm32f103c8', ['n/a.h'], { dir: 'n', name: 'blue' }), { error: 'blue: no C in n (its main.c)' });
  assert.deepEqual(stm32Program('stm32f103c8', ['n/a.c', 'n/a.ld', 'n/b.ld'], { dir: 'n', name: 'blue' }), { error: 'blue: two linker scripts (n/a.ld, n/b.ld): one, or none for Silinx\'s' });
  assert.deepEqual(stm32Program('stm32f407vg', ['a.c']), { error: 'stm32f407vg: not an STM32 part of Silinx\'s (the STM32F103C8, the STM32F401RE, the STM32F411CE, the STM32F446RE)' });
  // gcc's command: the core's options, newlib-nano with no system calls, Silinx's startup and system.c first
  assert.deepEqual(stm32GccCommand({ gcc: '/opt/arm/bin/arm-none-eabi-gcc', prog: p }), ['/opt/arm/bin/arm-none-eabi-gcc', [
    '-mcpu=cortex-m4', '-mthumb', '-mfloat-abi=soft', '-O2', '-g', '-Wall', '-ffreestanding', '-ffunction-sections', '-fdata-sections',
    '-Isilinx', '-Isrc', '-nostartfiles', '--specs=nano.specs', '--specs=nosys.specs', '-Wl,--gc-sections', '-T', 'silinx/stm32.ld',
    'silinx/startup.c', 'silinx/system.c', 'src/lib/uart.c', 'src/main.c', '-o', 'out/n.elf', '-Wl,-Map=out/n.map']]);
  assert.deepEqual(stm32ClangSteps(own).map((s) => s.args.at(-1)), ['out/obj/silinx_system.c.o', 'out/obj/src_main.c.o', 'out/obj/src_startup_stm32f103.s.o', 'out/obj/silinx_stdio.c.o', 'out/n.map'.replace(/^/, '-Map=')]);
  assert.equal(stm32ClangSteps(own)[0].args[0], '--target=thumbv7m-none-eabi');
  assert.deepEqual(stm32ClangSteps(own).at(-1).args.slice(0, 3), ['-T', 'src/my.ld', '--gc-sections']);
});

test('#6647 the startup and the linker script: their handlers by CMSIS\'s names, the memories by the part', () => {
  const s = stm32Startup('stm32f401re');
  assert.match(s, /^void USART6_IRQHandler\(void\) __attribute__\(\(weak, alias\("Default_Handler"\)\)\);$/m);
  assert.equal((s.match(/^ {2}0,$/gm) || []).length, 5 + 29, 'the core\'s 5 reserved positions and the F401\'s 29 reserved interrupts');
  assert.match(stm32Startup('stm32f103c8'), /^void DebugMon_Handler\(void\) __attribute__\(\(weak, alias\("Default_Handler"\)\)\);$/m);
  const ld = stm32LinkerScript('stm32f103c8');
  assert.match(ld, /FLASH \(rx\) : ORIGIN = 0x08000000, LENGTH = 64K\n {2}RAM \(rwx\) {2}: ORIGIN = 0x20000000, LENGTH = 20K/);
  assert.match(ld, new RegExp(`\\. = \\. \\+ 0x0000${STACK.toString(16).toUpperCase().padStart(4, '0')};`));
});

const MESSAGES = {
  'node/main.c': `#include "stm32.h"
#include "util.h"
int main(void) {
  int unused;
  return twice(3);
}
`,
  'node/util.h': 'int twice(int x);\n',
};

test('#6647 the compiler\'s messages by the project\'s file and line: an error, a warning, an undefined function', async () => {
  const warn = await buildClang('stm32f103c8', { ...MESSAGES, 'node/util.c': 'int twice(int x) { return 2 * x; }\n' });
  assert.deepEqual(warn.errors, []);
  assert.deepEqual(warn.warnings, ['WARNING: node/main.c:4:7: unused variable \'unused\' [-Wunused-variable]']);
  const undef = await buildClang('stm32f103c8', MESSAGES);
  assert.deepEqual(undef.errors, ['ERROR: node/main.c:5: undefined reference to `twice\'']);
  const err = await buildClang('stm32f401re', { 'node/main.c': '#include "stm32.h"\nint main(void) {\n  GPIOA->MODR = 1;\n}\n' });
  assert.deepEqual(err.errors, ['ERROR: node/main.c:3:10: no member named \'MODR\' in \'GPIO_TypeDef\'']);
  assert.equal(err.elf, null);
});

test('#6647 the flash and the SRAM overflowed: said as such; floating point in the browser\'s build linked (#7037)', async () => {
  const flash = await buildClang('stm32f103c8', { 'node/main.c': '__attribute__((used, retain)) const char big[70000] = { 1 };\nint main(void) { return 0; }\n' });
  assert.equal(flash.errors.length, 1);
  assert.match(flash.errors[0], /^ERROR: the program does not fit in the STM32F103C8's 64 KB of flash: \d+ bytes too many$/);
  const sram = await buildClang('stm32f103c8', { 'node/main.c': 'char buf[20000];\nint main(void) { buf[1] = 1; return buf[2]; }\n' });
  assert.deepEqual(sram.errors, [`ERROR: the program's data does not fit in the STM32F103C8's 20 KB of SRAM (the stack's 1 KB kept): ${20000 + STACK - 20480} bytes too many`]);
  const float = await buildClang('stm32f401re', { 'node/main.c': 'volatile float x = 1.5f;\nint main(void) { return (int) (x * 3.0f); }\n' });
  assert.deepEqual([float.errors, float.warnings], [[], []]);
  assert.ok(float.elf instanceof Uint8Array);
  // GNU ld's overflow, as gcc's link says it
  assert.deepEqual(stm32Messages('/usr/bin/ld: out/n.elf section `.text\' will not fit in region `FLASH\'\n/usr/bin/ld: region `FLASH\' overflowed by 1200 bytes\ncollect2: error: ld returned 1 exit status', () => null, 'stm32f401re').errors,
    ['ERROR: collect2: error: ld returned 1 exit status', 'ERROR: the program does not fit in the STM32F401RE\'s 512 KB of flash: 1200 bytes too many']);
});

test('#9232 a region of a part\'s own linker script overflowed: by the name the part gives it, once; one it does not name, as the linker says it', () => {
  const part = { name: 'ESP32-C3', regions: { SRAM: 'the ESP32-C3\'s 384 KB of SRAM' } };
  const lld = (region, n) => `section '.text' will not fit in region '${region}': overflowed by ${n} bytes`;
  assert.deepEqual(stm32Messages(`${lld('SRAM', 100)}\n${lld('SRAM', 164)}`, () => null, part), { errors: ['ERROR: the program does not fit in the ESP32-C3\'s 384 KB of SRAM: 100 bytes too many'], warnings: [] });
  const said = (p, region) => stm32Messages(lld(region, 8), () => null, p);
  assert.deepEqual(said(part, 'OTHER'), said('stm32f401re', 'OTHER'));
  assert.deepEqual(said('stm32f401re', 'SRAM').errors.filter(e => /too many/.test(e)), []);
});
