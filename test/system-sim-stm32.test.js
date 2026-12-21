// A System's STM32 node (#6647, phase 3; core/bench-sim-stm32.js, packages/silinx-cortexm/src/stm32-node.js): the
// node contract met (its ports, the part's pins at 3.3 V; its fidelity notes), a firmware built by clang
// (core/stm32-compile.js, as the browser builds it) run by the contract's run(t1, inputEvents) as the scheduler runs it:
// the Nucleo's LD2 (PA5) blinking from SysTick each millisecond, its B1 (PC13) pressed by an input event at its time
// switching it to 4 ms, the pins' changes at their times; its state saved and restored (the same inputs, the same
// outputs); the same program as an ELF, an Intel HEX and a binary; its messages with their times and kinds (a fault, a
// lockup, a peripheral not modelled, a firmware not read).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contractProblems, fidelityProblem } from '../core/bench-contract.js';
import { stm32Contract, stm32Image, Stm32Board, STM32_FIDELITY } from '../core/bench-sim-stm32.js';
import { PART_PINS } from '../packages/silinx-cortexm/src/index.js';
import { buildClang } from './stm32-lib.mjs';

const NUCLEO = { part: 'stm32f401re', hse: { hz: 8e6, bypassOnly: true } };
const BLINK = `#include "stm32.h"
volatile uint32_t ms, every = 1;
void SysTick_Handler(void) { if (++ms % every == 0) GPIOA->ODR ^= GPIO_ODR_OD5; }
void EXTI15_10_IRQHandler(void) { EXTI->PR = EXTI_PR_PR13; every = every == 1 ? 4 : 1; }
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;
  RCC->APB2ENR |= RCC_APB2ENR_SYSCFGEN;
  GPIOA->MODER = (GPIOA->MODER & ~GPIO_MODER_MODER5) | GPIO_MODER_MODER5_0;
  SYSCFG->EXTICR[3] = (SYSCFG->EXTICR[3] & ~(0xFUL << 4)) | (2UL << 4);
  EXTI->IMR |= EXTI_IMR_MR13;
  EXTI->FTSR |= EXTI_FTSR_TR13;
  NVIC_EnableIRQ(EXTI15_10_IRQn);
  SysTick_Config(SystemCoreClock / 1000);
  for (;;) __WFI();
}
`;

async function firmware(c, part = 'stm32f401re') {
  const r = await buildClang(part, { 'n/main.c': c }, { dir: 'n', name: 'n' });
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  return { name: 'n/out/n.elf', data: r.elf };
}
const ms = (t) => Math.round(t / 1e9 * 1000) / 1000;

test('#6647 the STM32 node meets the node contract: its ports the part\'s pins at 3.3 V, its fidelity notes', async () => {
  const node = stm32Contract({ ...NUCLEO, firmware: await firmware(BLINK) });
  assert.deepEqual(contractProblems(node), []);
  assert.equal(fidelityProblem(STM32_FIDELITY), null);
  const pins = node.ports.filter((p) => p.kind === 'pin');
  assert.deepEqual(pins.map((p) => p.name).sort(), [...PART_PINS.stm32f401re].sort());
  assert.ok(pins.every((p) => p.volts === 3.3 && p.dir === 'inout'), JSON.stringify(pins[0]));
  // (its ADC's voltage pins, ADC1's channels 0..15, #9268: analog inputs)
  assert.deepEqual(node.ports.filter((p) => p.kind === 'analog').map((p) => [p.name, p.dir]), ['PA0', 'PA1', 'PA2', 'PA3', 'PA4', 'PA5', 'PA6', 'PA7', 'PB0', 'PB1', 'PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5'].map((p) => [`~${p}`, 'in']));
  assert.equal(PART_PINS.stm32f103c8.length, 37);
  assert.equal(PART_PINS.stm32f401re.length, 51);
});

