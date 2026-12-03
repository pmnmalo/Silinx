// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#6590, the bench-only design's phase 3): the Circuit editor's component view. A multi-device project's bench (uart-avr's)
// opens on its components: the Uno and the Basys2 each a block, its interfaces its ports, the serial cable a link between
// them with its label; the LEDs not drawn, counted in the status line. A click on a block selects its part (its node's
// Properties), one on the link its cable; Components flips to the parts and wires and back. A circuit that is no
// System's bench has no Components button. A block as large as its board, its text with it (#6718); the status line's
// singulars and plurals. In Portuguese: the button, the status line. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const blocks = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-components .circ-comp`)].map((b) => [b.dataset.id, [...b.querySelectorAll('text')].map((t) => t.textContent)]), ED);
const status = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .doc-status .ds-f`)].map((f) => f.textContent), ED);
const press = (page, sel) => page.eval((ed, s) => { const g = document.querySelector(`${ed} .circ-canvas ${s}`), r = g.getBoundingClientRect(); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); }, ED, sel);
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));

uiTest('#6590 a multi-device project\'s bench opens on its components: blocks, ports, the cable a link; selected; flipped to its parts and back; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Comps', template: 'uart-avr' });
  await page.setViewport(1440, 900);
  await page.openProject('Comps');
  await page.eval(() => window.SilinxApp.openFile('bench/bench.circ.json'));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-components .circ-comp`).length === 2, [ED], { what: 'its components' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), ED), true);
  const b = await blocks(page);
  assert.deepEqual(b.map(([id, t]) => [id, t[0], t[1]]), [['M1', 'uno', 'Arduino Uno'], ['F1', 'fpga', 'Digilent Basys2']]);
  assert.ok(b[0][1].includes('Serial · UART') && b[1][1].includes('uart · UART'), JSON.stringify(b));
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-comp-link[data-id=serial] .circ-cable-label`).textContent, ED), 'serial · UART · 9600 8N1');
  assert.deepEqual(await status(page), ['2 components · 1 link']);   // (its singular and its plural, #6718)
  // (a block: its part selected, its node's Properties; the link: its cable)
  await press(page, '.circ-comp[data-id=F1] .circ-comp-box');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp[data-id=F1]`)?.classList.contains('circ-sel'), [ED], { what: 'the FPGA selected' });
  assert.ok(await page.eval((ed) => /fpga/.test(document.querySelector(`${ed} .circ-selection`).textContent), ED));
  await press(page, '.circ-comp-link[data-id=serial] .circ-cable-label');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-link[data-id=serial]`)?.classList.contains('circ-sel'), [ED], { what: 'the cable selected' });
  // (a block over its part, scaled to its footprint, #6718: as wide on the screen as its board, at the same zoom)
  const wide = (sel) => page.eval((ed, s) => document.querySelector(`${ed} .circ-canvas ${s}`).getBoundingClientRect().width, ED, sel);
  const block = await wide('.circ-comp[data-id=F1] .circ-comp-box');
  // (flipped: its parts and wires, the boards drawn; and back)
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-components`) && document.querySelector(`${ed} .circ-canvas [data-id=F1]`), [ED], { what: 'its parts' });
  const board = await wide('[data-id=F1]');
  assert.ok(Math.abs(block - board) / board < 0.15, `the Basys2's block ${block} px wide, its board ${board} px`);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), ED), false);
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-components .circ-comp`).length === 2, [ED], { what: 'its components again' });
  // in Portuguese
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn span`)?.textContent === 'Componentes', [ED], { what: 'Portuguese' });
    assert.deepEqual(await status(page), ['2 componentes · 1 ligação']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

uiTest('#6590 a circuit that is no System\'s bench: no Components button, its parts and wires', E, async (page) => {
  await makeProject(env, { name: 'Plain', kind: 'design', files: { 'src/c.circ.json': JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [{ id: 'D1', type: 'led', x: 0, y: 0 }], wires: [] }) } });
  await page.openProject('Plain');
  await page.eval(() => window.SilinxApp.openFile('src/c.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=D1]`), [ED], { what: 'its parts' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).closest('.asm-group').hidden, ED), true);
  assert.equal(await page.eval((ed) => !!document.querySelector(`${ed} .circ-components`), ED), false);
});
