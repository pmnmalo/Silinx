// The shields (#6321, the assembly model's phase 2; core/circuit-shields.js): the Multi-function Shield on an Arduino
// Uno. Its pins on the Uno's header pins of the same name (joined with no wire); its display driven through its two
// 74HC595 as a sketch's shiftOut drives them (the bytes against the shield's own wiring, an independent reference: the
// segments of 0–9 as the shield's libraries give them); the eye's persistence of a multiplexed display; its LEDs active
// low; its buttons pulled up, pressed to 0; its buzzer active low, a tone measured; unpowered, all off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, partPins } from '../core/circuit-parts.js';
import { circuitNets } from '../core/circuit-net.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { MFS, MFS_PINS, PERSIST_NS, createMfs } from '../core/circuit-shields.js';

// an Uno at (20, 10) and the shield on it; the Uno's pins driven from outside (its program, as a System's node drives them)
const bench = (shield = { x: 20, y: 10 }) => ({ parts: [{ id: 'U1', type: 'arduino-uno', x: 20, y: 10 }, { id: 'SH1', type: 'mfs', ...shield }], wires: [] });
const unoPin = (name) => PARTS['arduino-uno'].pins.find((q) => q.name === name).n;
function running(m = bench()) {
  const ext = ['D3', 'D4', 'D7', 'D8', 'D10', 'D11', 'D12', 'D13'].map((s) => `U1.${unoPin(s)}`);
  const sim = createCircuitSim(m, { external: ext });
  sim.run();
  const out = (s, v) => { sim.drive(`U1.${unoPin(s)}`, v); sim.run(); };
  const shiftOut = (byte) => { for (let b = 7; b >= 0; b--) { out('D8', (byte >> b) & 1 ? '1' : '0'); out('D7', '1'); out('D7', '0'); } };
  // (the shield's libraries' write: the segments, then the digit's select, latched)
  const digit = (segments, select) => { out('D4', '0'); shiftOut(segments); shiftOut(select); out('D4', '1'); };
  return { sim, out, digit };
}
// the shields' libraries' segments of 0–9 (active low: bit 0 a … bit 6 g, bit 7 dp) and digits' selects
const SEG = [0xC0, 0xF9, 0xA4, 0xB0, 0x99, 0x92, 0x82, 0xF8, 0x80, 0x90], SELECT = [0xF1, 0xF2, 0xF4, 0xF8];
// a digit's lit segments as 'abcdefg' letters
const letters = (d) => d.slice(0, 7).map((v, i) => (v === 'on' ? 'abcdefg'[i] : '')).join('');
const SHAPES = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];

test('#6321 the Multi-function Shield\'s pins: the Uno\'s header pins of the same name, joined on the Uno with no wire', () => {
  assert.deepEqual(MFS.pins.map((q) => q.name), MFS_PINS);
  for (const q of MFS.pins) {
    const u = PARTS['arduino-uno'].pins.find((x) => x.name === q.name);
    assert.deepEqual([q.dx, q.dy], [u.dx, u.dy], q.name);
  }
  const nets = circuitNets(bench());
  for (const q of MFS.pins) assert.equal(nets.pinNet.get(`SH1.${q.n}`), nets.pinNet.get(`U1.${unoPin(q.name)}`), q.name);
  // (off the Uno: joined to nothing)
  const off = circuitNets(bench({ x: 60, y: 10 }));
  for (const q of MFS.pins) assert.notEqual(off.pinNet.get(`SH1.${q.n}`), off.pinNet.get(`U1.${unoPin(q.name)}`), q.name);
  assert.equal(partPins({ id: 'SH1', type: 'mfs', x: 20, y: 10 }).length, MFS_PINS.length);
});

test('#6321 its display: each digit as the shield\'s libraries write it, 0–9 on each of the four; seen with the eye\'s persistence', () => {
  const { sim, digit } = running();
  for (let k = 0; k < 4; k++) for (let v = 0; v < 10; v++) {
    digit(SEG[v], SELECT[k]);
    assert.equal(letters(sim.shields().SH1.digits[k]), SHAPES[v], `digit ${k + 1} shows ${v}`);
  }
  // (1, 2, 3, 4 multiplexed: all four seen while each is refreshed within the persistence)
  for (let k = 0; k < 4; k++) digit(SEG[k + 1], SELECT[k]);
  assert.deepEqual(sim.shields().SH1.digits.map(letters), SHAPES.slice(1, 5));
  assert.deepEqual(sim.shields().SH1.raw, { segments: SEG[4], select: SELECT[3] });
  // (the decimal point: bit 7 at 0)
  digit(SEG[0] & 0x7f, SELECT[0]);
  assert.equal(sim.shields().SH1.digits[0][7], 'on');
});

