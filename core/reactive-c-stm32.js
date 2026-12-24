// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The synchronous reactive model's C on the STM32 boards (#7842, core/reactive-c.js; the PIC24's, core/reactive-c-pic24.js):
// a drawing in an STM32 node (the Nucleo-F401RE's STM32F401RE, the Nucleo-F446RE's STM32F446RE, the Blue Pill's STM32F103C8, the Black Pill's STM32F411CE) is a unit of its node's
// program as an Arduino's is, its HAL the part's GPIO registers by Silinx's stm32.h (CMSIS's names, as the examples' C):
// its ports' clocks on (the F4's RCC->AHB1ENR, the F1's RCC->APB2ENR), a pin an input or an output by its port's MODER
// (the F4's: 00 an input, 01 an output) or CRL / CRH (the F1's: 0x4 a floating input, 0x2 a push-pull output), read from
// IDR, written through BSRR (a bit set or reset at once). Its pins: those the node's GPIO interfaces give, else the
// board's: on the Nucleo, the inputs on B1 (PC13, 0 pressed), the outputs on LD2 (PA5, lit by a 1), then its Arduino
// header's D2-D12 and A0-A5, then its morpho connectors' other pins; on the Blue Pill (no button), the outputs on its LED
// (PC13, lit by a 0), then its pins in their order. The Blue Pill's PA15, PB3 and PB4 are its JTAG port's at the reset:
// a unit that takes one turns the JTAG port off (AFIO's MAPR, SWD kept). The node's program, the user's `<id>/main.c`,
// calls each unit's <module>_init(), then its <module>_tick() at every tick (SysTick's, say). Compiled by arm-none-eabi-gcc
// or clang (core/stm32-compile.js) and run on silinx-cortexm.
// Isomorphic ES module: no DOM and no Node APIs.
import { C_TAKEN, generateUnit } from './reactive-c.js';
import { mcuBoard } from './bench-doc.js';
import { assignBoardPins, readBits } from './reactive-c-board-pins.js';

const PIN = /^P([A-H])(\d{1,2})$/;
const pinOf = (pin) => { const m = PIN.exec(pin); return { port: m[1], bit: Number(m[2]) }; };
const NUCLEO_ARDUINO = ['PA10', 'PB3', 'PB5', 'PB4', 'PB10', 'PA8', 'PA9', 'PC7', 'PB6', 'PA7', 'PA6', 'PA0', 'PA1', 'PA4', 'PB0', 'PC1', 'PC0'];
const F1_JTAG = ['PA15', 'PB3', 'PB4'];
// the boards: their buttons, their LEDs, the pins they leave free in their order, what they put on their other pins
const BOARDS = {
  'nucleo-f401re': { buttons: ['PC13'], leds: ['PA5'], first: NUCLEO_ARDUINO, used: { PA2: 'the ST-Link\'s virtual COM port\'s TX (USART2)', PA3: 'the ST-Link\'s virtual COM port\'s RX (USART2)' } },
  'nucleo-f446re': { buttons: ['PC13'], leds: ['PA5'], first: NUCLEO_ARDUINO, used: { PA2: 'the ST-Link\'s virtual COM port\'s TX (USART2)', PA3: 'the ST-Link\'s virtual COM port\'s RX (USART2)' } },
  bluepill: { buttons: [], leds: ['PC13'], first: [], last: F1_JTAG,
    used: { PA9: 'USART1\'s TX (its bootloader\'s)', PA10: 'USART1\'s RX (its bootloader\'s)', PA11: 'the USB connector\'s D-', PA12: 'the USB connector\'s D+ (pulled up)',
      PC14: 'the 32 kHz crystal\'s', PC15: 'the 32 kHz crystal\'s' } },
  // (#10122: its KEY needs the pin's pull-up on, so it is a free pin, not a button; PB2 pulled down by the board)
  blackpill: { buttons: [], leds: ['PC13'], first: [], last: ['PA0', 'PB2'],
    used: { PA9: 'USART1\'s TX (its bootloader\'s)', PA10: 'USART1\'s RX (its bootloader\'s)', PA11: 'the USB connector\'s D-', PA12: 'the USB connector\'s D+',
      PC14: 'the 32 kHz crystal\'s', PC15: 'the 32 kHz crystal\'s' } },
};

/** The board `id`'s pins for assignBoardPins. */
function boardOf(id) {
  const b = mcuBoard(id), d = BOARDS[id];
  const all = b.pins;
  const own = new Set([...d.buttons, ...d.leds, ...d.first, ...(d.last ?? []), ...Object.keys(d.used)]);
  return {
    name: b.name, chip: b.mcu, range: `${all[0]} to ${all[all.length - 1]}`, buttons: d.buttons, leds: d.leds, used: d.used,
    free: [...d.first, ...all.filter((p) => !own.has(p)), ...(d.last ?? [])],
    pinOf: (x) => { const m = /^\s*P([A-H])(\d{1,2})\s*$/i.exec(String(x)); const p = m ? `P${m[1].toUpperCase()}${Number(m[2])}` : null; return p && all.includes(p) ? p : null; },
  };
}

