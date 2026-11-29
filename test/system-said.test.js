// A System run's console lines said once each (#6248, core/system-said.js): the run's report rebuilds its errors and
// warnings every time, the nodes' first, so a new line is not always the list's last; each said once, a text the report
// has twice said twice, the order of a list's new lines kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unsaid } from '../core/system-said.js';

test('#6248 regression: a PIC24\'s error after an AVR\'s warning: the error said, the warning not again (by the list\'s index: the warning twice, the error never)', () => {
  const said = new Map();
  assert.deepEqual(unsaid([['WARNING', 'avr: D0 (RX): a byte lost', 'warn']], said), [['WARNING', 'avr: D0 (RX): a byte lost', 'warn']]);
  // (the next report: errors first, so the old warning is second now)
  assert.deepEqual(unsaid([['ERROR', 'pic: its program stopped', 'error'], ['WARNING', 'avr: D0 (RX): a byte lost', 'warn']], said), [['ERROR', 'pic: its program stopped', 'error']]);
  assert.deepEqual(unsaid([['ERROR', 'pic: its program stopped', 'error'], ['WARNING', 'avr: D0 (RX): a byte lost', 'warn']], said), []);
});

test('#6248 a text twice in the report said twice; a new one between old ones said; the same text as an ERROR and a WARNING both', () => {
  const said = new Map();
  unsaid([['WARNING', 'a', 'warn'], ['WARNING', 'c', 'warn']], said);
  assert.deepEqual(unsaid([['WARNING', 'a', 'warn'], ['WARNING', 'b', 'warn'], ['WARNING', 'a', 'warn'], ['WARNING', 'c', 'warn']], said), [['WARNING', 'b', 'warn'], ['WARNING', 'a', 'warn']]);
  assert.deepEqual(unsaid([['ERROR', 'a', 'error']], said), [['ERROR', 'a', 'error']]);
  assert.deepEqual(unsaid([], said), []);
});
