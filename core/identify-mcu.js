// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Identify's signs of the microcontroller boards (#8232, phase 2; the FPGA boards': core/identify-design.js). An Arduino
// Uno's or Nano's: a reset by its serial port's DTR (the maintainer's decision B), its bootloader flashing its L LED, its
// sketch untouched and started again. An STM32 board's (Nucleo-F401RE, Blue Pill): OpenOCD over its ST-Link picked by
// its serial number, its program halted, its user LED blinked the candidate's number of times (three rounds) by writes
// to its GPIO's registers, its program then reset and run again; its flash untouched. An MSP430 LaunchPad's eZ-FET
// cannot be picked by its serial number (mspdebug, MSP430Flasher): refused, said; the other boards give none yet.
// Isomorphic module.
import { mcuBoard } from './system-doc.js';

// each STM32 board's user LED: its name, the register that clocks its port, the port's mode bits, its set / reset writes
const STM32_LEDS = {
  // (LD2 on PA5: RCC_AHB1ENR's GPIOAEN, GPIOA_MODER's MODER5 = 01 output, GPIOA_BSRR's BS5 on, BR5 off)
  'nucleo-f401re': { led: 'LD2', target: 'target/stm32f4x.cfg', clock: [0x40023830, 0x1], mode: [0x40020000, 0x400, 0xc00], on: [0x40020018, 0x20], off: [0x40020018, 0x200000] },
  // (PC13, active low: RCC_APB2ENR's IOPCEN, GPIOC_CRH's CNF13 MODE13 = 0010 push-pull output, GPIOC_BSRR's BR13 on, BS13 off)
  bluepill: { led: 'PC13', target: 'target/stm32f1x.cfg', clock: [0x40021018, 0x10], mode: [0x40011004, 0x200000, 0xf00000], on: [0x40011010, 0x20000000], off: [0x40011010, 0x2000] },
};
const hex = (v) => `0x${v.toString(16).padStart(8, '0')}`;
const ROUNDS = 3;

/** How the board `board` (MCU_BOARDS' id) signals: 'reset' (an Arduino's DTR), 'openocd' (an STM32's LED), or null. */
export function mcuIdentifyHow(board) {
  const b = mcuBoard(board);
  if (b?.arch === 'avr') return 'reset';
  if (STM32_LEDS[board]) return 'openocd';
  return null;
}

/** Why the board `board` gives no Identify sign, or null. */
export function mcuIdentifyRefusal(board) {
  if (mcuIdentifyHow(board)) return null;
  const b = mcuBoard(board);
  if (b?.arch === 'msp430') return `mspdebug and MSP430Flasher cannot pick an eZ-FET by its serial number: connect one ${b.name} at a time`;
  return `the ${b?.name || board} gives no Identify sign yet: tell its boards apart by their serial numbers or ports`;
}

/** What the candidate `n` of the board `board` shows when it signals, or null. */
export function mcuIdentifySign(board, n) {
  const how = mcuIdentifyHow(board);
  if (how === 'reset') return 'L LED flashing (reset: its bootloader starts), then its sketch running again';
  if (how === 'openocd') return `LED ${STM32_LEDS[board].led} blinking ${n} time${n === 1 ? '' : 's'}, ${ROUNDS} rounds, then its program running again`;
  return null;
}

/**
 * The OpenOCD Tcl script that makes the STM32 board `board` signal candidate `n`: its ST-Link picked by `serial`, the
 * part halted, its LED blinked `n` times a round (its port clocked and made an output), the part reset to run its program.
 */
export function stm32IdentifyScript({ board, serial, n }) {
  const L = STM32_LEDS[board];
  if (!L) throw new Error(`no Identify sign for the board ${board}`);
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new Error(`candidate ${n}: from 1 to 99`);
  return [
    `# Silinx: Identify (#8232), a ${mcuBoard(board).name}'s LED ${L.led} blinking ${n} time(s), its program then run again`,
    'source [find interface/stlink.cfg]',
    'transport select hla_swd',
    `adapter serial ${String(serial).replace(/[^\w-]/g, '')}`,
    ...(board === 'bluepill' ? ['set CPUTAPID 0'] : []),
    `source [find ${L.target}]`,
    'init',
    'reset halt',
    `mmw ${hex(L.clock[0])} ${hex(L.clock[1])} 0`,
    `mmw ${hex(L.mode[0])} ${hex(L.mode[1])} ${hex(L.mode[2])}`,
    `for {set r 0} {$r < ${ROUNDS}} {incr r} {`,
    `  for {set i 0} {$i < ${n}} {incr i} { mww ${hex(L.on[0])} ${hex(L.on[1])}; sleep 300; mww ${hex(L.off[0])} ${hex(L.off[1])}; sleep 300 }`,
    '  sleep 1200',
    '}',
    'reset run',
    'shutdown',
    '',
  ].join('\n');
}
