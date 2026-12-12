// UI (#405, #8135): the System Emulator's terminals (web/js/system-emu-terms.js, out of mountSystemEmulator) mounted
// alone: a run's two terminals, a UART's (its link's baud and frame in its caption) and an ESP32's MicroPython REPL; each
// its output, its input (a line typed, Enter: the line and a newline sent to the run, the input emptied; another key
// sends nothing) and its Real Board… control, kept by node; Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#405 #8135 the System Emulator\'s terminals mounted alone: their captions, a line sent with Enter, their Real Board controls kept; Portuguese', E, async (page) => {
  await page.eval(async () => {
    const { terminalViews } = await import('/js/system-emu-terms.js');
    const sys = { nodes: [{ id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 19200, frame: '7E1' }] },
      { id: 'esp', kind: 'mcu', board: 'esp32-devkit', runtime: 'micropython', interfaces: [] }] };
    const sent = window.__sent = [], reals = window.__reals = new Map();
    const ready = { terminals: ['term', 'esp.repl'], send: (id, bytes) => sent.push([id, bytes]) };
    const host = document.createElement('div');
    host.id = 'terms-alone';
    host.append(...terminalViews({ ready, opts: { system: () => sys }, reals, say: () => {} }));
    document.body.append(host);
  });
  const read = () => page.eval(() => [...document.querySelectorAll('#terms-alone .sys-term')].map((t) => [t.querySelector('.sys-term-cap span').textContent,
    t.querySelector('.sys-term-out').dataset.term, t.querySelector('.sys-term-in').placeholder, t.querySelector('.sys-term-real').textContent]));
  assert.deepEqual(await read(), [
    ['term · 19200 7E1', 'term', 'Type a line, Enter sends it', 'Real Board…'],
    ['esp · MicroPython REPL (USB)', 'esp.repl', 'Type a line, Enter sends it', 'Real Board…']]);
  assert.deepEqual(await page.eval(() => [...window.__reals.keys()]), ['term', 'esp.repl']);
  // a line typed, Enter: sent with its newline, the input emptied; another key: nothing sent
  await page.eval(() => {
    const input = document.querySelector('#terms-alone .sys-term-in');
    input.value = 'hi';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  });
  assert.deepEqual(await page.eval(() => [window.__sent.map(([id, b]) => [id, b]), document.querySelector('#terms-alone .sys-term-in').value]), [[['term', [104, 105, 10]]], '']);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#terms-alone .sys-term-in')?.placeholder === 'Escreva uma linha, Enter envia-a', [], { what: 'Portuguese' });
  assert.equal(await page.eval(() => document.querySelector('#terms-alone .sys-term-real').textContent), 'Placa Real…');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
