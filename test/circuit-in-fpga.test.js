// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// No Digital Electronic Circuit inside an FPGA (#8042, the maintainer's): the FPGA's source types without it, the bench's,
// the Library's and a project's with no device with it (core/source-types.js); New Source's refusal; Import Files'
// (core/source-guard.js importFileRefusal) judging a drawing by its kind, a .circ.json no longer taken as any .json, the
// guard's message the same as every other way in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceTypesOf, sourceTypeRefusal, importRefusal } from '../core/source-types.js';
import { importFileRefusal, sourceRefusal, placeOfPath, misplacedSources } from '../core/source-guard.js';
import { convertModuleToSchematic } from '../core/hdl-to-sch.js';
import { example } from './examples-lib.mjs';

const TAKES = 'it takes .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, register maps and guided labs';
const BASYS2 = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };

test('#8042 the circuit no source type of an FPGA; the bench\'s, the Library\'s and a project\'s with no device', () => {
  assert.equal(sourceTypesOf('fpga').includes('circuit'), false);
  assert.deepEqual(['bench', 'library', 'design'].map((k) => sourceTypesOf(k).includes('circuit')), [true, true, true]);
  // (a processor's none, as before)
  assert.deepEqual(['avr', 'pic24', 'rp2040', 'esp32', 'stm32', 'msp430', 'nrf52'].filter((k) => sourceTypesOf(k).includes('circuit')), []);
  assert.equal(sourceTypeRefusal('fpga', 'circuit', 'Digital Electronic Circuit'), 'Digital Electronic Circuit: not a source of an FPGA');
  assert.equal(sourceTypeRefusal('bench', 'circuit', 'Digital Electronic Circuit'), null);
});

test('#8042 Import Files: a circuit into an FPGA refused with the guard\'s message; another drawing, HDL, the bench\'s circuit taken', () => {
  // (by its end alone a .json, taken before)
  assert.equal(importRefusal('fpga', 'c.circ.json', BASYS2), null);
  assert.equal(importFileRefusal('fpga', 'c.circ.json', BASYS2), `c.circ.json: a circuit is not a source of an FPGA: ${TAKES}`);
  assert.equal(importFileRefusal('fpga', 'c.circ.json', BASYS2), sourceRefusal('fpga', 'c.circ.json', { device: BASYS2 }));
  assert.deepEqual(['s.sch.json', 'f.fsm.json', 'top.vhd', 'pins.ucf'].map((f) => importFileRefusal('fpga', f, BASYS2)), [null, null, null, null]);
  assert.deepEqual(['bench', 'library', 'design'].map((k) => importFileRefusal(k, 'c.circ.json')), [null, null, null]);
  // (an end the device does not import: importRefusal's message, as before)
  assert.equal(importFileRefusal('fpga', 'main.py', BASYS2), importRefusal('fpga', 'main.py', BASYS2));
});

test('#8042 a single device\'s project at the root: its bench, bench.circ.json, the bench\'s, never said misplaced; a circuit in its src/ said', () => {
  const pj = { name: 'p', board: 'basys2', device: BASYS2, top: 'top' };
  const files = ['silinx.json', 'bench.circ.json', 'src/top.vhd', 'src/old.circ.json'];
  assert.equal(placeOfPath(pj, 'bench.circ.json', { files }).kind, 'bench');
  assert.deepEqual(misplacedSources(pj, { files }), [`src/old.circ.json: a circuit is not a source of an FPGA: ${TAKES} (left as it is: move it to the bench (its row's Move to ▸ Bench), or remove it from the project)`]);
});

test('#8042 lock-fpga\'s synchroniser, a 4-bit FD register drawn, converted from its HDL: the block\'s pins its symbol\'s (D, C, Q), its HDL made', async () => {
  // (a VHDL entity's ports come lowercase: the pins were not found, d, clk and q joined on one net)
  const { doc } = await convertModuleToSchematic({ sources: example('lock-fpga').sources, module: 'sync' });
  assert.deepEqual(doc.symbols.map((s) => [s.type, s.params.width]), [['fd', 4]]);
  const ends = new Set(doc.wires.flatMap((w) => [w.points[0], w.points.at(-1)]).map((p) => `${p.x},${p.y}`));
  assert.equal(ends.size, doc.wires.length * 2, 'no two wires\' ends at one point');
});
