// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The ULX3S's second header J2 (#10726): its 28 FPGA pins, its supplies and its 5V output where its maker's board file has them
// (emard/ulx3s ulx3s.kicad_pcb), on the drawing's header; J1 as it was; its pins wired
import '../scripts/web-import-hooks.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTS } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { BOARD_ART } from '../core/circuit-boards.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { resolveBoard } from '../core/devices.js';

const { ulx3sArt } = await import('../web/js/emulator-ulx3s.js');
const TYPES = ['fpga-ulx3s', 'fpga-ulx3s-vga'];
const j2 = (type) => PARTS[type].pins.filter((p) => p.conn === 'J2');
// J2 from the board's bottom edge up, a row its two pins: the outer column's, the inner one's (the board file's nets)
const ROWS = ['3V3', 'GND', 14, 15, 16, 17, 18, 19, 20, '3V3', 'GND', 21, 22, 23, 24, 25, 26, 27, 'GND', '5V'];
// the FPGA's balls, gp[14..27] and gn[14..27] (ulx3s_v20.lpf)
const GP = 'U18 N17 N16 L16 H18 F17 D18 C18 B15 B17 C16 D14 B13 D13'.split(' '), GN = 'U17 P16 M17 L17 H17 G18 E17 D17 C15 C17 D16 E14 C13 E13'.split(' ');

test('#10726 the ULX3S\'s J2: each of its pins in its place, its FPGA\'s ball or a supply; its 5V input not a pin; with VGA too', () => {
  const want = ROWS.flatMap((r, i) => {
    const y = 17 - i;
    if (typeof r === 'number') return [[`GP${r}`, 36, y, GP[r - 14]], [`GN${r}`, 35, y, GN[r - 14]]];
    return r === '5V' ? [[r, 36, y, null]] : [[r, 36, y, null], [r, 35, y, null]];
  });
  const key = (l) => l.map((x) => x.join(' ')).sort();
  for (const type of TYPES) {
    assert.deepEqual(key(j2(type).map((p) => [p.name, p.dx, p.dy, p.loc ?? null])), key(want), type);
    assert.equal(new Set(PARTS[type].pins.filter((p) => p.loc).map((p) => p.loc)).size, PARTS[type].pins.filter((p) => p.loc).length, `${type}: each ball once`);
  }
});

test('#10726 its 5V output gives 5 V and its 3V3 3.3 V, never joined; J1\'s pins where they were', () => {
  const d = PARTS['fpga-ulx3s'], n = (name) => d.pins.filter((p) => p.name === name).map((p) => p.n);
  assert.deepEqual(d.pins.filter((p) => p.name === '5V').map((p) => [p.dir, p.volts, p.supply]), [['vcc', 5, true]]);
  assert.equal(d.bridges.some((b) => b.includes(n('5V')[0])), false);
  const j1 = d.pins.filter((p) => p.conn === 'J1');
  assert.deepEqual([j1.length, j1[0], j1[27].name].map((x) => x.name ?? x), [40, 'GP0', 'GN13']);
  assert.ok(j1.every((p) => p.n <= 40 && p.dx < 2));
});

test('#10726 each of J2\'s pins on a pad of the drawing', () => {
  const { pitch, pin1 } = BOARD_ART.ulx3s;
  const pads = new Set([...ulx3sArt(resolveBoard('ulx3s')).matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="4"/g)].map((m) => `${Math.round(m[1])},${Math.round(m[2])}`));
  assert.equal(j2('fpga-ulx3s').length, 39);
  for (const p of j2('fpga-ulx3s')) {
    const x = Math.round(pin1[0] + p.dx * pitch), y = Math.round(pin1[1] + p.dy * pitch);
    assert.ok([0, -1, 1].some((d) => pads.has(`${x + d},${y}`)), `${p.name} at ${x},${y}`);
  }
});

test("#10726 wires on J2's GP27 and GN27: joined to the board, no warning of a wire that joins nothing", () => {
  const at = (name) => { const p = j2('fpga-ulx3s').find((q) => q.name === name); return [10 + p.dx, 10 + p.dy]; };
  const m = normalizeCircuit({ parts: [{ id: 'F1', type: 'fpga-ulx3s', x: 10, y: 10 }],
    wires: [{ id: 'w1', points: [at('GP27'), [80, 10]] }, { id: 'w2', points: [at('GN27'), [80, 10]] }] });
  const net = circuitNets(m).nets.find((q) => q.wires.includes('w1'));
  assert.deepEqual(net.pins.map((p) => `${p.part}.${p.name}`).sort(), ['F1.GN27', 'F1.GP27']);
  assert.deepEqual(checkCircuit(m).map((d) => d.message ?? d.text).filter((t) => /joins nothing/.test(t)), []);
});

test('#10726 Part info says J2\'s pins, the ADC\'s among them, and the 5V input drawn', () => {
  assert.match(partInfo('fpga-ulx3s').about, /its J2's \(GP14…GP27, GN14…GN27.*GP14…GP17 and GN14…GN17 its ADC's too\).*J2's 5V input drawn, not a pin\.$/);
  assert.match(partInfo('fpga-ulx3s-vga').about, /those of J2 \(GP14…GP27, GN14…GN27\)/);
});
