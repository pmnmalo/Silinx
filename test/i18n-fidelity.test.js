// The devices' fidelity notes in Portuguese (#5499, web/js/i18n-fidelity.js): every note of every …_FIDELITY list of
// core/, the lists found in the code, and every warning of a program that uses what its engine leaves out, read from the
// code: a new one with no Portuguese fails. The console's line, one device or several, with its run's name; the kinds'
// lists each reach a kind of device; every board its notes, a new one too (a Zynq's with its own parts').
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { fidelityLines, FIDELITY_HEADS } from '../core/bench-fidelity.js';
import { fidelityProblem } from '../core/bench-contract.js';
import { NODE_KIND_LIST, PS_BOARD_FIDELITY, partFidelity } from '../core/bench-kinds.js';
import { MCU_BOARDS } from '../core/bench-doc.js';
import { BOARDS } from '../core/boards.js';
import { partDef } from '../core/circuit-parts.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
// (English words no Portuguese sentence has; the names in capitals and MicroPython's modules left alone)
const ENGLISH = /\b(?:the|its|not|of|is|are|with|without|which|and|by|from|said|only|other|each)\b/;
const portuguese = (en) => {
  const pt = t(en);
  assert.notEqual(pt, en, `no Portuguese: ${en}`);
  assert.doesNotMatch(pt, ENGLISH, `${en}\n${pt}`);
  return pt;
};

