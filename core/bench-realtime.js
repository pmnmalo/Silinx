// Silinx - the real-time boundary of a bench (#5501, #9248, docs/SPECIFICATION.md "The real-time boundary"): a device whose
// engine is outside the simulation and runs in the world's time (a real board on a serial port, a QEMU on the local server),
// joined by its UART. The simulation is paced to the wall clock while one is on the bench: its advanceTo(t) waits until the
// wall clock is at t, a promise the scheduler awaits (core/bench-sim.js runAsync, as an ESP32's under JSPI), so the scheduler
// needs nothing of its own for it. A simulation slower than the world falls behind: how much is measured (`lag`) and said.
//
//   const clock = new RealTimeClock();                        // one for the bench, its external devices' together
//   const node = externalContract({ baud: 9600, clock, channel: { write: bytes => port.write(bytes), close: () => port.close() } });
//   port.on('data', bytes => node.engine.receive(bytes));  port.on('close', () => node.engine.end('unplugged'));
//
// The channel is its user's, open before the bench is built: { write(bytes), close(), flow(on), hold(on) }. write returns
// false when the outside reads nothing and the bytes are lost. flow, optional: the outside stops sending (false) and goes
// on (true), where it can (a QEMU's socket), so that a source faster than its UART's baud loses nothing. hold, optional:
// the outside's own time stopped with the bench's (true: a breakpoint, Pause) and on again (false), where it can (a QEMU). A run with an external device is not deterministic: its state is neither saved nor restored.
//
// Isomorphic ES module, no DOM.
import { TerminalNode } from './bench-sim-terminal.js';
import { AdapterNode } from './bench-contract.js';

const PS_PER_MS = 1e9;
// how far ahead of the wall clock the bench may be (ms): a timer's own precision, below which a wait is not worth one
const AHEAD_MS = 2;
// the longest a bench that is behind runs without letting the outside's bytes in (ms)
const TURN_MS = 8;

// a wait of `ms`; of 0, a turn of the event loop (a timer's least, 4 ms in a browser, would slow a bench already behind)
const pause = ms => new Promise(ok => {
  if (ms > 0) { setTimeout(ok, ms); return; }
  if (typeof setImmediate === 'function') { setImmediate(ok); return; }
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); ok(); };
  port2.postMessage(0);
});

/** A time in the console's words: 0.25 s, 12 s. */
const secondsText = ms => `${ms < 10000 ? Number((ms / 1000).toFixed(2)) : Math.round(ms / 1000)} s`;

/**
 * The bench's time held to the wall clock. now() (ms) and wait(ms) (a promise; 0: only a turn of the event loop) are the
 * wall clock's, given by a test. A bench behind catches up on at most maxLagMs; what is over it is lost, never run at full
 * speed later (a board outside would get in an instant what took seconds).
 */
export class RealTimeClock {
  constructor({ now = () => performance.now(), wait = pause, maxLagMs = 100 } = {}) {
    if (!(maxLagMs > 0)) throw new Error('the most a bench catches up on: a time above 0 (ms)');
    this.wall = now;
    this.wait = wait;
    this.maxLagMs = maxLagMs;
    this.base = null;      // (the wall clock's time at the bench's 0, moved by a hold and by what is lost)
    this.at = 0;           // (the last time reached, ps)
    this.turn = null;      // (when the event loop last had its turn)
    /** How long the bench waited for the wall clock, in all (ms): no work of its engines. */
    this.waitedMs = 0;
    this.nowMs = 0;
    this.lostMs = 0;
    this.maxMs = 0;
    this.sayAt = maxLagMs; // (the loss from which it is said, then said again: once doubled)
    this.log = [];
    this.ended = null;     // (why the run ends now: stop's)
    this.wake = null;
  }

  /** How far the bench is behind the wall clock: { nowMs (at the last time reached), lostMs (in all, not caught up),
   *  maxMs (the most behind, before what is over maxLagMs was lost) }. */
  get lag() { return { nowMs: this.nowMs, lostMs: this.lostMs, maxMs: this.maxMs }; }

  /** The bench's run ended now with the error `e` (cancelled, a port that never opened, #9248): its next wait throws it. */
  stop(e) { this.ended ??= e; this.wake?.(); }

  // a wait of `ms`, over at once when the run is ended
  async waitFor(ms) {
    if (!this.ended) await Promise.race([this.wait(ms), new Promise(ok => { this.wake = ok; })]);
    if (this.ended) throw this.ended;
  }

  /** The run stopped (a breakpoint, Pause): the time from now to the next reach() is not counted. */
  hold() { this.base = null; }

  /** The wall clock at the bench's time t (ps): waited for when the bench is ahead; its lag measured when it is behind. */
  async reach(t) {
    let w = this.wall();
    if (this.base === null) { this.base = w - this.at / PS_PER_MS; this.turn = w; }
    let behind = w - this.base - t / PS_PER_MS;
    if (-behind > AHEAD_MS) {
      await this.waitFor(-behind);
    } else if (w - this.turn >= TURN_MS || this.ended) await this.waitFor(0);
    else { this.settle(t, behind); return; }
    const from = w;
    w = this.turn = this.wall();
    this.waitedMs += w - from;
    // (held meanwhile: counted from here)
    if (this.base === null) this.base = w - t / PS_PER_MS;
    behind = w - this.base - t / PS_PER_MS;
    this.settle(t, behind);
  }

  settle(t, behind) {
    this.at = Math.max(this.at, t);
    this.maxMs = Math.max(this.maxMs, behind);
    if (behind > this.maxLagMs) {
      const lost = behind - this.maxLagMs;
      this.base += lost;
      this.lostMs += lost;
      behind = this.maxLagMs;
      if (this.lostMs >= this.sayAt) {
        this.sayAt = 2 * this.lostMs;
        this.log.push({ kind: 'warning', time: t, text: `the bench is slower than real time: ${secondsText(this.lostMs)} behind the device outside it so far` });
      }
    }
    this.nowMs = Math.max(0, behind);
  }

  messages() { return this.log.splice(0); }
}

// the bytes from outside waiting for their turn on the cable: from HIGH the outside is asked to stop, at LOW to go on;
// MOST of them kept (a source that cannot stop), the rest lost, said
const HIGH = 4096, LOW = 1024, MOST = 1 << 18;

/** A device outside the simulation, by its UART: what comes from outside (receive) becomes its TX pin's waveform at its baud
 *  and frame, what reaches its RX pin is decoded and written to its channel. clock: the bench's RealTimeClock. */
export class ExternalNode extends TerminalNode {
  constructor({ baud = 9600, frame = '8N1', channel, clock }) {
    super({ baud, frame });
    if (typeof channel?.write !== 'function') throw new Error('an external device needs its channel: { write(bytes), close() }');
    if (typeof clock?.reach !== 'function') throw new Error('an external device needs the bench\'s real-time clock');
    this.channel = channel;
    this.clock = clock;
    this.async = true;
    this.chunks = [];     // (from outside, not on the cable yet)
    this.used = 0;        // (the bytes of the first one already on it)
    this.waiting = 0;
    this.stopped = false;
    this.lost = 0;
    this.unread = 0;      // (the bytes it did not read, lost)
    this.held = false;
    this.over = null;     // (why the outside is gone)
  }

  /** Bytes from outside, to its TX pin as the cable carries them. */
  receive(bytes) {
    if (this.over !== null || !bytes.length) return;
    const room = MOST - this.waiting, kept = bytes.length > room ? bytes.slice(0, room) : bytes;
    if (kept.length < bytes.length) {
      if (!this.lost) this.log.push({ kind: 'warning', time: this.now, text: `it sends faster than ${this.baud} baud: bytes lost` });
      this.lost += bytes.length - kept.length;
    }
    if (kept.length) this.chunks.push(kept);
    this.waiting += kept.length;
    if (!this.stopped && this.waiting >= HIGH) { this.stopped = true; this.channel.flow?.(false); }
  }

