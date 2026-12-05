// UI: a microcontroller's program as its top (#7197, the project model #7189's phase 9): the Files view's Set as Top
// Module on a Pico's .py makes it its node's program (its firmware, written on its bench's part), said in the console;
// again: already; in Portuguese too. An FPGA project's .c (Silinx HLS) offers no such item.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const firmware = (pj) => JSON.parse(fs.readFileSync(path.join(env.server.workspace, pj, 'bench/bench.circ.json'), 'utf8')).parts.find((p) => p.firmware)?.firmware;
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
// a file's menu in the Files view: its items
async function fileMenu(page, file) {
  const i = await page.waitFor((f) => [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.cells[0]?.textContent === f) + 1, [file], { what: file }) - 1;
  await page.rightClick('#files-page tr', { index: i });
  await page.waitForSelector('body > .menu-popup');
  return page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((x) => x.textContent));
}

uiTest('#7197 Set as Top Module on a Pico\'s .py: its program, its firmware; again: already; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'PicoTop', template: 'blinky-pico', files: { 'pico/app.py': 'from machine import Pin\nPin(25, Pin.OUT).value(1)\n' } });
  await page.openProject('PicoTop');
  await page.leftTab('files');
  assert.equal(firmware('PicoTop'), 'pico/main.py');
  assert.ok((await fileMenu(page, 'pico/app.py')).includes('Set as Top Module'));
  await page.click('body > .menu-popup .mi', { text: 'Set as Top Module' });
  await page.waitConsole(/^Set as Top Module: pico\/app\.py is now pico's program, its top \(its firmware pico\/app\.py\)\.$/m);
  assert.equal(firmware('PicoTop'), 'pico/app.py');
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    assert.ok((await fileMenu(page, 'pico/app.py')).includes('Definir como Módulo de Topo'));
    await page.click('body > .menu-popup .mi', { text: 'Definir como Módulo de Topo' });
    await page.waitConsole(/^Definir como Módulo de Topo: pico\/app\.py já é o programa de pico\.$/m);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await problems(page), []);
});

uiTest('#7197 an FPGA project\'s C source: no Set as Top Module', () => env, async (page) => {
  await makeProject(env, { name: 'HlsTop', template: 'isqrt-fpga' });
  await page.openProject('HlsTop');
  await page.leftTab('files');
  assert.ok(!(await fileMenu(page, 'basys2/src/isqrt.c')).includes('Set as Top Module'));
});
