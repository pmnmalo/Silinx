// Silinx - a push button of the Board Emulator held down as long as a real press (#3109): a design's debouncer
// takes a press once the button stayed down for some milliseconds of the board's time (the examples': 20 ms,
// a million cycles at 50 MHz), and the emulator, slower than real time (the event-driven engine much slower),
// let a short click go after far fewer cycles. A button let go is released once the design has seen it for
// PRESS_MS of the board's time (at the chosen speed, at least one clock cycle); a longer press at once. Never longer
// than HOLD_MAX_MS of the user's time while the board runs (#5849): the event-driven engine, at some 50,000
// to 160,000 cycles a second, took 30 to 100 seconds for a press's 5,000,000 cycles, the button seen stuck. That time is
// counted as it passes (#9207), not foreseen from the rate measured at the click: just after a run starts it is measured
// many times too low, and a click then was let go too soon for a debouncer.
//
// Isomorphic ES module (browser + Node), no DOM.

/** How long a press lasts at least, in the board's time at real speed (a real press: about 100 ms). */
export const PRESS_MS = 100;

/** How long a button let go is held down at most, in the user's time (#5849). */
export const HOLD_MAX_MS = 1000;

/**
 * The board's time (ps) at which a button pressed at `from` (ps) may be released: PRESS_MS later at the
 * board's real speed (speed 'real' or 'max': the board's own time), PRESS_MS of the user's time at a set
 * speed (`speed` cycles a second), never less than one clock cycle (`period`, ps).
 */
export function pressEnd({ from, speed, period }) {
  const cycles = typeof speed === 'number' ? speed * PRESS_MS / 1000 : PRESS_MS * 1e9 / period;
  return from + Math.max(1, Math.ceil(cycles)) * period;
}

/**
 * The releases held back: release(key, { until, now, go }) lets the button go at once (`go()`) when the
 * board's time `now` is at `until`, else when tick(now) reaches it, or goes back before the release (a power
 * cycle: the board's time from 0 again); press(key) drops the one held back (a new press); flush() lets them all
 * go (powered off, a restart; paused, they are kept until the design ran with them, #5331).
 *
 * The compiled engine runs in a worker, a run at a time (up to a quarter of a second's cycles when the page is slow,
 * #3727): an input set while one is in flight reaches the design once it is over, at a board time the page does not
 * know yet. press(key, { now, busy }) says when the press reaches the design: `now`, or (busy) the board's time when
 * the run in flight is over, the first tick(now, { settled: true }) after it; release(key, { until: from => …, … })
 * then counts from there.
 *
 * release(key, { …, max, least }): let go also once the board ran `max` ms of the user's time with the button down
 * (HOLD_MAX_MS; none by default) and `least` ps of its own (a clock cycle). tick(now, { ms }): the user's time since the
 * last tick, the board running (paused, none).
 */
export function pressHolds() {
  const held = new Map(), starts = new Map();   // (starts: key -> { from: the board's time, null not known yet; ran: ms })
  const over = (r, now) => now >= r.until || (r.ran >= r.max && now > r.start && now >= r.start + r.least);
  return {
    press(key, { now, busy = false } = {}) {
      held.delete(key);
      if (now === undefined) starts.delete(key);
      else starts.set(key, { from: busy ? null : now, ran: 0 });
    },
    release(key, { until, now, go, max = Infinity, least = 0 }) {
      held.delete(key);
      let start = now, ran = 0;
      if (typeof until === 'function') {
        const s = starts.get(key) ?? { from: now, ran: 0 };
        starts.delete(key);
        // (pressed during a run in flight, not settled since: the press's start, and so its end, not known yet)
        if (s.from === null) { held.set(key, { from: now, end: until, go, max, least, ran: 0 }); return; }
        ({ from: start, ran } = s);
        until = until(start);
      }
      const r = { from: now, start, until, go, max, least, ran };
      if (over(r, now)) go();
      else held.set(key, r);
    },
    tick(now, { settled = true, ms = 0 } = {}) {
      for (const s of starts.values()) { if (s.from !== null) s.ran += ms; else if (settled) s.from = now; }
      for (const [key, r] of [...held]) {
        // (the board's time gone back, a power cycle: let go at once, even with the run in flight not in yet, #4437)
        if (now < r.from) { held.delete(key); r.go(); continue; }
        if (r.end) { if (!settled) continue; r.start = now; r.until = r.end(now); delete r.end; } else r.ran += ms;
        if (over(r, now)) { held.delete(key); r.go(); }
      }
    },
    flush() {
      const all = [...held.values()];
      held.clear();
      starts.clear();
      for (const r of all) r.go();
    },
    get size() { return held.size; },
  };
}
