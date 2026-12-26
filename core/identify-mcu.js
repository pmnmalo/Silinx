// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Identify's signs of the microcontroller boards (#8232, phase 2; the FPGA boards': core/identify-design.js). An Arduino
// Uno's, Nano's, Pro Mini's or Mega 2560's (a Leonardo's and a Pro Micro's USB is their chip's own, whose port restarts nothing: none, #10566): a reset by its serial port's DTR (the maintainer's decision B), its bootloader flashing its L LED, its
// sketch untouched and started again. An STM32 board's (Nucleo-F401RE, Blue Pill, Black Pill): OpenOCD over its ST-Link picked by
// its serial number, its program halted, its user LED blinked the candidate's number of times (three rounds) by writes
// to its GPIO's registers, its program then reset and run again; its flash untouched. An MSP430 LaunchPad's eZ-FET
// cannot be picked by its serial number (mspdebug, MSP430Flasher): refused, said. A PIC24 board's (the Explorer 16/32,
// #8492): MPLAB IPE's ipecmd over its PKOB4 picked by its serial number, its part held in reset while ipecmd reads its id,
// then released (core/pic24-program.js pic24IdentifyArgs): its program starts again, its LEDs and LCD with it; its flash
// untouched. The other boards give none yet.
// Isomorphic module.
import { mcuBoard } from './bench-doc.js';
import { AVR_FQBN } from './avr-compile.js';
import { PIC24_TOOLS } from './pic24-program.js';

// each STM32 board's user LED: its name, the register that clocks its port, the port's mode bits, its set / reset writes
const STM32_LEDS = {
  // (LD2 on PA5: RCC_AHB1ENR's GPIOAEN, GPIOA_MODER's MODER5 = 01 output, GPIOA_BSRR's BS5 on, BR5 off)
  'nucleo-f401re': { led: 'LD2', target: 'target/stm32f4x.cfg', clock: [0x40023830, 0x1], mode: [0x40020000, 0x400, 0xc00], on: [0x40020018, 0x20], off: [0x40020018, 0x200000] },
  'nucleo-f446re': { led: 'LD2', target: 'target/stm32f4x.cfg', clock: [0x40023830, 0x1], mode: [0x40020000, 0x400, 0xc00], on: [0x40020018, 0x20], off: [0x40020018, 0x200000] },
  // (PC13, active low: RCC_APB2ENR's IOPCEN, GPIOC_CRH's CNF13 MODE13 = 0010 push-pull output, GPIOC_BSRR's BR13 on, BS13 off)
  bluepill: { led: 'PC13', target: 'target/stm32f1x.cfg', clock: [0x40021018, 0x10], mode: [0x40011004, 0x200000, 0xf00000], on: [0x40011010, 0x20000000], off: [0x40011010, 0x2000] },
  // (PC13, active low, #10122: RCC_AHB1ENR's GPIOCEN, GPIOC_MODER's MODER13 = 01 output, GPIOC_BSRR's BR13 on, BS13 off)
  blackpill: { led: 'PC13', target: 'target/stm32f4x.cfg', clock: [0x40023830, 0x4], mode: [0x40020800, 0x4000000, 0xc000000], on: [0x40020818, 0x20000000], off: [0x40020818, 0x2000] },
};
const hex = (v) => `0x${v.toString(16).padStart(8, '0')}`;
const ROUNDS = 3;

/** How the board `board` (MCU_BOARDS' id) signals: 'reset' (an Arduino's DTR), 'openocd' (an STM32's LED), 'ipecmd' (a
 *  PIC24's reset by its PKOB4), or null. */
export function mcuIdentifyHow(board) {
  if (AVR_FQBN[board] && mcuBoard(board)?.portResets) return 'reset';
  if (STM32_LEDS[board]) return 'openocd';
  if (PIC24_TOOLS[board]) return 'ipecmd';
  return null;
}

