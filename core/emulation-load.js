// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The load of a bench's emulation shown, never refused (#7199, the project model #7189's phase 11: one worker and one
// scheduler for every device, the maintainer's): Emulate Bench's status line says its devices and its rate against real
// time ("6 devices: emulation at 0.3× real time"); a run that stays below half its chosen rate for 5 s (Pedro's
// threshold) is said once in the console, the browser edition's line suggesting Silinx on the user's computer. Isomorphic.

/** When a run is slow: below `below` of its chosen rate for `ms` milliseconds of the user's time. */
export const SLOW = Object.freeze({ below: 0.5, ms: 5000 });

// a rate as said: two significant digits (0.3, 0.05, 1.2), a whole one when 10 or more
const rateText = (r) => (r >= 10 ? String(Math.round(r)) : String(Number(r.toPrecision(2))));

/** The status line's load: `6 devices: emulation at 0.3× real time` (`rate` the simulated time over the user's). */
export const loadText = (devices, rate) => `${devices} device${devices === 1 ? '' : 's'}: emulation at ${rateText(rate)}× real time`;

/** The console's line of a slow run: its rate and devices, and in the browser edition (`browser`) what runs it faster. */
export const slowWarning = (devices, rate, { browser = false } = {}) => `the emulation runs at ${rateText(rate)}× real time (${devices} device${devices === 1 ? '' : 's'}), slowed down to keep up`
  + (browser ? ': Silinx on your computer (its release\'s zip, run with Node.js) runs it faster' : '');

/**
 * A run's slowness watched: feed(ratio, wall) each time its rate is measured (`ratio` its rate over the chosen one, `wall`
 * the user's time, ms) is true once, when it has stayed below SLOW.below for SLOW.ms; reset() (a new run, another rate)
 * starts again.
 */
export function slowWatch({ below = SLOW.below, ms = SLOW.ms } = {}) {
  let since = null, said = false;
  return {
    feed(ratio, wall) {
      if (said) return false;
      if (!(ratio < below)) { since = null; return false; }
      since ??= wall;
      if (wall - since < ms) return false;
      said = true;
      return true;
    },
    reset() { since = null; said = false; },
  };
}