test('#6647 run(t1, inputEvents): LD2 blinking every millisecond, B1 pressed at 5.5 ms switching it to every 4 ms; saved and restored', async () => {
  const node = stm32Contract({ ...NUCLEO, firmware: await firmware(BLINK) });
  const pc13 = [{ pin: 'PC13', t: 0, value: 1 }];
  const a = node.run(5.5e9, pc13);
  const edges = (outs) => outs.filter((o) => o.pin === 'PA5').map((o) => [o.t, o.value]);
  const first = edges(a.outputs);
  // (PA5 an output at 0, then SysTick's toggles from its start, a few µs after the reset, a millisecond apart)
  const start = first[1][0] - 1e9;
  assert.ok(start > 0 && start < 2e7, `${start}`);
  assert.ok(first[0][0] < start && first[0][1] === 0, 'PA5 made an output, low');
  assert.deepEqual(first.slice(1).map(([t, v]) => [ms(t - start), v]), [[1, 1], [2, 0], [3, 1], [4, 0], [5, 1]]);
  assert.ok(a.t >= 5.5e9);
  const saved = node.save();
  const b = node.run(20e9, [{ pin: 'PC13', t: 5.5e9, value: 0 }, { pin: 'PC13', t: 5.6e9, value: 1 }]);
  assert.deepEqual(edges(b.outputs).map(([t, v]) => [ms(t - start), v]), [[8, 0], [12, 1], [16, 0]], 'from the press on, every 4 ms');
  node.restore(saved);
  const again = node.run(20e9, [{ pin: 'PC13', t: 5.5e9, value: 0 }, { pin: 'PC13', t: 5.6e9, value: 1 }]);
  assert.deepEqual(again.outputs, b.outputs, 'deterministic');
  assert.equal(node.value('PA5'), 0);
  assert.deepEqual(node.messages(), []);
});

test('#6647 the firmware as an ELF, an Intel HEX or a binary: the same image; one of none of them refused, said', async () => {
  const fw = await firmware(BLINK);
  const elf = stm32Image(fw);
  // (the HEX and the binary written here from the ELF's segments)
  const end = Math.max(...elf.segments.map((s) => s.address + s.bytes.length)), bin = new Uint8Array(end - 0x08000000).fill(0xff);
  for (const s of elf.segments) bin.set(s.bytes, s.address - 0x08000000);
  const lines = [':020000040800F2'];
  for (let i = 0; i < bin.length; i += 16) {
    const chunk = [...bin.subarray(i, i + 16)], rec = [chunk.length, (i >> 8) & 0xff, i & 0xff, 0, ...chunk];
    lines.push(`:${[...rec, (-rec.reduce((x, y) => x + y, 0)) & 0xff].map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join('')}`);
  }
  lines.push(':00000001FF');
  const run = (firm) => stm32Contract({ ...NUCLEO, firmware: firm }).run(3.5e9, [{ pin: 'PC13', t: 0, value: 1 }]).outputs;
  const want = run(fw);
  assert.deepEqual(run({ name: 'n.bin', data: bin }), want);
  assert.deepEqual(run({ name: 'n.hex', data: lines.join('\n') }), want);
  const none = new Stm32Board({ ...NUCLEO, firmware: { name: 'n/main.c', data: 'int main;' } });
  assert.equal(none.finished, 'error');
  assert.deepEqual(none.messages(), [{ kind: 'error', time: 0, text: 'its firmware n/main.c: n/main.c is not an .elf, a .hex or a .bin' }]);
  assert.deepEqual(none.run(1e9).outputs, []);
});

