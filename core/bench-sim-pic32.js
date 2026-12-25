// Silinx - the PIC32MX360F512L behind the device contract (#5506; core/bench-contract.js), run by silinx-pic24/pic32 (MIT:
// its core and peripherals): its firmware a given .hex, its port pins RA0 to RG15, each an input and an output at 3.3 V, a
// pin only pulled up at 1 (pulled() says so), the voltages of its A/D converter's, ~RB0 to ~RB15. The Explorer 16/32 is around
// it (`explorer`: the package's, by its module's pins): its buttons' pull-ups, potentiometer, thermometer, LCD and EEPROM.
// Its emulator is loaded when a bench has one (loadPic32).
//
//   await loadPic32();
//   const node = pic32Contract({ firmware: { name: 'pic/blink.hex', data: text } });
//
// Isomorphic ES module, no DOM.
import { ContractNode } from './bench-contract.js';
import { analogPin, runWithVolts } from './bench-analog.js';
import { mcuBoard } from './bench-doc.js';
import { explorerOfBoard } from './explorer-boards.js';

const BOARD = 'explorer-1632-pic32';
let lib = null;
/** silinx-pic24's PIC32 loaded (once), before a contract is made. */
export async function loadPic32() { return lib ??= await import('../packages/silinx-pic24/src/pic32/index.js'); }

/** What silinx-pic24/pic32 models and what it does not (the contract's fidelity notes, #5499). */
export const PIC32_FIDELITY = [
  { kind: 'models', text: 'the PIC32MX360F512L instruction by instruction at its system clock (MIPS32 release 2 and MIPS16e): its interrupt controller, ports and change notification, oscillators and PLL, Timer1 to Timer5, UARTs, SPI modules, A/D converter, parallel master port, watchdog, resets, Idle and Sleep, from its data sheet (DS61143H) and the PIC32 family\'s manual, not yet checked against MPLAB X\'s simulator' },
  { kind: 'models', text: 'the Explorer 16/32 around it, by its PIC32MX360F512L module\'s pins (DS61147B): its buttons\' pull-ups, the potentiometer (AN5), the temperature sensor (AN4), the 16x2 LCD on its pins, the 25LC256 EEPROM on SPI2' },
  { kind: 'approximates', text: 'an instruction, one cycle: the flash\'s wait states, the prefetch cache and the wait for a load\'s value are not counted' },
  { kind: 'approximates', text: 'an oscillator\'s start and the PLL\'s lock, their nominal times; the internal oscillators, with no error' },
  { kind: 'approximates', text: 'the A/D converter, ideal, its input sampled at once' },
  { kind: 'omits', text: 'the I²C modules, the input captures, the output compares, the DMA, the comparators and their reference, the real-time clock, the CRC, the flash\'s programming; the UARTs\' infrared and measure of the bauds, the SPI\'s framed mode, the parallel port as a slave' },
  { kind: 'omits', text: 'the MCLR pin, the JTAG and trace ports, the pins\' voltages and currents' },
];

// (a firmware not read: a program that only waits, never run)
const none = () => lib.writeHex({ 0x1fc00000: [0xff, 0xff, 0x00, 0x10, 0, 0, 0, 0] });

// the chip on its board as an engine with the contract's run of its own. A firmware not read: finished at once, why logged
class Pic32Engine {
  constructor({ board = BOARD, firmware, crystals }) {
    if (!lib) throw new Error('the PIC32\'s emulator is not loaded: await loadPic32() first');
    const { parts } = explorerOfBoard(board);
    this.finished = null;
    this.log = [];
    try {
      if (!/\.hex$/i.test(String(firmware?.name ?? ''))) throw new Error(`${firmware?.name ?? 'no firmware'} is not a .hex`);
      this.pic = new lib.Pic32Node({ hex: String(firmware.data ?? ''), crystals });
    } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its firmware ${firmware?.name ?? ''}: ${e.message}` });
      this.pic = new lib.Pic32Node({ hex: none(), crystals });
    }
    this.explorer = new lib.Pic32Explorer1632(this.pic);
    // (the pins the board pulls up: its buttons' and its EEPROM's CS)
    this.pulledUp = new Set([...Object.values(parts.buttons), parts.eeprom.cs]);
    this.inputs = [...this.pic.pins, ...this.pic.analogPins.map(analogPin)];
    this.outputs = this.pic.pins;
  }

  value(pin) { return this.pic.value(pin); }
  /** What the chip itself drives on a pin now: 0 or 1; null for an input, a pull or an open drain, which short nothing (a
   *  short over a cable, #10305: core/bench-sim.js). */
  strong(pin) { return this.pic.mcu.ports.strong(pin); }
  /** Whether a pin is only pulled up now, by the board or the chip (a weak 1). */
  pulled(pin) {
    const { ports } = this.pic.mcu;
    return ports.pins.has(pin) && (ports.pulled(pin) || (this.pulledUp.has(pin) && ports.driven(pin) === null));
  }
  run(t1, inputEvents = []) {
    if (this.finished) return { outputs: [], t: t1 };
    return runWithVolts((t, e) => this.pic.run(t, e), t1, inputEvents, (pin, v) => this.pic.setAnalog(pin, v));
  }
  messages() { return [...this.log.splice(0), ...(this.finished ? [] : this.pic.messages())]; }
}

/** A PIC32MX360F512L on its board behind the contract. firmware: { name, data } (a .hex's text); crystals: { posc, sosc } (Hz, 0: none),
 *  the Explorer 16/32's module's when not given. Its state its inputs, replayed on a new engine. */
export const pic32Contract = (opts) => new ContractNode({ make: () => new Pic32Engine(opts), volts: mcuBoard(opts.board ?? BOARD)?.vio ?? null, fidelity: PIC32_FIDELITY });
