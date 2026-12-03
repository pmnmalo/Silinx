// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's micro:bit node (#6646): a BBC micro:bit v2 in MicroPython, behavioural and said so, on the ESP32 node's
// engine (core/system-sim-esp32.js: MicroPython's WebAssembly port, guarded, #6323; a Worker or JSPI; a line of Python
// 1 µs) with the micro:bit's own `microbit` module (core/microbit-python.js). No Cortex-M4 is emulated. Its pins are
// its edge connector's, P0…P20 (buttons A and B on P5 and P11, the display's columns on P3, P4, P6, P7 and P10), and its
// outputs its display's 25 LEDs too, `LED<x><y>` (x the column, y the row, as display.set_pixel's), 1 while lit; their
// brightness, 0 to 9, kept (brightness(), the Board Emulator's).
//
//   await prepareEsp32(['mb']);
//   const node = new MicrobitNode({ id: 'mb', program: { name: 'mb/main.py', data } });
//
// Isomorphic ES module, no DOM.
import { Esp32Node } from './system-sim-esp32.js';
import { mcuBoard } from './system-doc.js';

/** The display's LEDs' outputs, row after row: LED00 (x 0, y 0, top left) … LED44. */
export const MICROBIT_LEDS = Array.from({ length: 25 }, (_, i) => `LED${i % 5}${Math.floor(i / 5)}`);

/** What the behavioural micro:bit models and what it does not (the node contract's fidelity notes, #5499). */
const MICROBIT_FIDELITY = [
  { kind: 'models', text: 'a BBC micro:bit v2 in MicroPython, behavioural: MicroPython\'s WebAssembly port runs the program with Silinx\'s microbit (its pins, buttons A and B, the display and Image) and utime; each line of Python 1 µs, a sleep its time' },
  { kind: 'approximates', text: 'the timing of the program (a line\'s time, not the Cortex-M4\'s), the display\'s LEDs as their brightness (not their rows\' and columns\' multiplexing), write_analog as its pin\'s PWM, a pin\'s analog level as 0 or 1023, a touch as its pin to GND, scrolled text\'s spacing' },
  { kind: 'omits', text: 'the accelerometer, the compass, the touch logo, the light level, the temperature (20 °C), sound, the radio, UART, I²C and SPI (#6646\'s later phases), interrupts, the real firmware' },
];

export class MicrobitNode extends Esp32Node {
  /** id: the node's (its engine made by prepareEsp32); board: the micro:bit v2; program: { name, data } (a .py);
   *  files: its folder's other files. */
  constructor({ id, board = 'microbit-v2', program, files = [] }) {
    if (mcuBoard(board)?.port !== 'microbit') throw new Error(`no micro:bit board '${board}'`);
    super({ id, board, program, files });
    this.fidelity = MICROBIT_FIDELITY;
    this.outputs = [...this.pins, ...MICROBIT_LEDS];
    this.levels = Array(25).fill(0);   // (the display's brightness now, row after row)
    for (const l of MICROBIT_LEDS) { this.inVals.set(l, null); this.last.set(l, 0); this.drive.set(l, 0); }
  }

  /** The display's LEDs' brightness now, 0 to 9, row after row (25). */
  brightness() { return [...this.levels]; }

  /** An input pin's value from now on (a display's LED is none). */
  setPin(name, value) {
    if (MICROBIT_LEDS.includes(String(name).toUpperCase())) throw new Error(`'${name}' is not a pin of the ${this.board.name}: one of its display's LEDs`);
    super.setPin(name, value);
  }

  // what the engine said: the display's changes its LEDs', at their times
  took(out) {
    for (const e of out.filter(x => x.kind === 'display')) {
      [...e.levels].forEach((c, i) => {
        const b = Number(c) || 0, pin = MICROBIT_LEDS[i], v = b > 0 ? 1 : 0;
        this.levels[i] = b;
        this.drive.set(pin, v);
        if (v !== this.last.get(pin)) { this.last.set(pin, v); this.out.push({ pin, t: e.t, value: v }); }
      });
    }
    super.took(out.filter(x => x.kind !== 'display'));
  }
}
