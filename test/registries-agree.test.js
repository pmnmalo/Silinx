// The family, board and microcontroller registries agree with each other (#6053, the architecture audit #5902): a
// family is described in core/devices.js (FAMILIES, PARTS), packages/silinx-fpga/src/family.js (FAMILY_INFO),
// core/family-profile.js (its open flow's parts) and its open back end's own part list; a board in BOARDS and its
// drawing on the bench; a microcontroller's board in MCU_BOARDS, its engine, its System Emulator board and drawing, its
// build plan's programmer. Each fact kept in two places is checked here to be the same, until one registry holds it
// (the audit's roadmap, wave 3); a new family, board or microcontroller missing a place fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, PARTS, BOARDS } from '../core/devices.js';
import { FAMILY_INFO } from '../packages/silinx-fpga/src/family.js';
import { FAMILY_PROFILES } from '../core/family-profile.js';
import { ICE40_PARTS } from '../packages/silinx-fpga/src/open-flow-ice40.js';
import { ECP5_PARTS } from '../packages/silinx-fpga/src/open-flow-ecp5.js';
import { GOWIN_PARTS } from '../packages/silinx-fpga/src/open-flow-gowin.js';
import { GATEMATE_PARTS } from '../packages/silinx-fpga/src/open-flow-gatemate.js';
import { MISTRAL_PARTS } from '../packages/silinx-fpga/src/open-flow-mistral.js';
import { MACHXO2_PARTS, MACHXO3_PARTS } from '../packages/silinx-fpga/src/open-flow-machxo2.js';
import { MCU_BOARDS, newSystem } from '../core/bench-doc.js';
import { PROGRAMMERS } from '../core/device-classes.js';
import { DRAWINGS as FPGA_DRAWINGS, ART_OF } from './bench-board-drawings.js';
import { addNode } from '../core/bench-edit.js';
import { systemBuildPlan } from '../core/bench-plan.js';
import { emulationBoards } from '../core/bench-emu.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('#6053 FAMILIES and FAMILY_INFO: the same families, names, ISE families and experimental marks', () => {
  // (the Virtex-7: a family the toolchain's package knows by its parts' names, none of Silinx's devices)
  assert.deepEqual(Object.keys(FAMILY_INFO).filter(id => !FAMILIES.some(f => f.id === id)), ['virtex7']);
  for (const f of FAMILIES) {
    const i = FAMILY_INFO[f.id];
    assert.ok(i, `${f.id}: not in FAMILY_INFO`);
    assert.deepEqual([f.displayName ?? f.name, f.xiseFamily ?? null, !!f.experimental], [i.name, i.xise ?? null, !!i.experimental], f.id);
  }
});

test('#6053 each open back end takes the parts its family\'s profile says, all of them Silinx\'s devices', () => {
  // the back end's own list (the iCE40's without its prefix), a list, an object's keys or a regular expression
  const BACK_ENDS = { ice40: ICE40_PARTS.map(p => `ice40${p}`), ecp5: Object.keys(ECP5_PARTS), gowin: GOWIN_PARTS, gatemate: Object.keys(GATEMATE_PARTS), cyclone5: MISTRAL_PARTS,
    machxo2: Object.keys(MACHXO2_PARTS), machxo3: Object.keys(MACHXO3_PARTS) };
  for (const [family, taken] of Object.entries(BACK_ENDS)) {
    const devices = PARTS.filter(p => p.family === family).map(p => p.part);
    const takes = p => (taken instanceof RegExp ? taken.test(p) : taken.includes(p));
    const profile = FAMILY_PROFILES[family]?.openFlow?.parts;
    assert.ok(profile instanceof RegExp, `${family}: its profile's open flow parts`);
    assert.deepEqual(devices.filter(takes), devices.filter(p => profile.test(p)), `${family}: the back end's parts and the profile's`);
    if (Array.isArray(taken)) assert.deepEqual(taken.filter(p => !devices.includes(p)), [], `${family}: a part of the back end that is not a device of Silinx's`);
    if (FAMILY_INFO[family].openParts) assert.equal(String(FAMILY_INFO[family].openParts), String(profile), `${family}: FAMILY_INFO's openParts and the profile's`);
  }
});

// the boards' drawings on the bench (web/js/circuit-draw-board.js's registry, read as text: the page's; a board drawn as its
// part's `art`, a VGA board as its base board, core/circuit-boards.js; the Board Emulator's layouts gone, #8540)
const LAYOUTS = Object.keys(ART_OF).filter(id => FPGA_DRAWINGS[ART_OF[id]]);
// the boards drawn as rows of their parts, no drawing of their own yet (#5636: a board as faithful as it can be); the
// list only shrinks (the GateMate Evaluation Board drawn, #6748; the Arty S7 and the EDGE Spartan 6, #6750; the DE10-Lite, the
// DE0-CV and the DE0-Nano, #6755; the DE1-SoC, the DE10-Nano and the DE2-115, #6758; the GateMate + VGA, its base board's, #6760; the Pano Logic G1's, its
// chip alone on the bench, waits for photographs of its board, #10667; the Pano Logic G2's the same, #12105)
const ROWS = ['panologic-g1', 'panologic-g2', 'panologic-g2-parts'];

