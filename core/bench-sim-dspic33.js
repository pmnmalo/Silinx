// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's dsPIC33 node (#5506; the scheduler: core/bench-sim.js, the contract: core/bench-contract.js): the
// dsPIC33EP512MU810 on the Explorer 16/32, run by silinx-pic24's `dspic` entry, its firmware XC16's Intel HEX
// (its C built by Silinx's, #11044, or a given one). The PIC24's engine (core/bench-sim-pic24.js) with this chip's node and board: its pins, its
// buttons' pull-ups, its potentiometer, thermometer, LCD and EEPROM by its own module's pins (core/explorer-boards.js).
// Its emulator is loaded when a bench has one (loadDspic33).
//
//   await loadDspic33();
//   const node = dspic33Contract({ board: 'explorer-1632-dspic33', firmware: { name: 'dspic/blink.hex', data: text } });
//
// Isomorphic ES module, no DOM.
import { Pic24Board } from './bench-sim-pic24.js';
import { ContractNode } from './bench-contract.js';
import { mcuBoard } from './bench-doc.js';

const BOARD = 'explorer-1632-dspic33';
let lib = null;
/** silinx-pic24's dsPIC33 loaded (once), before a Dspic33Board is made. */
export async function loadDspic33() { return lib ??= await import('../packages/silinx-pic24/src/dspic/index.js'); }

/** What silinx-pic24 models of the dsPIC33 and what it does not (the node contract's fidelity notes, #5499). */
export const DSPIC33_FIDELITY = [
  { kind: 'models', text: 'the dsPIC33EP512MU810 instruction by instruction at Fcy, from its data sheet (DS70616G), not compared with MPLAB X\'s simulator yet: its core with the DSP engine, its ports, PPS, timers, input captures and output compares, UARTs, both A/D converters, interrupts and watchdog' },
  { kind: 'models', text: 'the Explorer 16/32 around it, by its module MA330025-1\'s pins: its buttons\' pull-ups, the potentiometer (AN5), the temperature sensor (AN4), the 16x2 LCD on the parallel port, the 25LC256 EEPROM on SPI' },
  { kind: 'approximates', text: 'a UART\'s pins as its frames\' bits at the program\'s baud' },
  { kind: 'approximates', text: 'an SPI master\'s SCK and SDO as its words\' bits at its rate and mode, SDI read at its sampling edges; an I²C master\'s SCL and SDA, open drain, as its events\' bits at its rate, no clock stretching' },
  { kind: 'omits', text: 'the parallel port\'s pin waveforms; SPI\'s and I²C\'s slave modes; the motor control PWM, the quadrature encoders, the DMA, the USB, CAN, the data converter interface, the comparators, the CRC, the real-time clock and the writes to its flash: each said when the program turns it on' },
];

/** The dsPIC33 on its board: the PIC24's engine with this chip. */
export class Dspic33Board extends Pic24Board {
  constructor({ board = BOARD, firmware } = {}) {
    if (!lib) throw new Error('the dsPIC33\'s emulator is not loaded: await loadDspic33() first');
    super({ board, firmware });
  }
  get chip() { return { arch: 'dspic33', name: 'dsPIC33', Node: lib.DspicNode, Board: lib.DspicExplorer1632, ram: [lib.MU810.ramStart, lib.MU810.dataBytes - 1] }; }
  setVolts(pin, v) { this.pic.device.analog.setPin(pin, v); }
}

/** A dsPIC33 node behind the node contract: `opts` Dspic33Board's ({ board, firmware }), as pic24Contract. */
export const dspic33Contract = (opts) => new ContractNode({ make: () => new Dspic33Board(opts), volts: mcuBoard(opts.board ?? BOARD)?.vio ?? null, fidelity: DSPIC33_FIDELITY });
