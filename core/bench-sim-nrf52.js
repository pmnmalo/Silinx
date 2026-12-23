// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's micro:bit node (#6646): a BBC micro:bit v2 in MicroPython, behavioural and said so, on the ESP32 node's
// engine (core/bench-sim-esp32.js: MicroPython's WebAssembly port, guarded, #6323; a Worker or JSPI; a line of Python
// 1 µs) with the micro:bit's own `microbit` module (core/microbit-python.js). No Cortex-M4 is emulated. Its pins are
// its edge connector's, P0…P20 (buttons A and B on P5 and P11, the display's columns on P3, P4, P6, P7 and P10), and its
// outputs its display's 25 LEDs too, `LED<x><y>` (x the column, y the row, as display.set_pixel's), 1 while lit; their
// brightness, 0 to 9, kept (brightness(), the Board Emulator's). Its sensors (core/microbit-sense.js: its
// accelerometer, a shake, its touch logo, the light, its temperature, its microphone's level) are set by setSense, at
// rest from its start. Its speaker's tone (its music) is kept (speaker()), and its radio's packets go through the air the
// run's micro:bits share (core/microbit-radio.js: `air`, the run's context's), each taken at its arrival (phase 3).
//
//   await prepareEsp32(['mb']);
//   const node = new MicrobitNode({ id: 'mb', program: { name: 'mb/main.py', data } });
//
// Isomorphic ES module, no DOM.
import { Esp32Node } from './bench-sim-esp32.js';
import { mcuBoard } from './bench-doc.js';
import { MICROBIT_SENSES, senseValue, radioHex } from './microbit-sense.js';
import { RadioAir } from './microbit-radio.js';

/** The display's LEDs' outputs, row after row: LED00 (x 0, y 0, top left) … LED44. */
export const MICROBIT_LEDS = Array.from({ length: 25 }, (_, i) => `LED${i % 5}${Math.floor(i / 5)}`);

/** What the behavioural micro:bit models and what it does not (the node contract's fidelity notes, #5499). */
export const MICROBIT_FIDELITY = [
  { kind: 'models', text: 'a BBC micro:bit v2 in MicroPython, behavioural: MicroPython\'s WebAssembly port runs the program with Silinx\'s microbit (its pins, buttons A and B, the display and Image, UART, I²C and SPI, music and audio\'s sounds, the radio between the run\'s micro:bits) and utime; each line of Python 1 µs, a sleep its time' },
  { kind: 'approximates', text: 'the timing of the program (a line\'s time, not the Cortex-M4\'s), the display\'s LEDs as their brightness (not their rows\' and columns\' multiplexing), write_analog as its pin\'s PWM, a pin\'s analog level as 0 or 1023, a touch as its pin to GND, scrolled text\'s spacing; its sensors as the values set from outside: the accelerometer\'s x, y and z (its gestures the micro:bit DAL\'s), a shake, the compass (calibrated at once), the touch logo, the light level, the microphone\'s level, the temperature' },
  { kind: 'omits', text: 'audio frames (audio.play of an AudioFrame), speech, interrupts, the real firmware' },
];

export class MicrobitNode extends Esp32Node {
  /** id: the node's (its engine made by prepareEsp32); board: the micro:bit v2; program: { name, data } (a .py);
   *  files: its folder's other files. */
  constructor({ id, board = 'microbit-v2', program, files = [], air = new RadioAir() }) {
    if (mcuBoard(board)?.port !== 'microbit') throw new Error(`no micro:bit board '${board}'`);
    super({ id, board, program, files });
    this.id = id;
    this.air = air;
    this.radioCfg = null;   // (its radio's configuration while on: { channel, group, address, rate, power })
    this.radioCount = { sent: 0, received: 0 };
    this.hz = 0;            // (its speaker's tone now, Hz; 0 silent)
    this.tones = [];        // ({ t, hz }: its speaker's tones at their times)
    this.sound = '';        // (the audio's sound playing now: Sound.GIGGLE…, SoundEffect; '' none, #7098)
    this.sounds = [];       // ({ t, name }: the sounds played, at their times)
    this.fidelity = MICROBIT_FIDELITY;
    this.outputs = [...this.pins, ...MICROBIT_LEDS];
    this.levels = Array(25).fill(0);   // (the display's brightness now, row after row)
    for (const l of MICROBIT_LEDS) { this.inVals.set(l, null); this.last.set(l, 0); this.drive.set(l, 0); }
    this.senses = Object.fromEntries(Object.entries(MICROBIT_SENSES).map(([k, d]) => [k, d.rest]));
    for (const [k, v] of Object.entries(this.senses)) this.pending.push({ sense: k, value: v, t: 0 });
  }

  /** A sensor's value from now on (MICROBIT_SENSES: ACCEL_X… in mg, SHAKE and LOGO 0 or 1, LIGHT 0 to 255, TEMP °C). */
  setSense(name, value) {
    const v = senseValue(String(name).toUpperCase(), value);
    this.senses[String(name).toUpperCase()] = v;
    this.pending.push({ sense: String(name).toUpperCase(), value: v, t: this.now });
  }

  /** Its sensors' values now. */
  sensed() { return { ...this.senses }; }

  /** The display's LEDs' brightness now, 0 to 9, row after row (25). */
  brightness() { return [...this.levels]; }

  /** Its speaker's tone now (Hz; 0: silent). */
  speaker() { return this.hz; }
  /** The audio's sound playing now ('' none) and the sounds played ({ t, name }), #7098. */
  playing() { return { sound: this.sound, played: this.sounds.length }; }

  /** Its radio now: { on, channel, group, sent, received }. */
  radio() { return { on: !!this.radioCfg, channel: this.radioCfg?.channel ?? null, group: this.radioCfg?.group ?? null, ...this.radioCount }; }

  // the packets the air brings it up to t, its inputs at their arrival (its time if later: a later window's)
  commandTo(t) {
    for (const p of this.air.take(this.id, t, this.radioCfg)) {
      this.pending.push({ radio: radioHex(p.bytes), rssi: p.rssi, t: Math.max(p.t, this.now) });
      this.radioCount.received++;
    }
    return super.commandTo(t);
  }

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
    for (const e of out) {
      if (e.kind === 'tone') { this.hz = e.hz; this.tones.push({ t: e.t, hz: e.hz }); }
      else if (e.kind === 'sound') { this.sound = e.name; if (e.name) this.sounds.push({ t: e.t, name: e.name }); }
      else if (e.kind === 'radio-config') this.radioCfg = e.channel < 0 ? null : { channel: e.channel, group: e.group, address: e.address, rate: e.rate, power: e.power };
      else if (e.kind === 'radio' && this.radioCfg) {
        this.air.post({ from: this.id, t: e.t, bytes: e.hex.match(/../g)?.map(h => parseInt(h, 16)) ?? [], cfg: this.radioCfg });
        this.radioCount.sent++;
      }
    }
    super.took(out.filter(x => !['display', 'tone', 'sound', 'radio-config', 'radio'].includes(x.kind)));
  }
}