test('#6647 its messages at their times: a peripheral not modelled (a warning), a fault and its lockup (errors); the node\'s time goes on', async () => {
  const fw = await firmware(`#include "stm32.h"
int main(void) {
  for (volatile int i = 0; i < 1000; i++) { }
  RCC->APB1ENR |= RCC_APB1ENR_SPI2EN;
  SPI2->CR1 = 1;
  __asm volatile ("udf #3");
  return 0;
}
void HardFault_Handler(void) { __asm volatile ("udf #4"); }
`.replace('RCC_APB1ENR_SPI2EN', '(1UL << 14)'));
  const node = stm32Contract({ ...NUCLEO, firmware: fw });
  const r = node.run(1e9);
  assert.ok(r.t >= 1e9, 'the time goes on after the lockup');
  const m = node.messages();
  assert.deepEqual(m.map((x) => [x.kind, x.text.replace(/0x0800[0-9A-F]{4}/g, 'PC')]), [
    ['warning', 'SPI2 is not modelled yet: its registers read 0 and ignore writes (at 0x40003800)'],
    ['error', 'UsageFault at PC: undefined instruction 0xDE03'],
    ['error', 'UsageFault at PC: undefined instruction 0xDE04'],
    ['error', 'lockup: a fault where a HardFault cannot be taken (undefined instruction 0xDE04)'],
  ]);
  assert.ok(m[0].time > 1e8 && m[0].time < 1e9 && m[1].time >= m[0].time, m.map((x) => x.time).join());
  assert.equal(node.run(2e9).t >= 2e9, true);
});

test('#6647 the Blue Pill\'s node: USART1\'s TX (PA9) among its outputs; its registers', async () => {
  const fw = await firmware(`#include "stm32.h"
int main(void) {
  RCC->APB2ENR |= RCC_APB2ENR_IOPAEN | RCC_APB2ENR_USART1EN;
  GPIOA->CRH = (GPIOA->CRH & ~(GPIO_CRH_MODE9 | GPIO_CRH_CNF9)) | GPIO_CRH_MODE9_1 | GPIO_CRH_CNF9_1;
  USART1->BRR = 8000000 / 115200;
  USART1->CR1 = USART_CR1_UE | USART_CR1_TE;
  USART1->DR = 0x55;
  for (;;) __WFI();
}
`, 'stm32f103c8');
  const board = new Stm32Board({ part: 'stm32f103c8', hse: { hz: 8e6 }, firmware: fw });
  const { outputs } = board.run(1e9);
  const pa9 = outputs.filter((o) => o.pin === 'PA9').map((o) => o.value);
  assert.deepEqual(pa9, [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1], 'idle, the start bit, 0x55\'s bits alternating, the stop bit');
  const regs = board.registers();
  assert.deepEqual(Object.keys(regs), ['R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10', 'R11', 'R12', 'SP', 'LR', 'PC', 'xPSR']);
  assert.equal(regs.SP & 0xfff00000, 0x20000000);
});

// (#6647's phase 6) a circuit sends a pin's net's level back to the part that drives it, a few microseconds later (an
// LCD's E or data lines, driven and pulsed by the part): its own drive heard back is no short circuit, even when the part
// has changed the pin since; a level the part never drove of late, while it drives the other, still is one
test('#6647 regression: the part\'s own drive heard back late is no short circuit; another level from outside still is', async () => {
  const fw = await firmware(`#include "stm32.h"
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOBEN;
  GPIOB->MODER |= GPIO_MODER_MODER1_0;
  for (;;) { GPIOB->BSRR = GPIO_BSRR_BS1; for (volatile int i = 0; i < 20; i++) { } GPIOB->BSRR = GPIO_BSRR_BR1; for (volatile int i = 0; i < 20; i++) { } }
}
`);
  const echoed = stm32Contract({ ...NUCLEO, firmware: fw });
  // (each of PB1's changes sent back 2 µs later, as the System's circuit does)
  let queue = [], t = 0, n = 0;
  const said = [];
  for (let k = 0; k < 200; k++) {
    const from = Math.max(t, echoed.now ?? t), t1 = t + 1e6, now = queue.filter((e) => e.t <= t1).map((e) => ({ ...e, t: Math.max(e.t, from) }));
    queue = queue.filter((e) => e.t > t1);
    const r = echoed.run((t = t1), now);
    for (const o of r.outputs.filter((x) => x.pin === 'PB1')) { queue.push({ pin: 'PB1', t: o.t + 2e6, value: o.value }); n++; }
    said.push(...echoed.messages().map((m) => m.text));
  }
  assert.ok(n > 10, `PB1 pulsed (${n} changes)`);
  assert.deepEqual(said, [], 'no short circuit: its own drive heard back');
  // (the outside at 0 while the part drives 1 and has driven only 1 of late: a short, said)
  const fixed = stm32Contract({ ...NUCLEO, firmware: await firmware(`#include "stm32.h"
int main(void) { RCC->AHB1ENR |= RCC_AHB1ENR_GPIOBEN; GPIOB->MODER |= GPIO_MODER_MODER1_0; GPIOB->BSRR = GPIO_BSRR_BS1; for (;;) { } }
`) });
  fixed.run(200e6, [{ pin: 'PB1', t: 100e6, value: 0 }]);
  assert.deepEqual(fixed.messages().map((m) => m.text), ['PB1 driven to 1 by the part and to 0 from outside: a short circuit on the board']);
});

