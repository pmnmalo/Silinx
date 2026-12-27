// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Four boards' drawings corrected by their makers' documents: the Cmod S6's connector J4, its chips, its LED LD5 and BTN1 (#10827:
// Digilent's schematic 500-282 and reference manual), the ULX3S's LEDs' colours and its buttons F1 and F2 (#10725: its PCB), the
// Tang Primer 25K's FPGA and crystal (#10728: its maker's picture), the GateMate board's reset button (#10729: DS1003, table 2.3).
// A circuit saved before keeps its wires on the buttons that moved, and on the clock.
import '../scripts/web-import-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { boardConstraintsFile } from '../core/board-constraints.js';
import { findBoard } from '../server/devices.js';

const { cmodS6Art, cmodS6Places } = await import('../web/js/emulator-cmod-s6.js');
const { ulx3sPlaces } = await import('../web/js/emulator-ulx3s.js');
const { tangprimer25kArt } = await import('../web/js/emulator-tangprimer25k.js');
const { gatemateEvbArt } = await import('../web/js/emulator-gatemate-evb.js');
const texts = (art) => [...art.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"[^>]*>([^<]*)</g)].map(([, x, y, t]) => [t, +x, +y]);
const at = (places, kind, k) => places.find((p) => p.kind === kind && p.k === k);

test('#10827 the Cmod S6: J4\'s six pads, 0.1 inch apart, the USB controller IC3, no flash and no crystal on its top, REV A by the FPGA, LD5 by the USB, BTN1 beside J4', () => {
  const b = findBoard('cmod-s6'), art = cmodS6Art(b), t = new Map(texts(art).map(([s, x, y]) => [s, [x, y]]));
  const pads = [...art.matchAll(/<circle cx="910" cy="(\d+)" r="8"/g)].map((m) => +m[1]);
  assert.equal(pads.length, 6);
  assert.ok(pads.every((y, i) => !i || y - pads[i - 1] === 36), pads.join());
  assert.deepEqual(['IC3', 'IC5', 'QSPI', '8MHz'].map((s) => t.has(s)), [true, false, false, false]);
  assert.ok(t.get('REV A')[0] > 576 && t.get('REV A')[0] < 666 && t.get('REV A')[1] > 160, 'between the FPGA and the LEDs, near the lower pins');
  assert.ok(t.get('LD5')[0] < 70 && t.get('LD5')[1] > 158 && t.get('LD5')[1] < t.get('25')[1], 'under the USB, by pin 25');
  const [b0, b1] = [0, 1].map((k) => at(cmodS6Places(b), 'btn', k));
  assert.ok(b1.x > 860 && b1.x + 26 < 902 && b1.y === b0.y, `${b1.x}`);
});

test('#10725 the ULX3S\'s LEDs D0 to D7 red, orange, green, blue and again; F1 and F2 11.4 and 22.9 mm from its left edge', () => {
  for (const id of ['ulx3s', 'ulx3s-vga']) {
    const p = ulx3sPlaces(findBoard(id));
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((k) => at(p, 'led', k).colour), ['red', 'orange', 'green', 'blue', 'red', 'orange', 'green', 'blue'], id);
    assert.deepEqual([0, 1].map((k) => at(p, 'btn', k).x / 10), [11.4, 22.9], id);   // (10 pixels a millimetre)
  }
  // (each colour lit has its own, no two the same: red the LEDs' own rule)
  const css = fs.readFileSync(new URL('../web/css/circuit-editor.css', import.meta.url), 'utf8');
  const lit = ['', '.circ-bd-orange', '.circ-bd-green', '.circ-bd-blue'].map((c) => css.split('\n').find((l) => l.startsWith(`.circuit-editor .circ-bd-led.circ-bd-on${c} {`))?.match(/fill: (#\w+)/)?.[1]);
  assert.ok(lit.every(Boolean) && new Set(lit).size === 4, lit.join());
});

test('#10728 the Tang Primer 25K\'s FPGA turned 45 degrees on its module, its debugger\'s crystal 26 MHz', () => {
  const art = tangprimer25kArt(), g = art.match(/<g transform="rotate\(45 ([\d.]+) ([\d.]+)\)">(.*?)<\/g>/s);
  assert.match(g?.[3] ?? '', /GW5A-LV25/);
  const t = texts(art).map(([s]) => s);
  assert.ok(t.includes('26.000') && !t.includes('24MHz'));
});

test('#10729 the GateMate board\'s reset button SW2 with its red cap, SW3 with none', () => {
  const art = gatemateEvbArt(findBoard('gatemate-evb'));
  const cap = (x, y) => art.match(new RegExp(`<circle cx="${x}" cy="${y}" r="11" fill="(#\\w+)"`))?.[1];
  assert.equal(cap(31, 340), '#c8302a');
  assert.equal(cap(1028, 363), undefined);
});

test('#10827 #10725 a circuit saved before: its wires on BTN1, the clock, F1 and F2 still theirs, the board turned or not; read again, the same; no warnings but the wires\' loose ends\'', () => {
  // (the places before, by hand: the drawing's point less its pin 1, by its pitch)
  const was = { 'fpga-cmod-s6': { CLK: [334 / 36, 149 / 36], BTN1: [838 / 36, 90 / 36] },
    'fpga-ulx3s': { BTN0: [(100 - 13) / 25.4, (266 - 62.8) / 25.4], BTN1: [(224 - 13) / 25.4, (266 - 62.8) / 25.4] } };
  for (const [type, pins] of Object.entries(was)) for (const rot of [0, 1, 2, 3]) {
    const wires = Object.values(pins).map(([x, y], i) => {
      for (let k = 0; k < rot; k++) [x, y] = [-y, x];
      return { id: `w${i}`, points: [[100 + x, 50 + y].map((v) => Math.round(v * 100) / 100), [300 + i, 300]] };
    });
    const m = normalizeCircuit({ parts: [{ id: 'F1', type, x: 100, y: 50, ...(rot ? { rot } : {}) }], wires });
    assert.deepEqual(wires.map((w) => circuitNets(m).nets.find((n) => n.wires.includes(w.id)).pins.map((p) => p.name).join()), Object.keys(pins), `${type} ${rot}`);
    assert.deepEqual(normalizeCircuit(m), m, type);
    assert.deepEqual(checkCircuit(m).map((d) => d.message), wires.map((w, i) => `The wire w${i}'s end (${300 + i},300) joins nothing`), type);
  }
});

test('#10827 the Cmod S6\'s description by Digilent\'s schematic 500-282: its FPGA, clock, LEDs, buttons and flash marked verified, the programmer\'s names not; the UCF of a new project as it was, no pull in it', () => {
  const b = findBoard('cmod-s6'), DIP = 'P5,N5,N6,P7,P12,N12,L14,L13,K14,K13,J14,J13,H14,H13,F14,F13,G14,G13,E14,E13,D14,D13,C13,A3,B3,A2,B1,C1,D1,D2,E1,E2,F1,F2,H1,H2,G1,G2,J1,J2,K1,K2,L1,L2,M1,M2';
  assert.deepEqual([b.device, b.speedVerified], [{ family: 'spartan6', part: 'xc6slx4', package: 'cpg196', speed: '-2' }, true]);
  assert.match(b.source, /500-282/);
  assert.deepEqual(b.resources.map((r) => [r.name, r.pins.join(), r.verified, r.pull]), [['clk', 'N8', true, undefined], ['led', 'N3,P3,N4,P4', true, undefined], ['btn', 'P8,P9', true, undefined],
    ['pio', DIP, true, undefined]]);   // (#10748)
  assert.deepEqual([b.flash.type, b.flash.part, b.flash.sizeMbit, b.flash.verified], ['spi', 'S25FL128S', 128, true]);
  assert.deepEqual([b.programmer.tools.djtgcfg.verified, b.programmer.tools.openFPGALoader.verified], [false, false]);
  const port = (name, dir, width) => ({ name, dir, width, msb: width > 1 ? width - 1 : null, lsb: width > 1 ? 0 : null });
  const { text } = boardConstraintsFile('top', [port('clk', 'in', 1), port('led', 'out', 4), port('btn', 'in', 2)], b);
  assert.deepEqual(text.split('\n').filter((l) => l && !l.startsWith('#')), ['NET "clk"    LOC = "N8" | IOSTANDARD = LVCMOS33 ;', 'NET "led<0>" LOC = "N3" | IOSTANDARD = LVCMOS33 ;', 'NET "led<1>" LOC = "P3" | IOSTANDARD = LVCMOS33 ;', 'NET "led<2>" LOC = "N4" | IOSTANDARD = LVCMOS33 ;',
    'NET "led<3>" LOC = "P4" | IOSTANDARD = LVCMOS33 ;', 'NET "btn<0>" LOC = "P8" | IOSTANDARD = LVCMOS33 ;', 'NET "btn<1>" LOC = "P9" | IOSTANDARD = LVCMOS33 ;', 'NET "clk" TNM_NET = "clk" ;', 'TIMESPEC "TS_clk" = PERIOD "clk" 125 ns HIGH 50% ;']);
});
