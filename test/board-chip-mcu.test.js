// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Show inside's microcontroller boards (#8225, core/board-chip-mcu.js): each one's chip and its fixed wiring, against the
// boards' pin maps written out here from their schematics (an independent reference): each header pin of the board's its
// one chip's pin, the board's own parts' wires, every point on the drawing, no wire across the chip's body.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MCU_CHIP, hasMcuChip, mcuWiring, mcuPoints, mcuInsideData, mcuInsideLines } from '../core/board-chip-mcu.js';
import { partDef } from '../core/circuit-parts.js';
import { BOARD_ART } from '../core/circuit-boards.js';
import { routeWires } from '../core/board-chip-route.js';
import { mcuBoard } from '../core/system-doc.js';

// the Arduino Uno R3's and Nano's schematics: each ATmega328P port pin's Arduino pin
const ARDUINO = { PD0: 'D0', PD1: 'D1', PD2: 'D2', PD3: 'D3', PD4: 'D4', PD5: 'D5', PD6: 'D6', PD7: 'D7', PB0: 'D8', PB1: 'D9',
  PB2: 'D10', PB3: 'D11', PB4: 'D12', PB5: 'D13', PC0: 'A0', PC1: 'A1', PC2: 'A2', PC3: 'A3', PC4: 'A4', PC5: 'A5' };
// (the ATmega328P datasheet's TQFP-32 pins by number)
const TQFP32 = { 1: 'PD3', 3: 'GND', 4: 'VCC', 7: 'PB6', 12: 'PB0', 17: 'PB5', 19: 'ADC6', 22: 'ADC7', 23: 'PC0', 29: 'PC6', 30: 'PD0', 32: 'PD2' };

test('#8225 the Arduinos: each of the board\'s pins its one chip\'s pin, as their schematics; its own parts\' wires', () => {
  for (const id of ['arduino-uno', 'arduino-nano']) {
    const d = partDef(id), w = mcuWiring(d);
    assert.ok(hasMcuChip(d), id);
    const to = (pin) => w.wires.filter((x) => x.pin === pin).map((x) => x.name);
    for (const [pin, name] of Object.entries(ARDUINO)) assert.ok(to(pin).includes(name), `${id}: ${pin} → ${name}`);
    // (each of the board's program pins one wire's, one chip's pin's)
    for (const p of mcuBoard(id).pins) assert.equal(w.wires.filter((x) => x.name === p).length, 1, `${id}: ${p}`);
    assert.deepEqual(to('PB5'), ['D13', 'L'], id);
    assert.deepEqual(to('PB6'), ['XTAL1'], id);
  }
  const uno = mcuWiring(partDef('arduino-uno')), nano = mcuWiring(partDef('arduino-nano'));
  assert.deepEqual([uno.chip, uno.wires.length, uno.pins.length], [{ device: 'ATMEGA328P', package: 'PDIP28' }, 33, 28]);
  assert.deepEqual([nano.chip, nano.wires.length, nano.pins.length], [{ device: 'ATMEGA328P', package: 'TQFP32' }, 31, 32]);
  // (the Uno's: its USB serial chip on D0 and D1, its reset; A4 and A5 its SDA and SCL too)
  const on = (w, pin) => w.wires.filter((x) => x.pin === pin).map((x) => x.name);
  assert.deepEqual([on(uno, 'PD0'), on(uno, 'PD1'), on(uno, 'PC6'), on(uno, 'PC4'), on(uno, 'PC5')], [['D0', '16U2 TX'], ['D1', '16U2 RX'], ['RESET', 'RESET button'], ['A4', 'SDA'], ['A5', 'SCL']]);
  // (the Nano's: its A6 and A7 the TQFP's ADC6 and ADC7; its TQFP's pins by number)
  assert.deepEqual([on(nano, 'ADC6'), on(nano, 'ADC7'), on(nano, 'PC6')], [['A6'], ['A7'], ['RST', 'RST button']]);
  for (const [n, name] of Object.entries(TQFP32)) assert.equal(nano.pins[n - 1][0], name, `TQFP-32 pin ${n}`);
  // (the supply's wires red, the parts' by their kind)
  assert.deepEqual(uno.wires.filter((x) => x.dir === 'pwr').map((x) => `${x.pin} ${x.name}`), ['VCC 5V', 'GND GND', 'AVCC 5V', 'AREF AREF']);
  assert.equal(uno.wires.find((x) => x.name === 'L').dir, 'out');
  assert.equal(mcuWiring(partDef('fpga-basys2')), null);
});

test('#8225 each microcontroller board drawn with its chip: its chip and its points on its drawing, no wire across the chip', () => {
  for (const [id, c] of Object.entries(MCU_CHIP)) {
    const d = partDef(id), w = mcuWiring(d), a = BOARD_ART[id], r = c.chip, at = mcuPoints(d, w);
    const inArt = (x, y) => x >= 0 && y >= 0 && x <= a.w && y <= a.h;
    assert.ok(inArt(r.x, r.y) && inArt(r.x + r.w, r.y + r.h), `${id}: its chip on its drawing`);
    at.forEach((p, n) => assert.ok(Number.isFinite(p.x) && inArt(p.x, p.y), `${id}: ${w.wires[n].name}'s point on its drawing`));
    // (its pins on its body's edges)
    for (const [name, [x, y]] of w.pins) assert.ok(x === r.x || x === r.x + r.w || y === r.y || y === r.y + r.h || Math.abs(x - r.x) < 1e-9 || Math.abs(y - r.y - r.h) < 1e-9, `${id}: ${name} on an edge`);
    const paths = routeWires(r, w.wires.map((x, n) => ({ from: x.from, to: at[n] })));
    const inside = (x, y) => x > r.x + 0.5 && x < r.x + r.w - 0.5 && y > r.y + 0.5 && y < r.y + r.h - 0.5;
    paths.forEach((p, n) => {
      assert.ok(p.every((q, i) => !i || q[0] === p[i - 1][0] || q[1] === p[i - 1][1]), `${id}: ${w.wires[n].pin}'s wire horizontal and vertical`);
      for (let i = 1; i < p.length - 1; i++) for (let t = 0; t <= 1; t += 0.05) {
        assert.ok(!inside(p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t), `${id}: ${w.wires[n].pin} → ${w.wires[n].name} across the chip`);
      }
    });
  }
});

test('#8225 a circuit\'s microcontroller boards: their wiring, a line each', () => {
  const m = { parts: [{ id: 'A1', type: 'arduino-nano', label: 'nano' }, { id: 'B1', type: 'fpga-basys2' }] };
  assert.deepEqual(Object.keys(mcuInsideData(m)), ['A1']);
  const [line, ...rest] = mcuInsideLines(m);
  assert.deepEqual(rest, []);
  assert.match(line, /^Inside nano \(Arduino Nano\): ATMEGA328P TQFP32, its pins wired by the board: PD3 → D3; PD4 → D4; GND → GND; VCC → 5V; /);
  assert.match(line, /; PC6 → RST, RST button; PD0 → D0; PD1 → D1; PD2 → D2$/);
  assert.deepEqual(mcuInsideLines({ parts: [] }), []);
});