test('#6053 every FPGA board has its drawing on the bench, but those drawn as rows (listed); no drawing of no board', () => {
  const ids = BOARDS.map(b => b.id);
  assert.deepEqual(ids.filter(id => !LAYOUTS.includes(id) && !ROWS.includes(id)), [], 'a board with no drawing: draw it (web/js/emulator-<board>.js, circuit-draw-board.js) or list it in ROWS');
  assert.deepEqual(ROWS.filter(id => LAYOUTS.includes(id) || !ids.includes(id)), [], 'a board in ROWS that has a drawing now, or is gone: remove it');
  assert.deepEqual(LAYOUTS.filter(k => !ids.includes(k)), [], 'a drawing of no board');
  assert.deepEqual(Object.keys(FPGA_DRAWINGS).filter(a => !Object.values(ART_OF).includes(a)), [], 'a drawing no board is drawn with');
});

// each microcontroller architecture's drawing on the bench (web/js/emulator-<x>.js's art, web/js/circuit-draw-board.js's;
// the System Emulator's layouts gone with #8372 phase 6)
const DRAWINGS = { avr: ['emulator-arduino.js', 'arduinoArt'], pic24: ['emulator-explorer.js', 'explorerArt'], dspic33: ['emulator-explorer.js', 'explorerArt'], pic32: ['emulator-explorer.js', 'explorerArt'], pic16: ['emulator-picdem2plus.js', 'picdemArt'], rp2040: ['emulator-pico.js', 'picoArt'], esp32: ['emulator-esp32.js', 'esp32BoardArt'], rp2350: ['emulator-pico.js', 'picoArt'], nrf52: ['emulator-microbit-art.js', 'microbitArt'], nrf52840: ['emulator-nano33.js', 'nano33Art'], stm32: ['emulator-stm32.js', 'stm32Art'], ra4m1: ['emulator-arduino.js', 'arduinoArt'], msp430: ['emulator-msp430.js', 'msp430Art'] };

// (the Arduino Uno R4s, #10124: the Minima's bootloader takes a program over its USB's DFU, the WiFi's through its ESP32-S3)
const UNPROGRAMMED = ['uno-r4-minima', 'uno-r4-wifi'];
test('#6053 every microcontroller board has its engine, its bench run\'s board and drawing, and its build plan\'s programmer', () => {
  assert.deepEqual([...new Set(MCU_BOARDS.map(b => b.arch))].sort(), Object.keys(DRAWINGS).sort(), 'an architecture with no drawing listed here: draw it and list it');
  const view = read('web/js/circuit-draw-board.js');
  for (const [arch, [file, layout]] of Object.entries(DRAWINGS)) {
    assert.match(read(`web/js/${file}`), new RegExp(`export (function|const) ${layout}\\b`), `${arch}: ${file}'s ${layout}`);
    assert.match(view, new RegExp(`\\b${layout}\\b`), `${arch}: the bench draws it`);
    // (the Nano 33 BLE Rev2's the ESP32's, with its port's machine, #10124)
    const engine = `core/bench-sim-${arch === 'nrf52840' ? 'esp32' : arch}.js`;
    assert.ok(fs.existsSync(path.join(ROOT, engine)), `${arch}: its engine's adapter, ${engine}`);
  }
  for (const b of MCU_BOARDS) {
    const sys = addNode(newSystem('s'), { kind: 'mcu', id: 'm', board: b.id }).system;
    const emu = emulationBoards(sys, { plan: { wires: [] }, netlists: {} });
    assert.deepEqual(emu.map(e => [e.id, e.kind]), [['m', 'mcu']], `${b.id}: its board in the bench's run`);
    const plan = systemBuildPlan(sys, { files: ['m/main.py', 'm/m.ino', 'm/main.c'], exists: new Set() }).nodes[0];
    // (a board Silinx builds for and does not program yet: said, core/bench-plan.js programRefusal)
    if (UNPROGRAMMED.includes(b.id)) { assert.equal(plan.programmer, null, b.id); continue; }
    assert.ok(Object.hasOwn(PROGRAMMERS, plan.programmer), `${b.id}: its programmer (${plan.programmer}) one of ${Object.keys(PROGRAMMERS).join(', ')}`);
  }
});

test('#6184 the MachXO2\'s and MachXO3\'s devices have the packages nextpnr-machxo2 takes of each part, no other', () => {
  for (const [family, parts] of [['machxo2', MACHXO2_PARTS], ['machxo3', MACHXO3_PARTS]]) {
    for (const p of PARTS.filter(d => d.family === family)) assert.deepEqual(Object.keys(p.packages), parts[p.part], p.part);
  }
});
