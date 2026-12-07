// UI (#7787): a microcontroller's firmware built before it runs. The uart-avr example with no .hex (as the examples ship
// none): Emulate Node of its uno builds it first (its line, then Build's run, Silinx's AVR assembler, its .hex written),
// then opens the System Emulator; again: nothing built; the browser edition (its page's own build) the same, with the
// record of its build kept so an .asm edited since is built again, said why; in Portuguese too; the run's one warning (uno alone: its serial link's FPGA not run).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { browserEdition } from './browser-edition.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EMU = '.doc:not([hidden]) .sys-emu';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const said = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
// (the console keeps every run's lines: the n-th time a line is written)
const count = (page, text) => page.eval((t) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length, text);
const nth = (page, text, n) => page.waitFor((t, k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length >= k, [text, n], { what: `${text} (${n})`, timeout: 60000 });
const emulate = (page) => page.eval(async () => (await import('/js/system-emu-open.js')).openSystemEmulator('bench.circ.json', null, { nodes: ['uno'] }));
// (the page's own write: its file cache follows, as an edit in its editor)
const edit = (page, more) => page.eval(async (m) => { const { api } = await import('/js/api.js'); const { S } = await import('/js/app.js'); await api.writeFile(S.project.name, 'uno/hello.asm', `${await api.readFile(S.project.name, 'uno/hello.asm')}${m}`); }, more);
// (uno alone: its serial link's other end, the FPGA, not run: the terminal here, the run's one warning)
const WARNINGS = ['WARNING: Emulate Node uno: link serial: fpga is not run, its end uno.Serial is the terminal serial here (9600 baud, 8N1)'];
const FIRST = 'Building uno\'s firmware first (no uno/build/hello.hex yet)';
const DONE = 'Process "Build (System node uno)" completed successfully';

uiTest('#7787 Emulate Node builds a node\'s missing firmware first, then runs it, its one warning; the browser edition the same, an edited .asm built again; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'FwFirst', template: 'uart-avr' });
  const dir = path.join(env.server.workspace, 'FwFirst');
  fs.rmSync(path.join(dir, 'uno/build/hello.hex'), { force: true });
  await page.openProject('FwFirst');
  // the local server's: built first by its Build, then emulated
  await emulate(page);
  await page.waitFor((e) => document.querySelector(e), [EMU], { what: 'the System Emulator', timeout: 60000 });
  const all = await lines(page);
  const at = all.indexOf(FIRST);
  assert.ok(at >= 0, all.join('\n'));
  for (const l of ['System node uno: its program uno/hello.asm for arduino-uno, by Silinx\'s AVR assembler.', 'System node uno: its firmware uno/build/hello.hex, 148 bytes of the flash.', DONE]) assert.ok(all.indexOf(l) > at, `${l}\n${all.join('\n')}`);
  assert.ok(fs.existsSync(path.join(dir, 'uno/build/hello.hex')));
  // up to date: nothing built
  await emulate(page);
  await page.eval(() => new Promise((r) => setTimeout(r, 300)));
  assert.equal(await count(page, FIRST), 1);
  assert.equal(await count(page, DONE), 1);
  // the browser edition: its page's plan and build, the record of its build kept
  fs.rmSync(path.join(dir, 'uno/build/hello.hex'), { force: true });
  await page.eval(browserEdition, true);
  try {
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await emulate(page);
    await nth(page, FIRST, 2);
    await nth(page, DONE, 2);
    assert.ok(fs.existsSync(path.join(dir, 'uno/build/hello.hex')));
    assert.ok(fs.existsSync(path.join(dir, 'build/nodes/uno/firmware/built-from.json')));
    // (its .asm edited since: built again, said why)
    await edit(page, '; edited\n');
    await emulate(page);
    await nth(page, 'Building uno\'s firmware first (uno/hello.asm changed since its last build)', 1);
    await nth(page, DONE, 3);
    // (in Portuguese)
    await edit(page, '; again\n');
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    await emulate(page);
    await page.waitConsole(/^A construir primeiro o firmware de uno \(uno\/hello\.asm mudou desde a sua última construção\)$/m, { timeout: 60000 });
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    await page.eval(browserEdition, false);
  }
  assert.deepEqual([...new Set(await said(page))], WARNINGS, 'its one warning (the console redrawn in English)');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });
