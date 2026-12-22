// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Raspberry Pi Pico's (or Pico W's) C program run on the bench (#9231, phase 3): the RP2040 of core/bench-sim-rp2040.js
// (rp2040js, its pins, UARTs, SPI and I²C masters, ADC) with the program's own firmware in its flash, its Build's Intel
// HEX (core/rp2040-device-build.js), and no Python: only the bootrom is read (loadRp2040([])). It starts at boot2, as the
// bootrom enters it, and sets its own clocks (SystemInit, core/rp2040-compile.js): an instruction's cycles are clk_sys's
// as the program has it now. It has no USB serial port (its printf is on UART0, GP0 and GP1: a terminal's or another
// device's by a cable), so it has no console of its own. Its UARTs' TX FIFOs fill (32 bytes, 1 without FIFOs), so that a
// program that waits for room (uart_putc, printf) or for the end (uart_tx_wait_blocking) waits as on the board.
//
//   await loadRp2040([]);   // rp2040js and the bootrom
//   const node = rp2040CContract({ board: 'pico', program: { name: 'pico/build/pico.hex', data: text } });
//
// Isomorphic ES module, no DOM.
import { ContractNode } from './bench-contract.js';
import { mcuBoard } from './bench-doc.js';
import { Rp2040Node, loadUf2 } from './bench-sim-rp2040.js';
import { rp2040HexUf2 } from './rp2040-compile.js';

// the PL011's registers and bits used here
const UARTDR = 0x00, UARTFR = 0x18, UARTCR = 0x30, UARTIMSC = 0x38;
const TXFE = 1 << 7, TXFF = 1 << 5, BUSY = 1 << 3, TXIC = 1 << 5;

class Rp2040CNode extends Rp2040Node {
  constructor(opts = {}) {
    super({ ...opts, runtime: 'c', files: [], network: false, pullUps: opts.pullUps ?? [] });
    // (its cycles at clk_sys, the program's own: its PLL's, the crystal's while SystemInit sets it up; never 0:
    // rp2040js's updateClkSys tells no listener of a stopped clock and keeps the last, where the board stops)
    this.mcu.addClockListener(hz => { this.cycleNs = 1e9 / hz; });
  }

  // its .hex in the flash, checked as Program checks it (boot2 and its CRC, the flash's end)
  flashProgram(mcu, { program }) {
    this.vars = [];
    this.dbg = null;
    if (this.finished) return;
    const r = rp2040HexUf2(program.name, this.program);
    if (r.error) { this.finished = 'error'; this.log.push({ kind: 'error', time: 0, text: r.error }); return; }
    loadUf2(r.uf2, mcu.flash);
  }

  prepareSetup() { this.setup = ''; }
  openConsole() { this.stage = 'run'; }   // (none: no USB serial port)

  // the bytes in a UART's TX FIFO now (`ends`: when each byte leaves the pin; the one leaving is in the shift register)
  txCount(s) {
    while (s.ends?.length && s.ends[0] <= this.time) s.ends.shift();
    return Math.max(0, (s.ends?.length ?? 0) - 1);
  }

  transmit(s, byte) {
    // (a byte written with the FIFO full is lost, as on the board: said once)
    if (this.txCount(s) >= (s.u.fifosEnabled ? 32 : 1)) {
      if (!s.lost) this.log.push({ kind: 'warning', time: this.time, text: `UART${s.k} TX: a byte written with its FIFO full, lost (wait while UART_FR_TXFF is set)` });
      s.lost = true;
      return;
    }
    super.transmit(s, byte);
    (s.ends ??= []).push(s.tx.end);
  }

  // a UART's TX FIFO in its flags (UARTFR) and its interrupt: raised while the FIFO is at its trigger level or below
  // (half of it, UARTIFLS at its reset; empty without FIFOs), as the PL011's
  edgeTxInterrupt(u) {
    const of = () => this.uarts.find(x => x.u === u), level = () => (u.fifosEnabled ? 16 : 0);
    const alarm = this.mcu.clock.createAlarm(() => raise());
    const raise = () => {
      const s = of(), n = this.txCount(s) - level();
      if (n <= 0) u.interruptStatus |= TXIC;
      else {
        u.interruptStatus &= ~TXIC;
        alarm.schedule(Math.max(1, (s.ends[n - 1] - this.time) / 1000));
      }
      u.checkInterrupts();
    };
    u.checkInterrupts = function () { this.rp2040.setInterrupt(this.irq, !!(this.interruptStatus & this.interruptMask)); };
    const write = u.writeUint32.bind(u), read = u.readUint32.bind(u);
    u.writeUint32 = (offset, value) => {
      write(offset, value);
      if (offset === UARTDR || (offset === UARTIMSC && value & TXIC)) raise();
      if (offset === UARTCR) for (const p of this.pins) this.pinChanged(p);   // (on: its TX pin idle high)
    };
    u.readUint32 = (offset) => {
      if (offset !== UARTFR) return read(offset);
      const s = of(), n = this.txCount(s);
      return (read(offset) & ~TXFE) | (n ? 0 : TXFE) | (n >= (u.fifosEnabled ? 32 : 1) ? TXFF : 0) | (s.ends?.length ? BUSY : 0);
    };
  }
}

/** What rp2040js models of a C program and what it does not (the node contract's fidelity notes, #5499). */
export const RP2040_C_FIDELITY = [
  { kind: 'models', text: 'the RP2040\'s core 0, instruction by instruction from boot2 at the clocks the program sets (125 MHz by Silinx\'s SystemInit), with its bootrom: GPIO, PWM, PIO, DMA, timers, UARTs with their TX FIFOs, SPI and I²C masters, ADC' },
  { kind: 'approximates', text: 'a UART\'s pins as its frames\' bits at the program\'s baud; the flash with no wait states; an ADC input at its circuit\'s voltage (#9268), else its pin\'s level, 0 V or 3.3 V' },
  { kind: 'omits', text: 'the USB port, the Pico W\'s wireless chip (its Wi-Fi and its LED), the second core, SPI\'s and I²C\'s peripheral modes (rp2040js: masters only), I²C\'s clock stretching, a bus fault\'s HardFault, a clk_sys the program stops (its last frequency is kept; the board stops)' },
];

/** A Pico's C program behind the node contract (core/bench-contract.js): `opts` { board, program: { name, data } (its
 *  .hex), pullUps }, its pins at 3.3 V; its state its inputs, replayed on a new engine. */
export const rp2040CContract = (opts) => new ContractNode({ make: () => new Rp2040CNode(opts), volts: mcuBoard(opts.board ?? 'pico')?.vio ?? null, fidelity: RP2040_C_FIDELITY });
