// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The starts' words (#7094, #6906's phase 5; #7925 A3: no mode nor Change Mode, core/project-start.js STARTS): a circuit,
// a single device, multi-device, never Board or System; each card's name and words translated into Portuguese
// (web/js/i18n-wizards.js, i18n-circuit.js) from the words themselves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STARTS } from '../core/project-start.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { t } = await import('../web/js/i18n.js');

test('#7094 the starts\' words: a circuit, a single device, multi-device; never Board, System nor a mode', () => {
  assert.deepEqual(STARTS.map((s) => s.label), ['Circuit', 'Single device', 'Multi-device']);
  for (const s of STARTS) assert.doesNotMatch(`${s.label} ${s.about} ${s.short}`, /\b(Board|System|mode)\b/, s.id);
});

test('#7094 their Portuguese, from the words themselves', () => {
  const pt = [
    ['Circuit', 'Circuito'], ['Circuit Type:', 'Tipo de Circuito:'], ['Digital', 'Digital'], ['Analog', 'Analógico'], ['Single device', 'Dispositivo único'], ['Multi-device', 'Multidispositivo'],
    [STARTS[0].about, 'Nenhum dispositivo ao início: uma placa de ensaio e a sua alimentação na bancada. Um circuito digital (portas, flip-flops, integrados, esquemáticos, tabelas de verdade, máquinas de estados) ou analógico (resistências, condensadores, comparadores, instrumentos), desenhado e simulado.'],
    [STARTS[1].about, 'Um dispositivo ao início: uma FPGA, uma placa de avaliação, um processador ou uma placa de processador, com o seu fluxo, o seu emulador e a sua programação.'],
    [STARTS[2].about, 'Vários dispositivos ao início, ligados numa bancada (UART, SPI, Pmods): placas FPGA e microcontroladores, ligados por cabos, simulados como um todo.'],
  ];
  for (const [en, want] of pt) assert.equal(t(en), want, en);
});
