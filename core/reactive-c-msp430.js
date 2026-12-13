// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The synchronous reactive model's C on the MSP430 LaunchPads (#7842, core/reactive-c.js; the PIC24's,
// core/reactive-c-pic24.js): a drawing in an MSP430 node (the MSP-EXP430G2ET's MSP430G2553, the MSP-EXP430FR2433's
// MSP430FR2433) is a unit of its node's program as an Arduino's is, its HAL the device's port registers by TI's msp430.h
// (as the examples' C): a pin an input or an output by its port's PxDIR (its PxSEL bit cleared where the reset sets it:
// the G2553's P2.6 and P2.7, XIN and XOUT), read from PxIN, written to PxOUT, one bit at a time; a button the board does
// not pull up (the FR2433's S1 and S2) pulled up by the program's PxREN and PxOUT; the FR2433's pins' settings on once
// they are made (PM5CTL0's LOCKLPM5 cleared, SLAU445's 1.4.3). Its pins: those the node's GPIO interfaces give, else the
// board's: the inputs on its buttons (a press reads 0), the outputs on its LEDs (lit by a 1), then its BoosterPack
// headers' other pins. The node's program, the user's `<id>/main.c`, stops the watchdog, calls each unit's
// <module>_init(), then its <module>_tick() at every tick (Timer_A's, say). Compiled by msp430-elf-gcc
// (core/msp430-device-build.js) and run on silinx-msp430.
// Isomorphic ES module: no DOM and no Node APIs.
import { C_TAKEN, generateUnit } from './reactive-c.js';
import { mcuBoard } from './bench-doc.js';
import { assignBoardPins, readBits } from './reactive-c-board-pins.js';

const pinOf = (pin) => { const m = /^P(\d)_(\d)$/.exec(pin); return { port: Number(m[1]), bit: Number(m[2]) }; };
// what the boards put on their pins besides their buttons and LEDs: the eZ-FET's backchannel UART
const USED = {
  'msp-exp430g2et': { P1_1: 'the eZ-FET\'s backchannel UART\'s RXD', P1_2: 'the eZ-FET\'s backchannel UART\'s TXD' },
  'msp-exp430fr2433': { P1_4: 'the eZ-FET\'s backchannel UART\'s TXD', P1_5: 'the eZ-FET\'s backchannel UART\'s RXD' },
};

/** The board `id`'s pins for assignBoardPins: its headers' pins and its buttons' (the FR2433's S1, on no header). */
function boardOf(id) {
  const b = mcuBoard(id), used = USED[id];
  const buttons = Object.values(b.buttons ?? {}), leds = Object.values(b.leds ?? {}).map(([p]) => p);
  const all = [...new Set([...b.pins, ...buttons])];
  const own = new Set([...buttons, ...leds, ...Object.keys(used)]);
  const sorted = [...all].sort();
  return {
    name: b.name, chip: b.mcu, range: `${sorted[0]} to ${sorted[sorted.length - 1]}`, buttons, leds, used,
    free: b.pins.filter((p) => !own.has(p)),
    pinOf: (x) => { const m = /^\s*P(\d)[._](\d)\s*$/i.exec(String(x)); const p = m ? `P${m[1]}_${m[2]}` : null; return p && all.includes(p) ? p : null; },
  };
}

/** A pin's name as a System writes it (P1_0; P1.0 the device's), or null when the board `board` has no such pin. */
export const msp430Pin = (name, board = 'msp-exp430g2et') => boardOf(board).pinOf(name);

/** The ports' pins on the LaunchPad `board`: { pins, errors, warnings } (core/reactive-c-board-pins.js assignBoardPins'). */
export const assignMsp430Pins = (inputs, outputs, given = {}, board = 'msp-exp430g2et') => assignBoardPins(inputs, outputs, given, boardOf(board));

