// Every part of a circuit that behaves is checked against a reference of its own somewhere in the tests (#4602): the
// ICs against their datasheets' function tables (each group's test, test/circuit-references.mjs reads their tables), the
// other parts (the breadboards, the supply, the switches, the displays, the probe) by the tests named here, and the KiCad
// catalogue's symbols that behave as one of them; a table's part that is no longer the library's fails too, and the
// symbols drawn only (no model: #4485, #4452) are counted, not failed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PARTS } from '../core/circuit-parts.js';
import { CATALOGUE } from '../core/kicad-catalogue-data.js';
import { DISCRETE } from '../core/circuit-kicad-parts.js';
import { REFERENCE_TESTS, tableKeys, referencedParts } from './circuit-references.mjs';

// the parts but the ICs: the test that checks each one's behaviour (it names the part)
const OTHER_TESTS = {
  'breadboard-half': 'circuit.test.js', 'breadboard-full': 'circuit-parts.test.js', supply: 'circuit.test.js',
  'logic-switch': 'circuit.test.js', button: 'circuit.test.js', spdt: 'circuit-parts.test.js', 'dip-4': 'circuit-parts.test.js',
  'dip-8': 'circuit-parts.test.js', clock: 'circuit-parts.test.js', 'pull-up': 'circuit-parts.test.js', 'pull-down': 'circuit-parts.test.js',
  led: 'circuit.test.js', 'seg7-cc': 'circuit-parts.test.js', 'seg7-ca': 'circuit-parts.test.js', 'led-bar-10': 'circuit-parts.test.js',
  probe: 'circuit-probe.test.js',
  // (the boards, #5215: their pins against the boards' descriptions)
  'uno-r4-minima': 'uno-r4-board.test.js', 'uno-r4-wifi': 'uno-r4-wifi.test.js',
  'lcd-1602': 'circuit-lcd.test.js', 'oled-ssd1306': 'circuit-oled.test.js', lm75: 'circuit-lm75.test.js', 'servo-sg90': 'circuit-servo.test.js', 'keypad-4x4': 'circuit-keypad.test.js', 'rotary-encoder': 'circuit-encoder.test.js', buzzer: 'circuit-buzzer.test.js', 'stepper-28byj48': 'circuit-stepper.test.js', 'sd-card': 'circuit-sd.test.js', 'hc-sr04': 'circuit-sonar.test.js', 'hc-sr501': 'circuit-pir.test.js', dht11: 'circuit-dht.test.js', dht22: 'circuit-dht.test.js', 'arduino-uno': 'circuit-boards.test.js', 'arduino-nano': 'circuit-boards.test.js', 'arduino-pro-mini': 'arduino-pro-mini.test.js', 'arduino-pro-mini-3v3': 'arduino-pro-mini-3v3.test.js', 'arduino-mega': 'arduino-mega.test.js', 'arduino-leonardo': 'arduino-leonardo.test.js', 'pro-micro': 'pro-micro.test.js', 'pro-micro-3v3': 'pro-micro-3v3.test.js', 'esp32-devkitc': 'circuit-boards.test.js', 'microbit-v2': 'circuit-boards.test.js', bluepill: 'circuit-stm32-boards.test.js', blackpill: 'blackpill.test.js', 'msp-exp430g2et': 'circuit-msp430-boards.test.js', 'msp-exp430fr2433': 'circuit-msp430-boards.test.js', 'nucleo-f401re': 'circuit-stm32-boards.test.js', 'nucleo-f446re': 'nucleo-f446re.test.js', 'esp32-c3-devkitm': 'circuit-boards.test.js', 'esp32-s3-devkitc': 'circuit-boards.test.js', 'xiao-esp32c3': 'xiao-esp32c3.test.js', 'xiao-esp32s3': 'xiao-esp32s3.test.js', 'esp32-devkit-v1': 'esp32-devkit-v1.test.js', 'esp32c3-supermini': 'esp32c3-supermini.test.js', 'nano-esp32': 'nano-esp32.test.js', 'd1-mini': 'd1-mini.test.js', 'nodemcu-v1': 'nodemcu.test.js', 'nano-33-ble': 'nano-33-ble.test.js', pico: 'processor-shield.test.js', 'pico-w': 'processor-shield.test.js', pico2: 'processor-shield.test.js', 'pico2-w': 'processor-shield.test.js', 'explorer-1632': 'circuit-boards.test.js', 'explorer-1632-dspic33': 'system-sim-dspic33.test.js', 'explorer-1632-pic32': 'system-sim-pic32-board.test.js', picdem2plus: 'system-emu-picdem.test.js', picdem4: 'system-emu-picdem4.test.js', 'fpga-basys2': 'circuit-boards.test.js', 'fpga-nexys2': 'circuit-boards.test.js', 'fpga-zybo-z7': 'circuit-boards.test.js', 'fpga-basys3': 'circuit-boards.test.js', 'fpga-nexys-a7': 'circuit-boards.test.js', 'fpga-arty-z7': 'circuit-boards.test.js', 'fpga-pynq-z1': 'circuit-boards.test.js', 'fpga-pynq-z2': 'circuit-boards.test.js', 'fpga-cora-z7': 'circuit-boards.test.js', 'fpga-arty-a7': 'circuit-boards.test.js', 'fpga-nexys3': 'circuit-boards.test.js', 'fpga-atlys': 'circuit-boards.test.js', 'fpga-s3a-starter': 'circuit-boards.test.js', 'fpga-s3e-starter': 'circuit-boards.test.js', 'fpga-s3-starter': 'circuit-boards.test.js', 'fpga-elbert-v2': 'circuit-boards.test.js', 'fpga-papilio-one': 'circuit-boards.test.js', 'fpga-mimas-v2': 'circuit-boards.test.js', 'fpga-cmod-s6': 'circuit-boards.test.js', 'fpga-cmod-a7': 'circuit-boards.test.js', 'fpga-icebreaker': 'circuit-boards.test.js', 'fpga-ulx3s': 'circuit-boards.test.js', 'fpga-step-mxo2': 'circuit-boards.test.js', 'fpga-machxo3-sk': 'circuit-boards.test.js', 'fpga-crosslink-nx-evn': 'circuit-boards.test.js', 'fpga-certus-nx-versa': 'circuit-boards.test.js', 'fpga-certus-nx-versa-vga': 'circuit-boards.test.js', 'fpga-tangnano9k': 'circuit-boards.test.js', 'fpga-tangnano20k': 'circuit-boards.test.js', 'fpga-tangnano4k': 'circuit-boards.test.js', 'fpga-tangnano4k-vga': 'circuit-boards.test.js', 'fpga-tangnano1k': 'circuit-boards.test.js', 'fpga-tangnano1k-vga': 'circuit-boards.test.js', 'fpga-upduino-vga': 'circuit-boards.test.js', 'fpga-tangnano20k-vga': 'circuit-boards.test.js', 'fpga-papilio-one-vga': 'circuit-boards.test.js', 'fpga-icestick': 'circuit-boards.test.js', 'fpga-icestick-vga': 'circuit-boards.test.js', 'fpga-tangprimer20k': 'circuit-boards.test.js', 'fpga-tangprimer25k': 'circuit-boards.test.js', 'fpga-de1-soc': 'circuit-boards.test.js', 'fpga-de10-nano': 'circuit-boards.test.js', 'fpga-de2-115': 'circuit-boards.test.js', 'fpga-de10-lite': 'circuit-boards.test.js', 'fpga-de0-cv': 'circuit-boards.test.js', 'fpga-de0-nano': 'circuit-boards.test.js', 'fpga-icebreaker-vga': 'circuit-boards.test.js', 'fpga-ulx3s-vga': 'circuit-boards.test.js', 'fpga-step-mxo2-vga': 'circuit-boards.test.js', 'fpga-machxo3-sk-vga': 'circuit-boards.test.js', 'fpga-crosslink-nx-evn-vga': 'circuit-boards.test.js', 'fpga-tangnano9k-vga': 'circuit-boards.test.js', 'fpga-gatemate-evb-vga': 'circuit-boards.test.js', 'fpga-gatemate-evb': 'circuit-boards.test.js', 'fpga-arty-s7': 'circuit-boards.test.js', 'fpga-edge-spartan6': 'circuit-boards.test.js', 'fpga-upduino': 'circuit-boards.test.js', 'fpga-orangecrab': 'circuit-boards.test.js', 'fpga-orangecrab-vga': 'circuit-boards.test.js', 'fpga-tangprimer20k-vga': 'circuit-boards.test.js', 'fpga-tangprimer25k-vga': 'circuit-boards.test.js', 'fpga-colorlight-i5': 'circuit-boards.test.js', 'fpga-boolean': 'circuit-boards.test.js', 'fpga-urbana': 'circuit-boards.test.js', terminal: 'circuit-instruments.test.js', 'mqtt-broker': 'circuit-instruments.test.js', mfs: 'circuit-shields.test.js',
  // (the analog parts, #5382: against hand-computed circuits and closed-form transients)
  resistor: 'circuit-analog.test.js', capacitor: 'circuit-analog.test.js', potentiometer: 'circuit-analog.test.js', ldr: 'circuit-analog.test.js', thermistor: 'circuit-analog.test.js', diode: 'circuit-analog.test.js', voltmeter: 'circuit-analog.test.js', oscilloscope: 'scope.test.js', 'function-generator': 'circuit-pmod.test.js', lm393: 'circuit-pmod.test.js', 'pmod-da2': 'circuit-pmod.test.js', 'pmod-ad1': 'circuit-pmod.test.js',
};
// a part with a model and no reference test yet: its issue (none today; never a part left out silently)
const GAPS = {};

