// The micro:bit's compass (#7097, core/microbit-sense.js headingOf, core/microbit-python.js compass): its heading
// tilt-compensated, against an independent reference (the board turned to a heading, pitched and rolled by rotation
// matrices, the Earth's field and the way down seen on its axes); its program's reads (get_x/y/z, get_field_strength,
// heading, calibrate, is_calibrated, clear_calibration); the emulated board's state.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/system-run.js';
import { headingOf, senseValue, MICROBIT_SENSES, MicrobitInputs } from '../core/microbit-sense.js';
import { microbitBoard, microbitState, setMicrobitInput } from '../core/system-emu-microbit.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

// (the reference: the world's axes east, north, up; the board's x to its right, y to its logo, z out of its display; turned
// to `heading` degrees clockwise from the north, its logo raised `pitch` degrees, its right side lowered `roll` degrees)
const rad = d => d * Math.PI / 180;
function boardAxes(heading, pitch, roll) {
  const h = rad(heading), p = rad(pitch), r = rad(roll);
  // flat: y = (sin h, cos h, 0), x = (cos h, -sin h, 0), z = (0, 0, 1); pitch about x, then roll about the pitched y
  const rot = (v, k, a) => {   // v rotated about the unit axis k by a (Rodrigues)
    const c = Math.cos(a), s = Math.sin(a), d = v[0] * k[0] + v[1] * k[1] + v[2] * k[2];
    const x = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
    return v.map((vi, i) => vi * c + x[i] * s + k[i] * d * (1 - c));
  };
  let x = [Math.cos(h), -Math.sin(h), 0], y = [Math.sin(h), Math.cos(h), 0], z = [0, 0, 1];
  y = rot(y, x, p); z = rot(z, x, p);
  x = rot(x, y, r); z = rot(z, y, r);
  return { x, y, z };
}
const on = (v, a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
// the sensed values of the board so: the accelerometer the way down (1024 mg), the field 44 µT dipping 52° to the north
function sensed(heading, pitch = 0, roll = 0, field = [0, 27000, -35000]) {
  const { x, y, z } = boardAxes(heading, pitch, roll), down = [0, 0, -1024];
  return { ACCEL_X: on(down, x), ACCEL_Y: on(down, y), ACCEL_Z: on(down, z), MAG_X: on(field, x), MAG_Y: on(field, y), MAG_Z: on(field, z) };
}

test('#7097 the heading: flat, the logo to each point of the compass; tilted, pitched and rolled, the same heading', () => {
  assert.deepEqual([0, 45, 90, 135, 180, 225, 270, 315].map(h => headingOf(sensed(h))), [0, 45, 90, 135, 180, 225, 270, 315]);
  for (const [h, p, r] of [[30, 20, 0], [100, -35, 15], [200, 10, -40], [300, 60, 25], [359, -20, 30], [0, 45, 45]])
    assert.ok(Math.abs(((headingOf(sensed(h, p, r)) - h + 540) % 360) - 180) <= 1, `${h}° pitched ${p}°, rolled ${r}°: ${headingOf(sensed(h, p, r))}`);
  // (at rest: the logo to the north; no accelerometer reading (a free fall): taken flat; no horizontal field: 0; the southern
  // hemisphere's field dipping up: the same heading)
  const rest = Object.fromEntries(Object.entries(MICROBIT_SENSES).map(([k, d]) => [k, d.rest]));
  assert.deepEqual([headingOf(rest), headingOf({ ...sensed(90), ACCEL_X: 0, ACCEL_Y: 0, ACCEL_Z: 0 }), headingOf({ ...rest, MAG_X: 0, MAG_Y: 0, MAG_Z: -40000 }), headingOf(sensed(250, 10, 5, [0, 20000, 30000]))], [0, 90, 0, 250]);
  assert.deepEqual([senseValue('MAG_X', '-1234.4'), senseValue('MAG_Z', 100000)], [-1234, 100000]);
  assert.throws(() => senseValue('MAG_Y', -100001), { message: 'MAG_Y\'s value: from -100000 to 100000 nT' });
  // (the engine's side: its bridge's heading, the inputs applied first)
  const m = new MicrobitInputs();
  for (const [k, v] of Object.entries(sensed(180))) m.sensed(k, v);
  let taken = 0;
  assert.deepEqual([m.bridge(() => taken++).compass_heading(), taken], [180, 1]);
});

const SYS = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'mb', kind: 'mcu', board: 'microbit-v2', lang: 'micropython', firmware: 'mb/main.py', interfaces: [] }], links: [] };

test('#7097 its program reads the compass: its field, its strength, its heading (calibrated at once, no game), the board turned', async () => {
  const py = ['from microbit import *', 'print(compass.is_calibrated(), compass.get_x(), compass.get_y(), compass.get_z(), compass.get_field_strength())',
    'print(compass.heading(), compass.is_calibrated())', 'compass.clear_calibration()', 'print(compass.is_calibrated())', 'compass.calibrate()',
    'print(compass.is_calibrated(), running_time())', 'sleep(5)', 'print(compass.heading(), compass.get_x(), compass.get_y())', ''].join('\n');
  const r = await prepareSystem(SYS, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  r.sim.run(2e9);
  for (const [k, v] of [['MAG_X', -19092], ['MAG_Y', -19092]]) r.sim.nodes.get('mb').control('setSense', k, v);
  r.sim.run(10e9);
  const rep = systemReport(r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.equal(rep.terminals['mb.repl'], ['False 0 27000 -35000 44204', '0 True', 'False', 'True 0', '135 -19092 -19092', ''].join('\n'));
});

test('#7097 the emulated board: the compass\'s sensors its inputs, at rest; its heading in its state; a value out of range refused', () => {
  const sim = { nodes: new Map([['mb', { control: (...a) => sent.push(a) }]]) }, sent = [];
  const b = microbitBoard({ id: 'mb' }, { pins: ['P0'] }, new Set());
  assert.deepEqual(b.inputs.filter(i => /^MAG_/.test(i.pin)).map(i => [i.pin, i.kind, i.min, i.max]), [['MAG_X', 'sense', -100000, 100000], ['MAG_Y', 'sense', -100000, 100000], ['MAG_Z', 'sense', -100000, 100000]]);
  assert.deepEqual([b.senses.MAG_X, b.senses.MAG_Y, b.senses.MAG_Z], [0, 27000, -35000]);
  setMicrobitInput(sim, b, 'MAG_X', 27000);
  setMicrobitInput(sim, b, 'MAG_Y', 0);
  assert.deepEqual(sent, [['setSense', 'MAG_X', 27000], ['setSense', 'MAG_Y', 0]]);
  assert.equal(microbitState(sim, { ...b, outputs: [] }, () => 0).heading, 270);
  assert.throws(() => setMicrobitInput(sim, b, 'MAG_Z', 1e6), { message: 'MAG_Z\'s value: from -100000 to 100000 nT' });
});
