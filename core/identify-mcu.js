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

// an STM32 board's own LED (its row's `led`, on at 0 when `ledOn` is, core/boards-mcu.js) as OpenOCD drives it: its name, its part's
// script, the register that clocks its port, the port's mode bits (an output, push-pull), its set / reset writes; or null
function stm32Led(board) {
  const b = mcuBoard(board);
  if (b?.programmer !== 'stlink') return null;
  const [, letter, n] = /^P([A-H])(\d+)$/.exec(b.led), port = letter.charCodeAt(0) - 65, bit = Number(n), f1 = b.chip.startsWith('stm32f1');
  // (the F1's: RCC_APB2ENR's IOPxEN, GPIOx_CRL or CRH's CNF 00 MODE 10; the F4's: RCC_AHB1ENR's GPIOxEN, GPIOx_MODER's 01)
  const gpio = (f1 ? 0x40010800 : 0x40020000) + 0x400 * port, bsrr = gpio + (f1 ? 0x10 : 0x18);
  const at = f1 ? 4 * (bit % 8) : 2 * bit, set = 2 ** bit, reset = 2 ** (bit + 16), low = b.ledOn === 0;
  return { led: b.ledName.startsWith('LED ') ? b.led : b.ledName.split(' ')[0], target: `target/stm32f${f1 ? 1 : 4}x.cfg`,
    clock: f1 ? [0x40021018, 2 ** (port + 2)] : [0x40023830, 2 ** port],
    mode: f1 ? [gpio + (bit < 8 ? 0 : 4), 2 * 2 ** at, 15 * 2 ** at] : [gpio, 2 ** at, 3 * 2 ** at],
    on: [bsrr, low ? reset : set], off: [bsrr, low ? set : reset] };
}
const hex = (v) => `0x${v.toString(16).padStart(8, '0')}`;
const ROUNDS = 3;

/** How the board `board` (MCU_BOARDS' id) signals: 'reset' (an Arduino's DTR), 'openocd' (an STM32's LED), 'ipecmd' (a
 *  PIC24's reset by its PKOB4), or null. */
export function mcuIdentifyHow(board) {
  if (AVR_FQBN[board] && mcuBoard(board)?.portResets) return 'reset';
  if (stm32Led(board)) return 'openocd';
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
  if (how === 'openocd') return `LED ${stm32Led(board).led} blinking ${n} time${n === 1 ? '' : 's'}, ${ROUNDS} rounds, then its program running again`;
  return null;
}

/**
 * What makes the STM32 board `board` signal candidate `n`, after its part is halted: its LED's port clocked and made an
 * output, then its LED lit and put out `n` times a round, three rounds: [{ mmw: [address, set, clear] } (a register's
 * bits set and cleared), { mww: [address, value] }, { sleep: ms }]. OpenOCD's script and the browser's ST-Link run them.
 */
export function stm32IdentifyOps(board, n) {
  const L = stm32Led(board);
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
  const L = stm32Led(board);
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
