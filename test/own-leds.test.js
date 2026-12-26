// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An example's LEDs on the board's own first (#9792, the maintainer's decision), on every board that has some: led's first bits
// on them, the others on the header; the display on pins of its own, none left out, no pin twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { boardAutoAssign } from '../packages/silinx-fpga/src/parts.js';

// (those of the Tang Nano 4K and 1K, which their tables do not have yet, #10299, and the Tang Primer 25K Dock's two, with them)
const LATER = /^tang(nano4k|nano1k|primer25k)(-vga)?$/;
const out = (name, width) => ({ name, dir: 'out', width, msb: width > 1 ? width - 1 : null, lsb: width > 1 ? 0 : null });
const LEDS = [out('led', 8)], DISPLAY = [out('seg', 7), out('dp', 1), out('an', 4)], LEVELS = ['LED_LOW', 'AN_LOW'];
/** { net: pin } of these ports on the board, for a top with these generics. */
function pinsOn(id, ports, generics = LEVELS) {
  const b = resolveBoard(id), { assignments } = boardAutoAssign(ports, { ...b.board, device: b.device, resources: b.resources }, { byDirection: true, generics });
  return Object.fromEntries(Object.entries(assignments).filter(([, a]) => a.loc).map(([net, a]) => [net, a.loc]));
}
const bus = (pins, name) => Object.entries(pins).filter(([net]) => net.replace(/<.*/, '') === name).map(([, loc]) => loc);

test('#9792 led on the board\'s own LEDs first, on every board that has some and an example\'s led on a header', () => {
  const seen = [];
  for (const { id } of BOARDS) {
    const res = resolveBoard(id).resources, led = res.find(r => r.name === 'led');
    const own = res.filter(r => r.group === 'LEDs' && r.dir === 'out' && r !== led && !/breadboard/.test(r.label));
    if (!led || !/breadboard/.test(led.label) || !own.length || LATER.test(id)) continue;
    const pins = bus(pinsOn(id, LEDS), 'led');
    assert.ok(own.some(r => pins.slice(0, r.pins.length).join() === r.pins.slice(0, 8).join()), `${id}: ${pins}`);
    seen.push(id);
  }
  for (const id of ['tangnano9k', 'tangnano20k', 'tangprimer20k', 'upduino', 'orangecrab', 'colorlight-i5']) assert.ok(seen.includes(id), id);
});

test('#9792 with a display: the LEDs and the display on pins of their own, the display whole', () => {
  const want = {
    tangnano9k: [['10', '11', '13', '14', '15', '16', '33', '34'], ['80'], ['79', '77', '76', '75']],
    orangecrab: [['K4', 'M3', 'J3', 'N15', 'N17', 'M18', 'B10', 'C9'], ['N16'], ['J2', 'H2', 'A8', 'B8']],
  };
  for (const [id, [led, dp, an]] of Object.entries(want)) {
    const pins = pinsOn(id, [...LEDS, ...DISPLAY]), all = Object.values(pins);
    assert.deepEqual([bus(pins, 'led'), bus(pins, 'dp'), bus(pins, 'an'), bus(pins, 'seg').length], [led, dp, an, 7], id);
    assert.equal(new Set(all).size, all.length, id);
  }
  assert.deepEqual(bus(pinsOn('upduino', LEDS), 'led'), ['41', '39', '40', '27', '32', '35', '31', '37']);
});

test('#9792 a top with no LED_LOW, its LEDs meant at \'1\': the header\'s', () => {
  const gates = id => bus(pinsOn(id, [out('led', 2)], []), 'led');
  assert.deepEqual(['tangnano9k', 'upduino', 'orangecrab'].map(gates), [['25', '26'], ['23', '25'], ['N17', 'M18']]);
});
