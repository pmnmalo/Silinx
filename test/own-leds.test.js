// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An example's LEDs on the board's own first (#9792, the maintainer's decision), on every board that has some: led's first bits
// on them, the others on the header; the display on pins of its own, none left out, no pin twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { boardAutoAssign } from '../packages/silinx-fpga/src/parts.js';
import { boardWiring } from '../core/emulate.js';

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
    if (!led || !/breadboard/.test(led.label) || !own.length) continue;
    const pins = bus(pinsOn(id, LEDS), 'led');
    assert.ok(own.some(r => pins.slice(0, r.pins.length).join() === r.pins.slice(0, 8).join()), `${id}: ${pins}`);
    seen.push(id);
  }
  for (const id of ['tangnano9k', 'tangnano4k', 'tangnano1k', 'tangnano20k', 'tangprimer20k', 'tangprimer25k', 'tangprimer25k-vga', 'tangnano4k-vga', 'upduino', 'orangecrab', 'colorlight-i5']) assert.ok(seen.includes(id), id);
});

test('#9792 with a display: the LEDs and the display on pins of their own, the display whole', () => {
  const want = {
    tangnano9k: [['10', '11', '13', '14', '15', '16', '33', '34'], ['80'], ['79', '77', '76', '75']],
    tangnano4k: [['10', '29', '28', '27', '23', '22', '21', '20'], ['30'], ['35', '34', '32', '31']],
    tangnano1k: [['9', '11', '10', '19', '20', '34', '35', '42'], ['45'], ['31', '30', '29', '15']],
    tangprimer25k: [['E8', 'D7', 'B11', 'C11', 'G10', 'D10', 'B10', 'C10'], ['L2'], ['K4', 'J4', 'G1', 'G2']],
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

test('#9792 the 1K\'s eight LEDs of a top with no LED_LOW: the header\'s whole, its anodes then on its RGB LED\'s lines, where they were; gates\' on the 4K\'s and the 25K\'s own, active high as the header\'s', () => {
  const pins = pinsOn('tangnano1k', [...LEDS, ...DISPLAY], []);
  assert.deepEqual([bus(pins, 'led').slice(0, 3), bus(pins, 'an')], [['31', '30', '29'], ['9', '11', '10', '15']]);
  assert.equal(new Set(Object.values(pins)).size, Object.keys(pins).length);
  const gates = id => bus(pinsOn(id, [out('led', 2)], []), 'led');
  assert.deepEqual(['tangnano4k', 'tangprimer25k', 'tangnano1k'].map(gates), [['10', '29'], ['E8', 'D7'], ['31', '30']]);
});

test('#9792 on the bench: a new project\'s point and anodes are its display\'s, not the header\'s LEDs on the same pins; those of a project made before, on the board\'s LEDs\' lines, too, each once', () => {
  const parts = (id, pins) => {
    const ports = [['led', 8], ['seg', 7], ['dp', 1], ['an', 4]].map(([name, w]) => ({ name, dir: 'out', sig: { t: { w, left: w - 1, right: 0, desc: true, kind: 'logic', scalar: w === 1 } } }));
    const { bits } = boardWiring({ ports, assignments: Object.fromEntries(Object.entries(pins).map(([k, loc]) => [k, { loc }])), board: resolveBoard(id) });
    // (the board's own LED on a display's line is lit by it too, #10299: not one of the header's)
    return ['dp', 'an'].map(p => bits.filter(b => b.port === p && (b.kind !== 'led' || b.res.place)).map(b => `${b.kind}${b.idx}`).sort().join(' '));
  };
  const whole = ['dp0', 'an0 an1 an2 an3'];
  for (const id of ['tangnano4k', 'tangnano1k']) {
    assert.deepEqual(parts(id, pinsOn(id, [...LEDS, ...DISPLAY])), whole, id);
    const old = { ...pinsOn(id, DISPLAY), ...(id === 'tangnano4k' ? { dp: '10' } : { 'an<0>': '9', 'an<1>': '11', 'an<2>': '10' }) };
    assert.deepEqual(parts(id, old), whole, `${id}, made before`);
  }
});
