// Every board of the bench with pins to wire powers the breadboard (#10771, docs/SPECIFICATION.md): a supply and a ground
// among them. The ULX3S's J1 and the MachXO3LF Starter Kit's J6 and J8: their supply and ground pins where their makers'
// documents put them (emard/ulx3s gpio.sch and power.sch; Lattice FPGA-EB-02036, its tables of J6 and J8), their FPGA pins
// unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTS } from '../core/circuit-parts.js';

const supplies = (type) => PARTS[type].pins.filter((p) => p.supply);

// (its wirable pins: a board with none but its own devices', the Spartan-3E Starter's, powers nothing)
const wirable = (d) => d.pins.filter((p) => !p.onboard);

test('#10771 every board with pins to wire has a supply and a ground among them, each supply\'s pins joined', () => {
  const boards = Object.values(PARTS).filter((d) => d.kind === 'board' && wirable(d).length);
  assert.ok(boards.length > 40, `${boards.length} boards`);
  // (but the Cmod S6, #10748: of its 48 pins, by Digilent's schematic, VU is the input of a 5 to 15 V supply and none gives one)
  assert.deepEqual(boards.filter((d) => !['vcc', 'gnd'].every((dir) => wirable(d).some((p) => p.supply && p.dir === dir))).map((d) => d.type), ['fpga-cmod-s6']);
  const s6 = wirable(PARTS['fpga-cmod-s6']);
  assert.deepEqual(s6.filter((p) => p.dir !== 'board').map((p) => [p.n, p.name, p.dir, Boolean(p.supply)]), [[24, 'VU', 'nc', false], [25, 'GND', 'gnd', true]]);
});

// name, column, row, volts: from GP0, and from J6's pin 1
// (its J2's too, on columns 36 and 35, with its 5V output, #10726)
const ULX3S = [[0, 1, [-2, 7, 17], [-1, 8, 16]], [36, 35, [8, 17], [-1, 7, 16]]].flatMap(([a, b, vcc, gnd]) => [...vcc.flatMap((y) => [['3V3', a, y, 3.3], ['3V3', b, y, 3.3]]), ...gnd.flatMap((y) => [['GND', a, y, null], ['GND', b, y, null]])]).concat([['5V', 36, -2, 5]]);
const J = (dy, vcc, gnd) => [...vcc.map((n) => ['3V3', n, 3.3]), ...gnd.map((n) => ['GND', n, null])].map(([s, n, v]) => [s, -Math.floor((n - 1) / 2) || 0, (n - 1) % 2 + dy, v]);
// (J8's row from its own FPGA pins', wherever the board's drawing has it, #10763)
const J8 = PARTS['fpga-machxo3-sk'].pins.find((p) => p.name === 'J8_3').dy;
const MACHXO3 = [...J(0, [1, 2], [11, 12, 21, 22]), ...J(J8, [1, 2], [11, 12])];
const sorted = (l) => l.map((x) => JSON.stringify(x)).sort();

for (const [type, want, last] of [['fpga-ulx3s', ULX3S, ['GN27', [[1, 28], [41, 68]]]], ['fpga-machxo3-sk', MACHXO3, ['J8_16', [[1, 34]]]]]) {
  test(`#10771 ${type}: its supply and ground pins, their volts and places; its FPGA pins as they were; its VGA variant\'s, those its module leaves free`, () => {
    const d = PARTS[type], own = wirable(d).filter((p) => !p.supply), place = (p) => [p.name, p.dx, p.dy, p.volts ?? null];
    assert.deepEqual(sorted(supplies(type).map(place)), sorted(want));
    // (the FPGA pins first, their numbers kept; the ULX3S's J2's after J1's supplies)
    assert.deepEqual([own.map((p) => p.n), own.at(-1).name], [last[1].flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)), last[0]]);
    const vga = supplies(`${type}-vga`).map(place).map((x) => JSON.stringify(x)), all = new Set(sorted(want));
    assert.deepEqual(vga.filter((x) => !all.has(x)), []);
    for (const t of [type, `${type}-vga`]) {
      const of = (name) => supplies(t).filter((p) => p.name === name).map((p) => p.n);
      // (each supply's pins one net inside the board; no two pins on one place, no number twice)
      assert.deepEqual(PARTS[t].bridges.map((b) => b.join('-')).sort(), ['3V3', 'GND'].flatMap((name) => of(name).slice(1).map((n) => `${of(name)[0]}-${n}`)).sort(), t);
      assert.equal(new Set(wirable(PARTS[t]).map((p) => `${p.dx},${p.dy}`)).size, wirable(PARTS[t]).length, t);
      assert.equal(new Set(PARTS[t].pins.map((p) => p.n)).size, PARTS[t].pins.length, t);
    }
  });
}