const HERE = new URL('./', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, HERE), 'utf8');

/** Every part with behaviour and the test that checks it (or its gap's issue, or nothing). */
function coverage() {
  const refs = referencedParts();
  for (const [type, file] of Object.entries(OTHER_TESTS)) {
    if (new RegExp(`'${type}'`).test(read(file))) refs.set(type, file);
  }
  return refs;
}

test('tableKeys: a table\'s keys (numbers, names, strings), those set after it; strings and comments not read; a spread refused', () => {
  const src = [
    'const SHEETS = {',
    '  7400: { a: 1, out: (c) => (c[1] ? 1 : 0) }, \'dip-4\': [1, 2], x: f({ y: 2 }),',
    '  // 7401: a comment',
    '  "s": \'7402: a string, {\', 74181: `t ${1} }`,',
    '};',
    'SHEETS[74145] = { ...SHEETS[7400] };',
    'const OTHER = { 1: 2 };',
  ].join('\n');
  assert.deepEqual(tableKeys(src, 'SHEETS'), ['7400', 'dip-4', 'x', 's', '74181', '74145']);
  assert.deepEqual(tableKeys(src, 'OTHER'), ['1']);
  assert.throws(() => tableKeys(src, 'NONE'), /^Error: no table NONE$/);
  assert.throws(() => tableKeys('const T = { 1: 2, ...U };', 'T'), /^Error: T: a key that is not a literal: \.\.\.U };$/);
  assert.throws(() => tableKeys('const T = { [k]: 2 };', 'T'), /^Error: T: a key that is not a literal: \[k\]: 2 };$/);
});

