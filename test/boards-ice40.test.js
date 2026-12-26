// The iCE40's boards, a module of their own (core/boards-ice40.js, #9580): the ones core/boards.js lists, in their order, each
// pin given once per board, and the connectors' pins core/boards.js still exports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ice40 from '../core/boards-ice40.js';
import * as boards from '../core/boards.js';

const OWN = [...ice40.ICEBREAKER_BOARDS, ...ice40.ICESTICK_BOARDS, ...ice40.UPDUINO_BOARDS];

test('the iCE40\'s boards: the ones of BOARDS, the same objects in the same order', () => {
  assert.deepEqual(OWN.map((b) => b.id), ['icebreaker', 'icebreaker-vga', 'icestick', 'icestick-vga', 'upduino', 'upduino-vga']);
  const listed = boards.BOARDS.filter((b) => b.device?.family === 'ice40');
  assert.equal(listed.length, OWN.length);
  listed.forEach((b, i) => assert.equal(b, OWN[i], b.id));
});

test('each board: its pins once each, of its package, and a source', () => {
  for (const b of OWN) {
    const pins = b.resources.flatMap((r) => r.pins);
    assert.equal(new Set(pins).size, pins.length, b.id);
    const last = { sg48: 48, tq144: 144 }[b.device.package];
    assert.ok(pins.every((p) => +p >= 1 && +p <= last), b.id);
    assert.ok(b.source && /^https:/.test(b.sourceUrl), b.id);
  }
});

test('core/boards.js still exports the connectors\' pins', () => {
  for (const n of ['ICESTICK_PMOD', 'ICESTICK_J1', 'ICESTICK_J3', 'UPDUINO_J2', 'UPDUINO_J3']) assert.equal(boards[n], ice40[n], n);
});
