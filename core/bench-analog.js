// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The analog/digital boundary at a device's analog input (#9268, roadmap #5387): a circuit's pin on a board's ADC channel
// carries the net's voltage too, on a pin of its own, `~<pin>` (V, to the millivolt; null floating), from the circuit's
// node (core/bench-sim-circuit.js) to the device's, whose ADC converts it (its reference, its resolution); its digital
// level on the pin itself as before. The ADC pins of each kind of node: a microcontroller's by its architecture and
// board, an FPGA's its board's analog header's (the XADC's VAUXP / VAUXN pins, each channel's VAUXP − VAUXN).
// Isomorphic module.
//
//   analogPin('A0')              '~A0'
//   adcPins(node)                ['A0', …, 'A5'] (an Uno's), the node's pin names its ADC reads
import { nodeMcuBoard } from './bench-doc.js';
import { esp32Chip } from './esp32-chips.js';

/** A pin's voltage pin's name: '~A0'. */
export const analogPin = (pin) => `~${pin}`;
/** Whether a pin is a voltage pin ('~A0'), and the pin it is of. */
export const isAnalogPin = (name) => typeof name === 'string' && name.startsWith('~');
export const pinOfAnalog = (name) => name.slice(1);

// (each architecture's ADC pins, those of its board's pins: an Uno's A0..A5, a Nano's A0..A7, a Mega 2560's A0..A15, a Leonardo's A0..A5 and its
// A6..A11, D4, D6, D8, D9, D10 and D12; a Pico's GP26..GP28 (a
// Pico 2's GP29 too, none on its board); an STM32's PA0..PA7, PB0, PB1, PC0..PC5; an MSP430's P1.0..P1.7 (its bench pins
// P1_0…); a PIC24's AN0..AN15 on RB0..RB15, a dsPIC33EP512MU810's AN0..AN31 on RB0..RB15, RC1..RC4, RE8, RE9, RA6, RA7 and RE0..RE7, a PIC32MX360F512L's AN0..AN15 on RB0..RB15; a PIC16F877A's
// AN0..AN7 on RA0..RA3, RA5, RE0..RE2, a PIC16F62XA's comparators' RA0..RA3 (it has no ADC), a PIC16F88's AN0..AN6 on RA0..RA4, RB6 and RB7, a PIC16F818's and PIC16F819's AN0..AN4 on RA0..RA4, a PIC12F675's AN0..AN3 on GP0..GP2 and GP4, a PIC12F629's comparator's GP0 and GP1, a PIC16F676's and PIC16F684's AN0..AN7 on RA0..RA2, RA4 and RC0..RC3, a PIC16F630's comparator's RA0 and RA1; an ESP32's by its chip, core/esp32-chips.js; a micro:bit's P0..P4, P10)
const RANGE = (pre, a, b) => Array.from({ length: b - a + 1 }, (_, k) => `${pre}${a + k}`);
const PIC16_ADC = { PIC16F877A: [...RANGE('RA', 0, 3), 'RA5', ...RANGE('RE', 0, 2)], PIC16F88: [...RANGE('RA', 0, 4), 'RB6', 'RB7'], PIC16F819: RANGE('RA', 0, 4), PIC16F818: RANGE('RA', 0, 4), PIC12F675: ['GP0', 'GP1', 'GP2', 'GP4'], PIC12F629: ['GP0', 'GP1'],
  ...Object.fromEntries(['PIC16F676', 'PIC16F684'].map((c) => [c, [...RANGE('RA', 0, 2), 'RA4', ...RANGE('RC', 0, 3)]])), PIC16F630: ['RA0', 'RA1'] };
const ADC = {
  avr: (b) => [...RANGE('A', 0, 15), ...(b.mcu === 'ATmega32U4' ? ['D4', 'D6', 'D8', 'D9', 'D10', 'D12'] : [])],
  rp2040: () => RANGE('GP', 26, 28),
  rp2350: () => RANGE('GP', 26, 29),
  stm32: () => [...RANGE('PA', 0, 7), 'PB0', 'PB1', ...RANGE('PC', 0, 5)],
  msp430: () => RANGE('P1_', 0, 7),
  pic24: () => RANGE('RB', 0, 15),
  dspic33: () => [...RANGE('RB', 0, 15), ...RANGE('RC', 1, 4), 'RE8', 'RE9', 'RA6', 'RA7', ...RANGE('RE', 0, 7)],
  pic32: () => RANGE('RB', 0, 15),
  pic16: (b) => PIC16_ADC[b.mcu] ?? RANGE('RA', 0, 3),
  nrf52840: (b) => esp32Chip(b.chip).adc.map((g) => `P${g}`),
  nrf52: () => ['P0', 'P1', 'P2', 'P3', 'P4', 'P10'],
  ra4m1: (b) => [...RANGE('A', 0, 5), ...(b.id === 'uno-r4-wifi' ? ['D10', 'D13'] : ['D4', 'D5'])],   // (its ADC's AN000…: #10124)
  esp32: (b) => (b.chip === 'esp8266' ? ['A0'] : (esp32Chip(b.chip)?.adc ?? []).map((g) => `GPIO${g}`)),   // (an ESP8266's one, on no GPIO, #10123)
};
/** An STM32's ADC pins (its part's pins among them, a node's). */
export const STM32_ADC_PINS = ADC.stm32();

/**
 * The pins of a System's node its ADC reads (its board's pin names), or []: a microcontroller board's by its architecture,
 * an FPGA board's its board's analog header's package pins (fpgaAdc, #9268).
 */
export function adcPins(n) {
  const b = nodeMcuBoard(n);
  if (!b) return Object.keys(fpgaAdc(n?.board));
  const pins = new Set(b.pins ?? []);
  return (ADC[b.arch]?.(b) ?? []).filter((p) => pins.has(p));
}

// (an FPGA board's analog header, the XADC's dual-purpose analog inputs: each package pin its VAUX channel's VAUXP or VAUXN;
// the Basys 3's JXADC as its master XDC's comments name them: XA1 VAUX6, XA2 VAUX14, XA3 VAUX7, XA4 VAUX15)
const FPGA_ADC = {
  basys3: { J3: { ch: 6, side: 'p' }, K3: { ch: 6, side: 'n' }, L3: { ch: 14, side: 'p' }, M3: { ch: 14, side: 'n' },
    M2: { ch: 7, side: 'p' }, M1: { ch: 7, side: 'n' }, N2: { ch: 15, side: 'p' }, N1: { ch: 15, side: 'n' } },
};

/** An FPGA board's analog header: { <package pin>: { ch (its VAUX channel), side ('p' or 'n') } } ({} none). */
export const fpgaAdc = (board) => FPGA_ADC[board] ?? {};

/**
 * An engine's run (`run(t1, events)`, the device contract's) with its voltage pins' events among its inputs (#9268): run
 * to each one's time with the events before it, then `set(pin, volts)`; its outputs gathered, in time order.
 */
export function runWithVolts(run, t1, events, set) {
  if (!events.some((e) => isAnalogPin(e.pin))) return run(t1, events);
  const outputs = [];
  let batch = [];
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    if (!isAnalogPin(e.pin)) { batch.push(e); continue; }
    outputs.push(...run(e.t, batch).outputs);
    batch = [];
    set(pinOfAnalog(e.pin), e.value);
  }
  const r = run(t1, batch);
  outputs.push(...r.outputs);
  return { outputs: outputs.sort((a, b) => a.t - b.t), t: r.t };
}