// the code's lists, whatever notes they hold: { name: notes }, and each one's file
const LISTS = {}, FILE = {};
for (const f of fs.readdirSync(new URL('../core/', import.meta.url)).filter((x) => /^bench-.*\.js$/.test(x))) {
  const names = [...read(`core/${f}`).matchAll(/^(?:export )?const (\w+_FIDELITY) = \[/gm)].map((m) => m[1]);
  if (names.length) { const m = await import(`../core/${f}`); for (const n of names) { LISTS[n] = m[n]; FILE[n] = `core/${f}`; } }
}

test('#5499 every engine\'s notes: well made, in Portuguese, each the notes of a kind of device', () => {
  assert.ok(Object.keys(LISTS).length >= 19, Object.keys(LISTS).join(' '));
  // (every text with something to put right, each with what and where)
  const wrong = [];
  const ofKinds = new Set(NODE_KIND_LIST.flatMap((k) => (k.fidelity ?? []).map((f) => f.notes)));
  for (const [name, notes] of Object.entries(LISTS)) {
    assert.ok(notes, `${FILE[name]}: export ${name}`);
    assert.equal(fidelityProblem(notes), null, `${FILE[name]}: ${name}`);
    // (a PIC16F877A's instruction set engine: no board of a bench runs on it yet; a device outside the simulation: a real
    // board has no note; the PIC32's, until its board is on the bench, #5506: then out of here)
    if (!/^(PIC16|PIC32|EXTERNAL)_/.test(name)) assert.ok(ofKinds.has(notes), `${FILE[name]}: ${name}: give it to its kind of device in core/bench-kinds.js`);
    for (const { text } of notes) {
      const pt = t(text);
      if (pt === text) wrong.push(`no Portuguese: add this text of ${FILE[name]} (${name}) to NOTES in web/js/i18n-fidelity.js: ${JSON.stringify(text)}`);
      else if (ENGLISH.test(pt)) wrong.push(`English left in its Portuguese in web/js/i18n-fidelity.js: ${JSON.stringify(pt)}`);
      if (/ · |#\d|\.$/.test(text)) wrong.push(`${FILE[name]} (${name}): a user reads this text: no ' · ', issue number or full stop at its end: ${JSON.stringify(text)}`);
    }
  }
  assert.equal(wrong.join('\n'), '');
  for (const k of NODE_KIND_LIST) assert.equal(!!k.fidelity?.length, k.create !== null, `${k.id}'s notes`);
  // (a real board has none, an ESP32 in QEMU its own, #9773)
  assert.deepEqual(NODE_KIND_LIST.find((k) => k.id === 'real').fidelity.map((f) => [f.when({}), f.when({ qemu: 'esp/flash.bin' })]), [[false, true]]);
  for (const f of NODE_KIND_LIST.flatMap((k) => k.fidelity ?? [])) if (f.name && !/^(MicroPython|CircuitPython|C)$/.test(f.name)) portuguese(f.name);
  for (const h of [...Object.values(FIDELITY_HEADS), 'Simulation']) portuguese(h);
});

test('#5499 every board of the bench has its notes, in Portuguese; one with a processing system its own parts\' too', () => {
  const noted = (id, type) => {
    const all = partFidelity(partDef(type));
    assert.ok(all.length, `${id}: no notes (core/bench-kinds.js)`);
    for (const f of all) { assert.equal(fidelityProblem(f.notes), null, id); for (const n of f.notes) portuguese(n.text); }
    return all;
  };
  for (const b of MCU_BOARDS.filter((x) => partDef(x.id))) noted(b.id, b.id);
  // (the FPGA boards the bench places: of a new one with a processing system, what the bench has of its parts is written)
  const fpga = BOARDS.filter((b) => partDef(`fpga-${b.id}`));
  assert.ok(fpga.length > 40 && MCU_BOARDS.filter((x) => partDef(x.id)).length > 8, `${fpga.length} FPGA boards`);
  for (const b of fpga) {
    const own = noted(b.id, `fpga-${b.id}`).filter((f) => f.name === 'The board');
    assert.equal(own.length, b.ps ? 1 : 0, `${b.id}: its own parts' notes, PS_BOARD_FIDELITY of core/bench-kinds.js`);
  }
  assert.deepEqual(Object.keys(PS_BOARD_FIDELITY).sort(), BOARDS.filter((b) => b.ps).map((b) => b.id).sort(), 'PS_BOARD_FIDELITY of core/bench-kinds.js: a board with a processing system each');
});

test('#5499 the console\'s line of a run, in Portuguese: every engine\'s, one device\'s or several\'s', () => {
  // (a text with no Portuguese is the test's above)
  for (const notes of Object.values(LISTS).filter((l) => l.every((n) => t(n.text) !== n.text))) {
    for (const byNode of [{ uno: notes }, { uno: notes, fpga_1: notes }]) for (const l of fidelityLines(byNode)) {
      const ids = Object.keys(byNode).join(', ');
      assert.equal(portuguese(l.text), `${ids}: não simulado: ${l.omits.map(t).join(' · ')}.`);
    }
  }
});

// each `say(…, 'text')`-like text of the files of what is left out: every string or template with "is not simulated"…
const SAID = /(['`])((?:\\.|(?!\1)[^\\\n])*?(?:is|are) not (?:simulated|emulated)(?:\\.|(?!\1)[^\\\n])*?)\1/g;
function usesOf(file) {
  const code = read(file).split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  return [...code.matchAll(SAID)].map((m) => m[2].replace(/\\(.)/g, '$1').replace(/^\$\{this\.name\}/, /spi/.test(file) ? 'SPI1' : 'I2C1').replace(/\$\{k\}/g, '0').replace(/\$\{pin\}/, 'RB7'));
}

test('#5499 a use of what an engine leaves out: every warning in Portuguese, as the console says it', () => {
  const FILES = { 'core/bench-sim-avr-omits.js': 4, 'core/bench-sim-rp2040-omits.js': 4, 'packages/silinx-pic24/src/pic16/omits.js': 4, 'packages/silinx-pic24/src/pic16/ports.js': 1, 'packages/silinx-pic24/src/pic16/usart.js': 1, 'packages/silinx-msp430/src/system.js': 2,
    'packages/silinx-pic24/src/spi.js': 1, 'packages/silinx-pic24/src/i2c.js': 1 };
  for (const [f, n] of Object.entries(FILES)) {
    const texts = usesOf(f);
    assert.ok(texts.length >= n, `${f}: ${texts.length} texts`);
    for (const x of texts) {
      const pt = portuguese(`uno: ${x}`);
      assert.match(pt, /^uno: /);
      assert.equal(t(`WARNING: Simulate Bench: uno: ${x}`), `WARNING: Simular a Bancada: ${pt}`);
      if (f.includes('pic24')) assert.equal(t(`uno: ${x} (PC 0x1a2)`), `${pt} (PC 0x1a2)`);
    }
  }
});

test('#5499 the broker\'s and the second clock\'s warnings in Portuguese, exactly', () => {
  assert.equal(t('broker: MQTT: pico asks for QoS 1, which the broker does not simulate: done without it'), 'broker: MQTT: pico pede QoS 1, que o broker não simula: feito sem isso');
  assert.equal(t('broker: MQTT: pico asks for a last will, which the broker does not simulate: done without it'), 'broker: MQTT: pico pede uma última vontade (last will), que o broker não simula: feito sem isso');
  // (every thing a client asks for that is no name: its word)
  for (const [, x] of read('core/micropython-net.js').matchAll(/\['([a-z][^'%]*)'\]|append\('([^']*)'\)/g)) if (x) portuguese(`broker: MQTT: pico asks for ${x}, which the broker does not simulate: done without it`);
  assert.equal(t('fpga: its clock clk32 is not simulated, it stays 0: a run drives one clock of the board, clk50'), 'fpga: o seu relógio clk32 não é simulado, fica a 0: uma execução gera um só relógio da placa, clk50');
  assert.equal(t('fpga: its clock clk32 is not simulated, it stays 0: a run drives one clock of the board'), 'fpga: o seu relógio clk32 não é simulado, fica a 0: uma execução gera um só relógio da placa');
});
