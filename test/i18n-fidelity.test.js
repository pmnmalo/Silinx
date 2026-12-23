// The devices' fidelity notes in Portuguese (#5499, web/js/i18n-fidelity.js): every note of every …_FIDELITY list of
// core/, the lists found in the code, and every warning of a program that uses what its engine leaves out, read from the
// code: a new one with no Portuguese fails. The console's line, one device or several, with its run's name; the kinds'
// lists each reach a kind of device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { fidelityLines, FIDELITY_HEADS } from '../core/bench-fidelity.js';
import { fidelityProblem } from '../core/bench-contract.js';
import { NODE_KIND_LIST } from '../core/bench-kinds.js';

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

// the code's lists: { name: notes }
const LISTS = {};
for (const f of fs.readdirSync(new URL('../core/', import.meta.url)).filter((x) => /^bench-.*\.js$/.test(x))) {
  const names = [...read(`core/${f}`).matchAll(/^(?:export )?const (\w+_FIDELITY) = \[/gm)].map((m) => m[1]);
  if (names.length) { const m = await import(`../core/${f}`); for (const n of names) LISTS[n] = m[n]; }
}

test('#5499 every engine\'s notes: well made, in Portuguese, each the notes of a kind of device', () => {
  assert.ok(Object.keys(LISTS).length >= 19, Object.keys(LISTS).join(' '));
  const ofKinds = new Set(NODE_KIND_LIST.flatMap((k) => (k.fidelity ?? []).map((f) => f.notes)));
  for (const [name, notes] of Object.entries(LISTS)) {
    assert.ok(notes, `${name} is exported`);
    assert.equal(fidelityProblem(notes), null, name);
    // (an ESP32-C3's and a PIC16F877A's instruction set engines: no board of a bench runs on them yet)
    if (!/^(ESP32C3|PIC16)_/.test(name)) assert.ok(ofKinds.has(notes), `${name} is a kind's (core/bench-kinds.js)`);
    for (const n of notes) {
      portuguese(n.text);
      assert.doesNotMatch(n.text, / · |#\d|\.$/, `${name}: a line's separator, an issue's number, a full stop`);
    }
  }
  for (const k of NODE_KIND_LIST) assert.equal(!!k.fidelity?.length, k.create !== null, `${k.id}'s notes`);
  for (const f of NODE_KIND_LIST.flatMap((k) => k.fidelity ?? [])) if (f.name && !/^(MicroPython|CircuitPython|C)$/.test(f.name)) portuguese(f.name);
  for (const h of [...Object.values(FIDELITY_HEADS), 'Simulation']) portuguese(h);
});

test('#5499 the console\'s line of a run, in Portuguese: every engine\'s, one device\'s or several\'s', () => {
  for (const notes of Object.values(LISTS)) {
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
  return [...code.matchAll(SAID)].map((m) => m[2].replace(/\\(.)/g, '$1').replace(/^\$\{this\.name\}/, /spi/.test(file) ? 'SPI1' : 'I2C1').replace(/\$\{k\}/g, '0'));
}

test('#5499 a use of what an engine leaves out: every warning in Portuguese, as the console says it', () => {
  const FILES = { 'core/bench-sim-avr-omits.js': 4, 'core/bench-sim-rp2040-omits.js': 4, 'packages/silinx-pic24/src/pic16/omits.js': 8, 'packages/silinx-pic24/src/pic16/ports.js': 1, 'packages/silinx-pic24/src/pic16/usart.js': 1, 'packages/silinx-msp430/src/system.js': 2,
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
