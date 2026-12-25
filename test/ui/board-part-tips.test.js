// UI (#8517): the processor boards' parts' tips on the bench's drawing, each part's name and its pin as the old Try it
// view gave them (the System Emulator's boards), in English and in Portuguese: a PIC board's (the Explorer 16/32's LEDs,
// buttons, LCD, R6 and TC1047A), an AVR board's (the Uno's LED L and its power LED), a LaunchPad's LEDs and button and
// the Nucleo's B1 and LD2. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { partsView } from './bench-view.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CIRC = { ...newCircuit('boards'), parts: [{ id: 'X1', type: 'explorer-1632', x: 0, y: 0 }, { id: 'A1', type: 'arduino-uno', x: 0, y: 60 },
  { id: 'M1', type: 'msp-exp430g2et', x: 40, y: 60 }, { id: 'N1', type: 'nucleo-f401re', x: 70, y: 60 }], wires: [] };

// (the Explorer's D10, on S5's pin: why it is lit at rest, #5506)
const D10 = { en: 'LED D10 (RA7, S5\'s pin too: while the pin is an input, S5\'s pull-up shows it lit; the real one is almost dark)',
  pt: 'LED D10 (RA7, também o pino de S5: enquanto o pino é uma entrada, o pull-up de S5 mostra-o aceso; o verdadeiro fica quase apagado)' };

// each board's parts' tips (a part's data-part, or its drawing's LED's place: `led`, `power`), as the drawing has them
const tips = (page) => page.eval((ed) => {
  const of = (id) => document.querySelector(`${ed} [data-id=${id}] .circ-board-art`);
  const title = (e) => e?.querySelector(':scope > title')?.textContent ?? null;
  const part = (id, p) => title(of(id).querySelector(`[data-part="${p}"]:is(rect, g)`));
  const area = (id) => [...of(id).querySelectorAll('.circ-tip-area')].map(title);
  const leds = (id) => [...of(id).querySelectorAll(':scope > circle.circ-bd-led')].map(title);
  return {
    explorer: [...['D3', 'D10', 'S3', 'S5'].map((p) => part('X1', p)), ...area('X1')],
    uno: leds('A1'),
    launchpad: ['D1', 'D3 red', 'S1'].map((p) => part('M1', p)),
    nucleo: [part('N1', 'B1'), ...leds('N1')],
  };
}, ED);

uiTest('#8517 the processor boards\' parts on the bench\'s drawing: their tips, each part\'s name and pin, as the old Try it view\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PartTips', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('PartTips');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 4, [ED], { what: 'the boards drawn' });
  assert.deepEqual(await tips(page), {
    explorer: ['LED D3 (RA0)', D10.en, 'Button S3 (RD6)', 'Button S5 (RA7)',
      'LCD 16x2 (the PMP: PMD0-7 RE0-RE7, RS RB15, E RD4)', 'Potentiometer R6 (AN5): 0 to 3.3 V', 'Temperature sensor TC1047A (AN4), °C'],
    uno: ['LED L (D13)', 'Power'],
    launchpad: ['D1 (P1.0)', 'D3 red (P2.1)', 'S1 (P1.3, 0 while pressed)'],
    nucleo: ['B1 USER (PC13, 0 while pressed)', 'LD2 (PA5)', 'Power'],
  });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=X1] [data-part="D3"] > title`)?.textContent === 'LED D3 (RA0)'
    && document.querySelector(`${ed} [data-id=X1] [data-part="S3"] > title`)?.textContent === 'Botão S3 (RD6)', [ED], { what: 'Portuguese' });
  assert.deepEqual(await tips(page), {
    explorer: ['LED D3 (RA0)', D10.pt, 'Botão S3 (RD6)', 'Botão S5 (RA7)',
      'LCD 16x2 (o PMP: PMD0-7 RE0-RE7, RS RB15, E RD4)', 'Potenciómetro R6 (AN5): 0 a 3,3 V', 'Sensor de temperatura TC1047A (AN4), °C'],
    uno: ['LED L (pino D13)', 'Alimentação'],
    launchpad: ['D1 (pino P1.0)', 'D3 vermelho (pino P2.1)', 'S1 (P1.3, 0 enquanto premido)'],
    nucleo: ['B1 USER (PC13, 0 enquanto premido)', 'LD2 (pino PA5)', 'Alimentação'],
  });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