/** A pin's name as the board writes it (PA5, PC13), or null when the board `board` has no such pin. */
export const stm32Pin = (name, board = 'nucleo-f401re') => boardOf(board).pinOf(name);

/** The ports' pins on the STM32 board `board`: { pins, errors, warnings } (core/reactive-c-board-pins.js assignBoardPins'). */
export const assignStm32Pins = (inputs, outputs, given = {}, board = 'nucleo-f401re') => assignBoardPins(inputs, outputs, given, boardOf(board));

// stm32.h's names a unit could clash with: its peripherals (GPIOA, RCC, TIM2, USART2…), its core's (SCB, SysTick, NVIC),
// every capitalized name with an underscore (RCC_AHB1ENR_GPIOAEN, GPIO_TypeDef, USART2_IRQn, NVIC_EnableIRQ), its own
const STM32_NAMES = ['main', 'SystemInit', 'SystemCoreClock', 'SysTick', 'SCB', 'NVIC', 'DWT', 'CoreDebug', 'IRQn', 'RCC', 'AFIO', 'EXTI', 'SYSCFG', 'FLASH', 'PWR', 'IWDG', 'ADC',
  'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'bool', 'true', 'false'];
const taken = (set) => ({ has: (c) => set.has(c) || /^(GPIO[A-H]|TIM\d+|SPI\d|USART\d|I2C\d|ADC\d|STM32\w*)$/.test(c) || /^[A-Z]\w*_\w*$/.test(c) || /^__/.test(c) });

const pins = (list) => list.map(pinOf);
const portsOf = (all) => [...new Set(pins(all).map((p) => p.port))].sort();

/** The STM32's HAL (core/reactive-c.js ARDUINO_HAL's members) on the board `board`. */
function stm32Hal(board) {
  const f1 = mcuBoard(board).chip === 'stm32f103c8';
  const bitOf = (p) => { const { port, bit } = pinOf(p); return { reg: `GPIO${port}->IDR`, port, bit }; };
  return {
    taken: taken(new Set([...C_TAKEN, ...STM32_NAMES])), api: 'Silinx\'s stm32.h', init: 'main()\'s',
    caller: (name) => `the node's main.c calls it every tick, its main() ${name}_init() first`,
    assign: (model, given) => assignStm32Pins(model.inputs, model.outputs, given, board),
    include: ['#include "stm32.h"'],
    declare: () => [],
    helpers: () => [],
    read: (i, c, name, ps) => [`  ${c} = ${readBits(ps, bitOf, 31)};   // ${ps.join(' ')}`],
    // (BSRR: its bit n sets the pin, its bit n + 16 resets it, at once)
    write: (o, c, name, ps) => ps.map((p, k) => { const { port, bit } = pinOf(p); const v = o.width === 1 ? c : `(${c} >> ${k}) & 1`; return `  GPIO${port}->BSRR = (${v}) ? (1UL << ${bit}) : (1UL << ${bit + 16});   // ${p}`; }),
    // (the ports' clocks on; the F1's JTAG port off when a pin of it is taken)
    start(all) {
      const list = Object.values(all).flat();
      if (!list.length) return [];
      const ports = portsOf(list);
      const jtag = f1 && list.some((p) => F1_JTAG.includes(p));
      return f1 ? [`  RCC->APB2ENR |= ${[...(jtag ? ['RCC_APB2ENR_AFIOEN'] : []), ...ports.map((p) => `RCC_APB2ENR_IOP${p}EN`)].join(' | ')};   // the ports' clocks`,
        ...(jtag ? ['  AFIO->MAPR = (AFIO->MAPR & ~(7UL << 24)) | AFIO_MAPR_SWJ_CFG_JTAGDISABLE;   // the JTAG port off (SWD kept): PA15, PB3, PB4 free'] : [])]
        : [`  RCC->AHB1ENR |= ${ports.map((p) => `RCC_AHB1ENR_GPIO${p}EN`).join(' | ')};   // the ports' clocks`];
    },
    mode: (p, out, name, ps) => ps.map((x) => {
      const { port, bit } = pinOf(x);
      if (f1) {
        const reg = `GPIO${port}->${bit < 8 ? 'CRL' : 'CRH'}`, sh = (bit % 8) * 4;
        return `  ${reg} = (${reg} & ~(15UL << ${sh})) | (${out ? 2 : 4}UL << ${sh});   // ${x} ${out ? 'a push-pull output' : 'a floating input'}`;
      }
      return out ? `  GPIO${port}->MODER = (GPIO${port}->MODER & ~(3UL << ${2 * bit})) | (1UL << ${2 * bit});   // ${x} an output`
        : `  GPIO${port}->MODER &= ~(3UL << ${2 * bit});   // ${x} an input`;
    }),
  };
}

/** The model as a unit of an STM32 node's program on the board `board` (nucleo-f401re, nucleo-f446re, bluepill, blackpill): generateUnit's, on its
 *  registers (C only). */
export function generateStm32Unit(model, { pins: given = {}, board = 'nucleo-f401re' } = {}) { return generateUnit(model, { pins: given, lang: 'c', hal: stm32Hal(board) }); }