/** Why the board `board` gives no Identify sign, or null. */
export function mcuIdentifyRefusal(board) {
  if (mcuIdentifyHow(board)) return null;
  const b = mcuBoard(board);
  if (b?.programmer === 'mspdebug') return `mspdebug and MSP430Flasher cannot pick an eZ-FET by its serial number: connect one ${b.name} at a time`;
  return `the ${b?.name || board} gives no Identify sign yet: tell its boards apart by their serial numbers or ports`;
}

/** What the candidate `n` of the board `board` shows when it signals, or null. */
export function mcuIdentifySign(board, n) {
  const how = mcuIdentifyHow(board);
  if (how === 'reset') return 'L LED flashing (reset: its bootloader starts), then its sketch running again';
  if (how === 'ipecmd') return 'its program started again (its PIC24 held in reset by its PKOB4, then released): its LEDs and LCD restart';
  if (how === 'openocd') return `LED ${STM32_LEDS[board].led} blinking ${n} time${n === 1 ? '' : 's'}, ${ROUNDS} rounds, then its program running again`;
  return null;
}

/**
 * What makes the STM32 board `board` signal candidate `n`, after its part is halted: its LED's port clocked and made an
 * output, then its LED lit and put out `n` times a round, three rounds: [{ mmw: [address, set, clear] } (a register's
 * bits set and cleared), { mww: [address, value] }, { sleep: ms }]. OpenOCD's script and the browser's ST-Link run them.
 */
export function stm32IdentifyOps(board, n) {
  const L = STM32_LEDS[board];
  if (!L) throw new Error(`no Identify sign for the board ${board}`);
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new Error(`candidate ${n}: from 1 to 99`);
  const ops = [{ mmw: [L.clock[0], L.clock[1], 0] }, { mmw: L.mode }];
  for (let r = 0; r < ROUNDS; r++) {
    for (let i = 0; i < n; i++) ops.push({ mww: L.on }, { sleep: 300 }, { mww: L.off }, { sleep: 300 });
    ops.push({ sleep: 1200 });
  }
  return ops;
}

/**
 * The OpenOCD Tcl script that makes the STM32 board `board` signal candidate `n`: its ST-Link picked by `serial`, the
 * part halted, its LED blinked `n` times a round (its port clocked and made an output), the part reset to run its program.
 */
export function stm32IdentifyScript({ board, serial, n }) {
  const L = STM32_LEDS[board];
  const ops = stm32IdentifyOps(board, n);
  return [
    `# Silinx: Identify (#8232), a ${mcuBoard(board).name}'s LED ${L.led} blinking ${n} time(s), its program then run again`,
    'source [find interface/stlink.cfg]',
    'transport select hla_swd',
    `adapter serial ${String(serial).replace(/[^\w-]/g, '')}`,
    ...(board === 'bluepill' ? ['set CPUTAPID 0'] : []),
    `source [find ${L.target}]`,
    'init',
    'reset halt',
    ...ops.slice(0, 2).map(o => `mmw ${hex(o.mmw[0])} ${hex(o.mmw[1])} ${o.mmw[2] ? hex(o.mmw[2]) : 0}`),
    `for {set r 0} {$r < ${ROUNDS}} {incr r} {`,
    `  for {set i 0} {$i < ${n}} {incr i} { mww ${hex(L.on[0])} ${hex(L.on[1])}; sleep 300; mww ${hex(L.off[0])} ${hex(L.off[1])}; sleep 300 }`,
    '  sleep 1200',
    '}',
    'reset run',
    'shutdown',
    '',
  ].join('\n');
}

/** The ops (stm32IdentifyOps') run through an open ST-Link (core/stlink.js: its 32-bit debug register reads and writes),
 *  the part halted before (core/stm32-program.js); `sleep(ms)` a pause. */
export async function runStm32Ops(link, ops, sleep) {
  for (const o of ops) {
    if (o.sleep) await sleep(o.sleep);
    else if (o.mww) await link.writeReg(o.mww[0], o.mww[1]);
    else if (o.mmw) await link.writeReg(o.mmw[0], (((await link.readReg(o.mmw[0])) & ~o.mmw[2]) | o.mmw[1]) >>> 0);
  }
}
