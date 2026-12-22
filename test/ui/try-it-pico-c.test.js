// UI (#9231, phase 3): a Raspberry Pi Pico's C program run on the bench: a new project's device in C, its row's Try it builds
// its firmware first (clang in the page's worker) and runs its bench in the bench's worker, its LED on GP25 blinking;
// its main.c's editor has no Try it button (one
// function is not tried alone yet); a Pico W's MQTT refusal and a byte lost in a full FIFO said in Portuguese. No warnings
// but the emulation's rate's, where the machine is loaded. The bootrom from the tests' shared folder (SILINX_RP2040_CACHE).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { processorProject } from '../../core/processor-board.js';
import { setupUi, uiTest, makeProject } from './harness.js';
import { runRowItem } from './row-menu.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const RATE = /^WARNING: Try it: bench: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up: Silinx on your computer \(its release's zip, run with Node\.js\) runs it faster$/;
const led = (v) => Object.values(window.Silinx.active?.circuitEditor?.sim()?.boards() ?? {}).some((b) => b?.pins?.GP25 === v);
const stop = () => { const ed = window.Silinx.active?.circuitEditor; if (ed?.simulating()) ed.toggleSim(); };

uiTest('#9231 a Pico in C: its Try it builds its firmware and runs it on the bench, its LED blinking; its texts in Portuguese', E, async (page) => {
  const made = processorProject({ name: 'PicoRun', files: [] }, 'pico', { languages: { python: 'c' } });
  await makeProject(env, { name: 'PicoRun', template: 'empty', files: Object.fromEntries(made.writes.map((w) => [w.path, w.text])) });
  const pj = await env.server.api('GET', '/api/projects/PicoRun');
  await env.server.api('PUT', '/api/projects/PicoRun', { ...pj, fileTree: undefined, board: 'pico', constraints: null, top: '', devices: made.project.devices });
  await page.openProject('PicoRun');
  await page.leftTab('design');
  // its main.c: no Try it button
  await page.eval(async () => { const { app } = await import('/js/app.js'); await app.openFile('pico/main.c'); });
  await page.waitFor(() => /gpio_put/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? ''), [], { what: 'its main.c' });
  assert.equal(await page.eval(() => !!document.querySelector('.doc:not([hidden]) .try-routine-btn')), false);
  await page.treeRow('#hier', 'pico');
  await runRowItem(page, '#hier', 'pico', 'Try it');
  await page.waitFor(led, [1], { what: 'its LED on', timeout: 180000 });
  await page.waitFor(led, [0], { what: 'its LED off', timeout: 120000 });
  await page.waitFor(led, [1], { what: 'its LED on again', timeout: 120000 });
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  for (const l of ["Building pico's firmware first (no pico/build/pico.hex yet)", 'Try it: bench: pico, bench ready, 2 board(s).']) assert.ok(lines.includes(l), `${l}\n${lines.join('\n')}`);
  const problems = lines.filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.ok(problems.every((l) => RATE.test(l)) && problems.length <= 1, problems.join('\n'));
  await page.eval(stop);
  const pt = await page.eval(async () => {
    const i18n = await import('/js/i18n.js');
    await i18n.setLanguage('pt');
    const out = ["pico: no firmware: a .hex of the project (its Build's)", 'pico: UART0 TX: a byte written with its FIFO full, lost (wait while UART_FR_TXFF is set)',
      'pico: its program is in C, which has no Wi-Fi in Silinx yet: its MQTT link needs its Base language to be MicroPython, in its Properties'].map((s) => i18n.t(s));
    await i18n.setLanguage('en');
    return out;
  });
  assert.deepEqual(pt, ['pico: sem firmware: um .hex do projeto (o do seu Construir)', 'pico: UART0 TX: um byte escrito com o seu FIFO cheio, perdido (espere enquanto UART_FR_TXFF está a 1)',
    'pico: o seu programa é em C, que ainda não tem Wi-Fi no Silinx: a sua ligação MQTT precisa que a sua Linguagem de base seja MicroPython, nas suas Propriedades']);
  assert.deepEqual(page.console.filter((c) => /^(error|warn)/.test(c.type)).map((c) => c.text), []);
}, { timeout: 420000 });
