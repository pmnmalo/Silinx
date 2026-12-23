// An ESP32-C3's C program's messages in Portuguese (#9232): its Build Plan's lines, its Build's firmware line, its firmware
// refused (each reason core/esp32c3-compile.js gives), its MQTT link, a watchdog's reset, an illegal instruction, a peripheral
// that is not modelled, a UART's full FIFO, a source its device does not take; each made by the code that says it. No English word left.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { mqttRefusal, nodeEsp32c3, planLine, systemBuildPlan } from '../core/bench-plan.js';
import { esp32c3HexProgram } from '../core/esp32c3-compile.js';
import { esp32c3Contract } from '../core/bench-sim-esp32c3.js';
import { writeHex } from '../packages/silinx-cortexm/src/image.js';
import { image, NO_WATCHDOGS, MS } from './esp32c3-lib.mjs';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const ENGLISH = /\b(?:the|its|not|of|is|by|built|build|with|nothing|was|reset|reads|written|outside|same|entry|lost|modelled|byte\(s\) of)\b/i;
const pt = (l) => { const p = t(l); assert.notEqual(p, l, l); assert.doesNotMatch(p.replace(/\S*[/.]\S*/g, ''), ENGLISH, `${l}\n${p}`); return p; };
const NODE = { id: 'c3', kind: 'mcu', board: 'esp32-c3-devkitm', lang: 'c', interfaces: [] };
const HEX = 'c3/build/c3.hex';

test('#9232 an ESP32-C3\'s C in Portuguese: its plan, its Build, its language', () => {
  const { nodes: [e] } = systemBuildPlan(normalizeSystem({ format: 'silinx-system', name: 's', nodes: [NODE], links: [] }), { files: ['c3/main.c'], exists: ['c3/main.c'] });
  assert.equal(e.build, 'esp32c3');
  pt(planLine(e));
  assert.equal(pt(`c3: its firmware ${HEX}, 1234 byte(s) of flash, loaded into the SRAM.`), `c3: o seu firmware ${HEX}, 1234 byte(s) da flash, carregado na SRAM.`);
  assert.equal(pt(nodeEsp32c3({ ...NODE, lang: 'micropython' }, []).error), 'c3: não é um programa em C de um ESP32-C3 (a sua placa esp32-c3-devkitm, a sua linguagem micropython)');
  pt(nodeEsp32c3(NODE, []).error);
  pt(mqttRefusal(NODE));
});

test('#9232 a firmware that is not one, in Portuguese', () => {
  const bytes = new Uint8Array(8), at = (...a) => a.map((address) => ({ address, bytes }));
  for (const [segments, entry] of [[[], 0x40380000], [at(0x08000000), 0x08000000], [at(0x40380000, 0x3fc80004), 0x40380000], [at(0x40380000), 0x40390000]]) {
    const { error } = esp32c3HexProgram(HEX, writeHex(segments, entry));
    assert.ok(error);
    pt(`c3: ${error}`);
  }
  pt(`c3: ${esp32c3HexProgram(HEX, 'hello').error}`);
  pt(`c3: ${esp32c3HexProgram(HEX, ':00000001FF\n').error}`);
});

test('#9232 the chip\'s messages in Portuguese: a watchdog\'s reset, an illegal instruction, what is not modelled, a full FIFO', () => {
  const said = (source, t1) => {
    const { entry, segments } = image(source), n = esp32c3Contract({ image: { entry, segments } });
    n.run(t1, []);
    return n.messages().map((m) => pt(`c3: ${m.text}`));
  };
  assert.match(said('1: j 1b', 2000 * MS)[0], /^c3: o chip foi reiniciado: o super watchdog não foi alimentado$/);
  const [spi, bad] = said(`${NO_WATCHDOGS} li t0, 0x60024000\n lw t1, 0(t0)\n unimp`, MS);
  assert.equal(spi, 'c3: não modelado: SPI2; os seus registos leem 0 e ignoram as escritas');
  assert.match(bad, /^c3: instrução ilegal 0x\w+ \(não há o CSR 0xC00\), em 0x\w+$/);
  assert.match(said(`${NO_WATCHDOGS} .word 0`, MS)[0], /^c3: instrução ilegal 0x\w+, em 0x\w+$/);
  assert.match(said(`${NO_WATCHDOGS} sw zero, 0(zero)`, MS)[0], /^c3: falha de acesso numa escrita: .*, em 0x\w+$/);   // (a null pointer's)
  assert.equal(pt('c3: the chip was reset: the RTC\'s watchdog was not fed'), 'c3: o chip foi reiniciado: o watchdog do RTC não foi alimentado');
  pt('c3: UART0: a byte written with its TX FIFO full: it is lost');
});