test('every group test with a table of datasheets is read here; each of its tables is there', () => {
  const tables = fs.readdirSync(HERE).filter((f) => /^circuit-.*\.test\.js$/.test(f) && /^const (SHEETS?|PINOUT|REF) = \{/m.test(read(f)));
  assert.deepEqual(tables.sort(), Object.keys(REFERENCE_TESTS).sort());
  for (const [file, names] of Object.entries(REFERENCE_TESTS)) for (const n of names) assert.ok(tableKeys(read(file), n).length > 0, `${file} ${n}`);
});

test('every part of the library is checked against its reference, by one test; no table names a part that is not the library\'s', (t) => {
  const refs = coverage(), parts = Object.keys(PARTS);
  assert.deepEqual([...refs.keys()].filter((k) => !PARTS[k]), [], 'a table\'s part no longer in the library');
  assert.deepEqual(Object.keys(GAPS).filter((k) => !PARTS[k] || refs.has(k)), [], 'a gap no longer one (gone, or tested)');
  assert.deepEqual(parts.filter((k) => !refs.has(k) && !GAPS[k]), [], 'a part with no reference test');
  assert.deepEqual([...refs].filter(([, f]) => f.includes(',')), [], 'a part in two groups');
  const ics = parts.filter((k) => PARTS[k].kind === 'ic');
  t.diagnostic(`${parts.length} parts: ${ics.length} ICs and ${parts.length - ics.length} others; ${parts.filter((k) => refs.has(k)).length} checked, ${Object.keys(GAPS).length} gaps`);
});

test('the KiCad catalogue: each symbol with a model behaves as a part checked against its reference; those drawn only counted', (t) => {
  const refs = coverage();
  assert.deepEqual(Object.keys(DISCRETE).filter((k) => !refs.has(k)), [], 'a discrete part a KiCad symbol behaves as');
  const modelled = CATALOGUE.filter((e) => e.as);
  assert.deepEqual(modelled.filter((e) => !PARTS[e.as]).map((e) => `${e.symbol}: ${e.as}`), [], 'a symbol as no part of the library');
  assert.deepEqual(modelled.filter((e) => !refs.has(e.as) && !GAPS[e.as]).map((e) => `${e.symbol}: ${e.as}`), [], 'a symbol whose part has no reference test');
  // (drawn only: the 74xx and 4xxx logic ICs with no model yet, #4485's and the others'; the other libraries' symbols)
  const drawn = CATALOGUE.filter((e) => !e.as), logic = drawn.filter((e) => /^kicad-(74xx|4xxx)$/.test(e.library));
  t.diagnostic(`${CATALOGUE.length} KiCad symbols: ${modelled.length} with a model (${new Set(modelled.map((e) => e.as)).size} parts), ${drawn.length} drawn only (${logic.length} logic ICs: ${logic.map((e) => e.symbol).join(', ')})`);
  assert.ok(modelled.length > 0 && drawn.length > 0);
});