// a busy wait on SysTick's millisecond toggling LD2, TIM2's PWM on PA0 (10 kHz, a quarter high), a byte a millisecond on
// USART2's TX (PA2): its peripherals told lazily (#7099)
const BUSY = `#include "stm32.h"
volatile uint32_t ms;
void SysTick_Handler(void) { ms++; }
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  RCC->APB1ENR |= RCC_APB1ENR_TIM2EN | RCC_APB1ENR_USART2EN;
  GPIOA->MODER = (GPIOA->MODER & ~0xC33UL) | 0x422UL;
  GPIOA->AFR[0] = (GPIOA->AFR[0] & ~0xF0FUL) | 0x701UL;
  TIM2->PSC = 15; TIM2->ARR = 99; TIM2->CCR1 = 25; TIM2->CCMR1 = 6 << 4; TIM2->CCER = 1; TIM2->CR1 = 1;
  USART2->BRR = 16000000 / 115200; USART2->CR1 = USART_CR1_UE | USART_CR1_TE;
  SysTick_Config(SystemCoreClock / 1000);
  for (;;) {
    uint32_t t = ms;
    while (ms == t) {}
    GPIOA->ODR ^= 1UL << 5;
    while (!(USART2->SR & USART_SR_TXE)) {}
    USART2->DR = 'A' + t % 26;
  }
}
`;

test('#7183 a run in fine slices (1 µs, a link\'s quantum) costs no more than one run: its peripherals told only when an event of theirs is due, the same outputs', async () => {
  const fw = await firmware(BUSY);
  // (5 ms in slices of `slice` ps: its outputs, and how often its peripherals were told)
  const run = (slice) => {
    const node = stm32Contract({ ...NUCLEO, firmware: fw });
    node.run(0);
    const soc = node.engine.node.soc, tick = soc.tick.bind(soc);
    let told = 0;
    soc.tick = (c) => { told++; tick(c); };
    const outputs = [];
    for (let t = slice; ; t += slice) { outputs.push(...node.run(Math.min(t, 5e9)).outputs); if (t >= 5e9) break; }
    return { outputs, told };
  };
  const one = run(5e9), fine = run(1e6), odd = run(37e6);
  const count = (o) => o.reduce((a, e) => ({ ...a, [e.pin]: (a[e.pin] ?? 0) + 1 }), {});
  assert.deepEqual(count(one.outputs), { PA0: 102, PA2: 25, PA5: 5 });
  assert.deepEqual(fine.outputs, one.outputs);
  assert.deepEqual(odd.outputs, one.outputs);
  // (told at each of the 5000 slices before, #7183: 10283 times)
  assert.deepEqual([fine.told, odd.told], [one.told, one.told]);
  assert.ok(one.told < 400, String(one.told));
});

test('#9268 a voltage pin\'s events: the ADC\'s pin at its voltage from its time, its level\'s again when null', async () => {
  const node = stm32Contract({ ...NUCLEO, firmware: await firmware(BLINK) });
  const pa0 = () => node.engine.node.soc.pin('PA0').analog;
  node.run(1e9, [{ pin: '~PA0', t: 0.5e9, value: 1.65 }]);
  assert.equal(pa0(), 1.65);
  node.run(2e9, [{ pin: '~PA0', t: 1.5e9, value: null }]);
  assert.equal(pa0(), null, 'its level\'s again');
  assert.deepEqual(node.messages(), []);
});
