// UI (#9231): a Raspberry Pi Pico's program in C: its main.c opened in the editor, nothing said; Implement's Build on its
// device builds its .hex on the local server, its lines in the console with no warning; the browser edition the same
// bytes, by clang in the page's worker (@silinx/clang-arm, served by this server); an error in its C by its file and line,
// the .hex of before kept. (New Project in C: test/ui/new-project-one-page.test.js; its Properties: system-pico.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { processorProject } from '../../core/processor-board.js';
import { setupUi, uiTest, makeProject } from './harness.js';
import { browserEdition } from './browser-edition.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const said = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
const DONE = 'Process "Build (pico)" completed successfully';
const nth = (page, text, n) => page.waitFor((t, k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length >= k, [text, n], { what: `${text} (${n})`, timeout: 45000 })
  .catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-14).join('\n')}`); });
// (the process before over, not only its last line printed: a Build while one runs is refused)
const build = async (page) => {
  await page.waitFor(async (m) => !(await import(m)).procState.busy, ['/js/state-proc.js'], { what: 'no process running' });
  await page.treeRow('#procs', 'Build', { exact: true, dbl: true });
};

uiTest('#9231 a Pico\'s C built by Implement\'s Build, no warning; the browser edition the same .hex; an error by its line', E, async (page) => {
  const made = processorProject({ name: 'PicoC', files: [] }, 'pico', { languages: { python: 'c' } });
  await makeProject(env, { name: 'PicoC', template: 'empty', files: Object.fromEntries(made.writes.map((w) => [w.path, w.text])) });
  const pj = await env.server.api('GET', '/api/projects/PicoC');
  await env.server.api('PUT', '/api/projects/PicoC', { ...pj, fileTree: undefined, board: 'pico', constraints: null, top: '', devices: made.project.devices });
  const hex = path.join(env.server.workspace, 'PicoC/pico/build/pico.hex');
  await page.openProject('PicoC');
  await page.eval(() => window.SilinxApp.openFile('pico/main.c'));
  await page.waitFor(() => /pico\.h/.test(document.querySelector('.doc:not([hidden]) .editor-host, .doc:not([hidden]) .cm-editor, .doc:not([hidden]) textarea')?.closest('.doc').textContent ?? ''), [], { what: 'main.c in the editor' });
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'pico'), [], { what: 'the device' });
  await page.treeRow('#hier', 'pico', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Build'), [], { what: 'its processes' });
  await build(page);
  await nth(page, DONE, 1);
  assert.ok((await lines(page)).includes('pico: its program (1 C and assembly file(s) of pico/) for the RP2040 (Raspberry Pi Pico), by clang and lld in WebAssembly on this computer.'), (await lines(page)).join('\n'));
  const server = fs.readFileSync(hex, 'utf8');
  fs.rmSync(hex);
  await page.eval(browserEdition, true);
  await page.eval(() => { globalThis.SILINX_ASSETS = new URL('/', location.href).href; });   // (clang-arm served here, as the editions' LAYOUT says)
  try {
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await build(page);
    await nth(page, DONE, 2);
    assert.ok((await lines(page)).includes('pico: its program (1 C and assembly file(s) of pico/) for the RP2040 (Raspberry Pi Pico), by clang and lld in this browser.'), (await lines(page)).join('\n'));
    assert.equal(fs.readFileSync(hex, 'utf8'), server, 'the same firmware');
    assert.deepEqual(await said(page), [], 'no warning');
    await page.eval(async () => { const { api } = await import('/js/api.js'); await api.writeFile('PicoC', 'pico/main.c', '#include "pico.h"\nint main(void) { return nothing; }\n'); });
    await build(page);
    await nth(page, 'ERROR: pico/main.c:2:25: use of undeclared identifier \'nothing\'', 1);
    await page.waitConsole(/^Process failed: the device\(s\) pico failed$/m, { timeout: 60000 });
    assert.equal(fs.readFileSync(hex, 'utf8'), server, 'the firmware of before kept');
  } finally {
    await page.eval(browserEdition, false);
    await page.eval(() => { delete globalThis.SILINX_ASSETS; });
  }
  assert.deepEqual(page.console.filter((c) => /^(error|warn)/.test(c.type)).map((c) => c.text), []);
}, { timeout: 240000 });