  /** `n` bytes written to its channel that the outside did not read, lost: said once. */
  missed(n) {
    if (!this.unread) this.log.push({ kind: 'warning', time: this.now, text: 'it does not read what it is sent: bytes lost' });
    this.unread += n;
  }

  /** The outside is gone (unplugged, ended): said, the bench goes on without it. */
  end(why = 'it ended') {
    if (this.over !== null) return;
    this.over = String(why);
    this.log.push({ kind: 'error', time: this.now, text: `no longer connected: ${this.over}` });
  }

  /** How far the bench is behind the wall clock (RealTimeClock's lag). */
  get lag() { return this.clock.lag; }

  /** The run stopped: the clock held, and the outside's own time where it can be. */
  hold() {
    this.clock.hold();
    if (!this.held && this.over === null) { this.held = true; this.channel.hold?.(true); }
  }

  /** Its bytes come when the board sends them: no node of its bench sleeps (core/bench-sim.js, #10395). */
  pinsStamp() { return NaN; }
  quietUntil() { return this.now; }

  async advanceTo(t) {
    if (this.held) { this.held = false; this.channel.hold?.(false); }
    await this.clock.reach(t);
    // (only the bytes this window has room for: the others wait as bytes, not as waveforms)
    while (this.waiting && this.tx.end < t) {
      this.send([this.chunks[0][this.used++]]);
      this.waiting--;
      if (this.used === this.chunks[0].length) { this.chunks.shift(); this.used = 0; }
    }
    if (this.stopped && this.waiting <= LOW) { this.stopped = false; this.channel.flow?.(true); }
    const out = super.advanceTo(t);
    const got = this.received.splice(0);
    if (got.length && this.over === null && this.channel.write(Uint8Array.from(got, b => b.byte)) === false) this.missed(got.length);
    return out;
  }

  messages() { return [...this.clock.messages(), ...super.messages()]; }

  dispose() { this.over ??= 'closed'; this.channel.close?.(); }
}

/** Why an external device's state cannot be saved. */
export const EXTERNAL_REFUSAL = 'an external device\'s state cannot be saved: it runs outside the simulation, in real time';

/** What an external device is on the bench (the contract's fidelity notes, #5499). */
export const EXTERNAL_FIDELITY = [
  { kind: 'models', text: 'the device itself, outside the simulation: its UART\'s bytes, both ways, at its baud and frame' },
  { kind: 'approximates', text: 'the times of its bytes: when they reach the bench, some milliseconds after they were sent; the bench runs in real time, and a run is not repeated the same' },
  { kind: 'omits', text: 'its other pins' },
];

/** An ESP32's or an ESP32-C3's in Espressif's QEMU (#5499): what of it reaches the bench. A real board has none. */
export const ESP32_QEMU_FIDELITY = [
  { kind: 'models', text: 'the chip\'s processor running the firmware of its flash image, in Espressif\'s QEMU; its UART0\'s bytes, both ways, at its cable\'s baud and frame' },
  { kind: 'approximates', text: 'the time: QEMU runs at the computer\'s speed, not at the chip\'s, and the bench in real time beside it; its bytes reach the bench some milliseconds after they were sent; a run is not repeated the same' },
  { kind: 'omits', text: 'its pins in the circuit (GPIO, PWM), its ADC, SPI and I²C, its UARTs but UART0, its Wi-Fi and Bluetooth' },
];

/** An external device behind the device contract (core/bench-contract.js): ExternalNode's options; `volts` its pins' level;
 *  `fidelity` its notes when they are not a real device's.
 *  Its engine is made once: neither saved nor restored. */
export const externalContract = ({ volts = null, fidelity = EXTERNAL_FIDELITY, ...o }) => new AdapterNode({ make: () => new ExternalNode(o), volts, fidelity, refusal: EXTERNAL_REFUSAL });
