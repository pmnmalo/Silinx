// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A WS2812 RGB LED on a board (#8368: the Tang Nano 20K's): not an LED lit by a pin's level but a serial one, its data in
// (DIN) decoded from the pin's changes the compiled engine records (core/compiled-watch.js, watch.ws2812), as the serial
// port's TX is (core/uart.js). Its protocol, after the Worldsemi WS2812B datasheet (its published values, not checked
// against a copy of it here): each bit a high pulse then a low one, the high's length its value (a 0: 0.4 µs, a 1: 0.8 µs,
// each ±150 ns; a bit 1.25 µs ±600 ns, 800 kHz); 24 bits, green, red, blue, each most significant first; a low of 50 µs or
// more (a reset) shows the colour received; the bits after its 24 passed on to the next LED (DOUT), none here. Read as
// tolerantly as the LED reads it: a high shorter than the midpoint, 0.6 µs, a 0, longer a 1; a bit whose whole time is
// out of 1.25 µs ±600 ns not read, the colour then not changed until the next reset, the timing said once.
//
// Isomorphic ES module (browser + Node), no DOM.

/** The datasheet's times (ns): a 0's high, a 1's high, the midpoint between them (a high under it a 0), a bit's whole
 *  (rising edge to rising edge), the reset's low. */
export const WS2812_TIMING = { t0h: 400, t1h: 800, mid: 600, bit: [650, 1850], reset: 50000 };
const within = (t, [lo, hi]) => t >= lo && t <= hi;
const us = (ns) => `${+(ns / 1000).toFixed(3)} µs`;

/**
 * A WS2812's receiver on its DIN's changes: feed([cycle, level, cycle, level…]) in time order (the cycles from the start,
 * the first change the line's level at the start, no edge), then flush(cycle) at the end of a window; colour(): the colour
 * shown, [r, g, b] (0 to 255 each; null before the first reset after 24 good bits: dark); errors(): what was wrong since the
 * last call, each said once a frame. period: a cycle's time (ps).
 */
export class Ws2812Decoder {
  constructor(period) {
    this.ns = period / 1000;
    this.level = null;
    this.since = null;      // (the cycle of the last change)
    this.rise = null;       // (the last rising edge's cycle, of a bit of this frame)
    this.bits = [];
    this.bad = null;
    this.shown = null;
    this.said = [];
  }
  /** Back to its start: dark, no bit received (the board's power off and on). */
  reset() { Object.assign(this, new Ws2812Decoder(this.ns * 1000)); }
  feed(changes) {
    for (let i = 0; i + 1 < changes.length; i += 2) {
      const c = changes[i], L = changes[i + 1] ? 1 : 0;
      if (this.level == null) { this.level = L; this.since = c; continue; }
      if (L === this.level) continue;
      const t = (c - this.since) * this.ns;
      if (L) this.rose(c, t); else this.fell(t);
      this.level = L; this.since = c;
    }
  }
  // a rising edge after a low of `t` ns: a reset, or the next bit (its whole time checked)
  rose(c, t) {
    if (t >= WS2812_TIMING.reset) this.latch();
    else if (this.rise != null && !this.bad) {
      const whole = (c - this.rise) * this.ns;
      if (!within(whole, WS2812_TIMING.bit)) this.fault(`a bit of ${us(whole)}, not 1.25 µs ±0.6 µs`);
    }
    this.rise = c;
  }
  // a falling edge after a high of `t` ns: a 0 under the midpoint, a 1 from it
  fell(t) {
    if (!this.bad) this.bits.push(t < WS2812_TIMING.mid ? 0 : 1);
  }
  fault(why) { this.bad = why; this.said.push(`The WS2812's data: ${why}; its colour not changed until the next reset (a low of 50 µs or more)`); }
  // a reset: the first 24 bits shown (green, red, blue), a frame with a bad bit or fewer bits not
  latch() {
    if (!this.bad && this.bits.length >= 24) {
      const byte = (k) => this.bits.slice(k * 8, k * 8 + 8).reduce((v, b) => (v << 1) | b, 0);
      this.shown = [byte(1), byte(0), byte(2)];
    }
    this.bits = []; this.bad = null; this.rise = null;
  }
  /** The line low up to the cycle `c`: a reset when it has been low 50 µs or more. */
  flush(c) {
    if (this.level === 0 && this.since != null && (c - this.since) * this.ns >= WS2812_TIMING.reset && (this.bits.length || this.bad)) this.latch();
  }
  /** The colour shown: [r, g, b], or null (dark). */
  colour() { return this.shown ? [...this.shown] : null; }
  /** What was wrong with its data since the last call. */
  errors() { return this.said.splice(0); }
}

/** The changes of a WS2812's DIN for `colours` ([r, g, b] each, one frame per colour, each followed by a reset), at a cycle
 *  of `period` ps from the cycle `at` (the line low before): [cycle, level…], as the compiled engine records them. For tests
 *  and examples; `high`: the ns of a 0's and a 1's high ([400, 800]). */
export function ws2812Changes(colours, period, { at = 0, high = [400, 800], bit = 1250 } = {}) {
  const ns = period / 1000, out = [at, 0];
  let t = at + Math.ceil(WS2812_TIMING.reset / ns);
  for (const [r, g, b] of colours) {
    for (const v of [g, r, b]) for (let k = 7; k >= 0; k--) {
      out.push(t, 1, t + Math.round(high[(v >> k) & 1] / ns), 0);
      t += Math.round(bit / ns);
    }
    t += Math.ceil(WS2812_TIMING.reset / ns) + 1;
  }
  return out;
}

/** A board's WS2812's data in among the port bits (boardWiring's): the design's output on a resource marked so (its
 *  `extra.ws2812`: the Tang Nano 20K's rgb_led), or null. */
export const ws2812Pin = (wiring) => wiring?.bits?.find((b) => b.res?.extra?.ws2812 && b.dir !== 'in') ?? null;
