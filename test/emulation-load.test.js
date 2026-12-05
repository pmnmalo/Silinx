// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The load of a bench's emulation shown, never refused (#7199, core/emulation-load.js): the status line's devices and rate;
// a run below half its chosen rate for 5 s said once (the threshold Pedro chose), not when it catches up, again after a
// reset; the browser edition's line suggests Silinx on the user's computer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadText, slowWarning, slowWatch, SLOW } from '../core/emulation-load.js';

test('#7199 the status line\'s load: its devices, its rate in two digits', () => {
  assert.equal(loadText(6, 0.3), '6 devices: emulation at 0.3× real time');
  assert.equal(loadText(1, 1), '1 device: emulation at 1× real time');
  assert.equal(loadText(2, 0.04567), '2 devices: emulation at 0.046× real time');
  assert.equal(loadText(3, 12.4), '3 devices: emulation at 12× real time');
  assert.deepEqual(SLOW, { below: 0.5, ms: 5000 });
});

test('#7199 slowWatch: below half its rate for 5 s said once; a catch-up starts it again; reset after a new run', () => {
  const w = slowWatch();
  assert.equal(w.feed(0.4, 0), false);
  assert.equal(w.feed(0.4, 4999), false);
  assert.equal(w.feed(0.6, 5000), false, 'caught up: from the start again');
  assert.equal(w.feed(0.3, 6000), false);
  assert.equal(w.feed(0.3, 11000), true, '5 s below half');
  assert.equal(w.feed(0.1, 20000), false, 'said once');
  w.reset();
  assert.equal(w.feed(0.1, 30000), false);
  assert.equal(w.feed(0.1, 35000), true, 'again after a reset');
  assert.equal(slowWatch().feed(0.5, 0), false, 'half its rate: not slow');
  assert.equal(slowWatch({ below: 0.9, ms: 0 }).feed(0.8, 0), true);
});

test('#7199 the console\'s line: its rate and devices; the browser edition\'s what runs it faster', () => {
  assert.equal(slowWarning(6, 0.3), 'the emulation runs at 0.3× real time (6 devices), slowed down to keep up');
  assert.equal(slowWarning(1, 0.25, { browser: true }), 'the emulation runs at 0.25× real time (1 device), slowed down to keep up: Silinx on your computer (its release\'s zip, run with Node.js) runs it faster');
});