// msp430.h's names a unit could clash with: its ports' registers (P1IN, P2DIR, PAOUT), its bits (BIT0, C, N, Z, V, GIE),
// its modules' registers and bits by their prefixes (WDTCTL, TA0CTL, UCA0TXBUF, BCSCTL1, CSCTL0, PM5CTL0…), every
// capitalized name with an underscore (CALBC1_1MHZ, TASSEL_2, LPM0_bits), its intrinsics (__delay_cycles), its own
const MSP430_NAMES = ['main', 'C', 'N', 'Z', 'V', 'GIE', 'CPUOFF', 'OSCOFF', 'SCG0', 'SCG1', 'LPM0', 'LPM1', 'LPM2', 'LPM3', 'LPM4', 'LOCKLPM5', 'TAIFG', 'TAIE', 'TACLR',
  'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'bool', 'true', 'false'];
const MODULES = /^(WDT|TA\d|TB\d|UC[AB]\d|ADC10|ADC|BCSCTL|DCOCTL|CSCTL|FLL|PM5|PMM|SYS|SFR|RTC|CRC|MPY|FCTL|FRCTL|CACTL|CAPD|IE\d|IFG\d|ME\d|REF|DMA|COMP)[A-Z0-9]*$/;
const taken = (set) => ({ has: (c) => set.has(c) || /^P(\d|[A-J])(IN|OUT|DIR|REN|SEL\d?|IES?|IFG|IV|DS)(_[LH])?$/.test(c) || /^BIT[0-9A-F]$/.test(c) || MODULES.test(c)
  || /^[A-Z]\w*_\w*$/.test(c) || /^_/.test(c) });

/** The MSP430's HAL (core/reactive-c.js ARDUINO_HAL's members) on the LaunchPad `board`. */
function msp430Hal(board) {
  const b = mcuBoard(board), g2553 = b.chip === 'msp430g2553';
  // (the buttons the board does not pull up: the program's pull-up)
  const pullUp = new Set(Object.entries(b.buttons ?? {}).filter(([n]) => !(b.pullups ?? []).includes(n)).map(([, p]) => p));
  const bitOf = (p) => { const { port, bit } = pinOf(p); return { reg: `P${port}IN`, port, bit }; };
  return {
    taken: taken(new Set([...C_TAKEN, ...MSP430_NAMES])), api: 'TI\'s msp430.h', init: 'main()\'s',
    caller: (name) => `the node's main.c calls it every tick, its main() ${name}_init() first`,
    assign: (model, given) => assignMsp430Pins(model.inputs, model.outputs, given, board),
    include: ['#include <msp430.h>', '#include <stdint.h>'],
    declare: () => [],
    helpers: () => [],
    // (a bit at 15 or above shifted in uint32_t: the MSP430's int is 16 bits)
    read: (i, c, name, ps) => [`  ${c} = ${readBits(ps, bitOf, 15)};   // ${ps.join(' ')}`],
    write: (o, c, name, ps) => ps.map((p, k) => { const { port, bit } = pinOf(p); const v = o.width === 1 ? c : `(${c} >> ${k}) & 1`; return `  if (${v}) P${port}OUT |= BIT${bit}; else P${port}OUT &= ~BIT${bit};   // ${p}`; }),
    mode: (p, out, name, ps) => ps.flatMap((x) => {
      const { port, bit } = pinOf(x);
      const sel = g2553 && port === 2 && bit >= 6 ? [`  P2SEL &= ~BIT${bit};   // P2.${bit} a port pin, not ${bit === 6 ? 'XIN' : 'XOUT'}`] : [];
      if (out) return [...sel, `  P${port}DIR |= BIT${bit};   // P${port}.${bit} an output`];
      return [...sel, `  P${port}DIR &= ~BIT${bit};   // P${port}.${bit} an input`,
        ...(pullUp.has(x) ? [`  P${port}REN |= BIT${bit};   // its button pulled up`, `  P${port}OUT |= BIT${bit};`] : [])];
    }),
    // (the FR2433's pins' settings on: LOCKLPM5 cleared once they are made)
    end: (all) => (!g2553 && Object.values(all).flat().length ? ['  PM5CTL0 &= ~LOCKLPM5;   // the pins\' settings on'] : []),
  };
}

/** The model as a unit of an MSP430 node's program on the LaunchPad `board` (msp-exp430g2et, msp-exp430fr2433):
 *  generateUnit's, on its port registers (C only). */
export function generateMsp430Unit(model, { pins: given = {}, board = 'msp-exp430g2et' } = {}) { return generateUnit(model, { pins: given, lang: 'c', hal: msp430Hal(board) }); }