test('#6321 the persistence: a digit no longer refreshed fades, the one latched stays lit', () => {
  const m = createMfs();
  const shift = (byte) => { for (let b = 7; b >= 0; b--) m.clock((byte >> b) & 1); };
  shift(SEG[8]); shift(SELECT[0]); m.latch(0);
  shift(SEG[1]); shift(SELECT[1]); m.latch(1e6);
  assert.deepEqual(m.state(2e6).digits.map(letters), ['abcdefg', 'bc', '', '']);
  assert.deepEqual(m.state(1e6 + PERSIST_NS + 1).digits.map(letters), ['', 'bc', '', '']);
  m.reset(0);
  assert.deepEqual(m.state(0).digits.map(letters), ['', '', '', '']);
});

test('#6321 its LEDs active low, its buttons pulled up and pressed to 0, its buzzer active low', () => {
  const { sim, out } = running();
  // (D13…D10 not driven: the LEDs off)
  assert.deepEqual(sim.leds().SH1, ['off', 'off', 'off', 'off']);
  out('D13', '0'); out('D10', '0'); out('D12', '1');
  assert.deepEqual(sim.leds().SH1, ['on', 'off', 'off', 'on']);
  // (A1…A3 at 1 by their pull-ups; S2 pressed: A2 at 0)
  const a = (s) => sim.pin('U1', unoPin(s));
  assert.deepEqual(['A1', 'A2', 'A3'].map(a), ['1', '1', '1']);
  sim.set('SH1', true, 1); sim.run();
  assert.deepEqual(['A1', 'A2', 'A3'].map(a), ['1', '0', '1']);
  sim.set('SH1', false, 1); sim.run();
  assert.equal(a('A2'), '1');
  // (the buzzer: silent with D3 not driven or at 1, its own tone with D3 at 0)
  assert.equal(sim.buzzers().SH1.sounding, false);
  out('D3', '0');
  assert.deepEqual(sim.buzzers().SH1, { sounding: true, hz: 2300, how: 'on' });
  out('D3', '1');
  assert.equal(sim.buzzers().SH1.sounding, false);
});

test('#6321 off the Uno (unpowered): its display and buzzer off, its LEDs off', () => {
  const m = bench({ x: 60, y: 10 });
  const sim = createCircuitSim(m);
  sim.run();
  assert.deepEqual(sim.shields().SH1.digits.map(letters), ['', '', '', '']);
  assert.equal(sim.buzzers().SH1.sounding, false);
  assert.deepEqual(sim.leds().SH1, ['off', 'off', 'off', 'off']);
});

test('#6321 placed or moved near an Uno, the shield goes onto it; the Uno moved carries it; off the board, its own place', async () => {
  const E = await import('../core/circuit-edit.js');
  const { setBuildChannel } = await import('../core/build-channel.js');
  setBuildChannel('dev');
  let m = { parts: [{ id: 'U1', type: 'arduino-uno', x: 20, y: 10 }], wires: [] };
  // (dropped 2 steps off: onto the Uno; 4 off: where it was dropped)
  const a = E.addPart(m, { type: 'mfs', at: [22, 9] });
  assert.equal(a.error, undefined);
  assert.deepEqual([a.model.parts[1].x, a.model.parts[1].y], [20, 10]);
  assert.deepEqual(E.addPart(m, { type: 'mfs', at: [24, 10] }).model.parts.slice(1).map((p) => [p.x, p.y]), [[24, 10]]);
  m = a.model;
  // (the Uno moved: the shield with it, still on it)
  const mv = E.movePart(m, 'U1', [30, 15]);
  assert.equal(mv.error, undefined);
  assert.deepEqual(mv.model.parts.map((p) => [p.id, p.x, p.y]), [['U1', 30, 15], ['SH1', 30, 15]]);
  // (the shield moved off and back near: onto the Uno again, not refused as landing on its leads)
  const off = E.movePart(m, 'SH1', [50, 10]);
  assert.deepEqual([off.model.parts[1].x, off.model.parts[1].y], [50, 10]);
  const back = E.movePart(off.model, 'SH1', [21, 11]);
  assert.equal(back.error, undefined);
  assert.deepEqual([back.model.parts[1].x, back.model.parts[1].y], [20, 10]);
  // (an LED's leads on the Uno's header still refused, #5162)
  const led = E.addPart(m, { type: 'led', at: [60, 60] });
  const q = PARTS['arduino-uno'].pins.find((x) => x.name === 'D2');
  assert.match(E.movePart(led.model, led.id, [20 + q.dx, 10 + q.dy]).error, /would land on the leads of U1/);
});

test('#6321 the display read as text: digits, a decimal point, a blank, an unknown pattern', async () => {
  const { displayText } = await import('../core/circuit-shields.js');
  const { sim, digit } = running();
  for (let k = 0; k < 4; k++) digit(SEG[[1, 2, 3, 4][k]] & (k === 1 ? 0x7f : 0xff), SELECT[k]);
  assert.equal(displayText(sim.shields().SH1.digits), '12.34');
  const on = (letters) => Array.from({ length: 8 }, (_, i) => (letters.includes('abcdefg.'[i]) ? 'on' : 'off'));
  assert.equal(displayText([on(''), on('g'), on('abcefg'), on('ab')]), ' -A?');
});
