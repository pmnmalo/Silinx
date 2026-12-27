// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// UI (#11285): a board's own Try it, from its row, runs with the parts of its bench whatever other device stands there:
// blinky-pico with a Basys2 beside it, a wire between them: the bench's circuit runs with the Pico, and the Basys2, not run, is said
// once, in Portuguese too. No other warning, no error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { problems } from './console-helpers.js';
import { onBench, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
async function tryRow(page, label, item) {
  await page.rightClick('#hier .row .lbl', { text: label });
  await page.waitFor((t) => [...document.querySelectorAll('body > .menu-popup .mi')].some((i) => i.textContent.trim() === t), [item], { what: item });
  await page.click('body > .menu-popup .mi', { text: item });
}

uiTest('#11285 a board tried by itself keeps the parts of its bench beside another device; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'Beside', template: 'blinky-pico' });
  // (a Basys2 placed on its bench, a wire to it from the Pico)
  await page.openProject('Beside');
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const { partPins } = await import('/core/circuit-parts.js');
    const m = JSON.parse(await api.readFile('Beside', 'bench.circ.json'));
    const other = { id: 'ZZ1', type: 'fpga-basys2', x: 600, y: 0, label: 'zz' }, pico = m.parts.find((p) => p.type === 'pico');
    const at = (p, name) => { const q = partPins(p).find((x) => x.name === name); return [q.x, q.y]; };
    m.parts.push(other);
    m.wires.push({ id: 'WZZ', points: [at(pico, 'GP28'), at(other, 'JA1')] });
    await api.writeFile('Beside', 'bench.circ.json', `${JSON.stringify(m, null, 2)}\n`);
  });
  await page.openProject('Beside');
  await page.leftTab('design');
  await tryRow(page, 'pico', 'Try it');
  await onBench(page, { what: 'the Pico on its bench' });
  await page.waitConsole(/^Try it: pico: pico, bench ready, \d+ board\(s\)\.$/m);
  await stopBench(page);
  assert.deepEqual(await problems(page), ['WARNING: Try it: pico: circuit bench: zz is not run, what is wired to it is left open']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.leftTab('design');
    await tryRow(page, 'pico', 'Experimentar');
    await onBench(page, { what: 'the Pico on its bench again' });
    await page.waitConsole(/circuito bench: zz não corre, o que está ligado a ele fica em aberto/);
    await stopBench(page);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 420000 });
