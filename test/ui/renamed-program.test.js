// UI (#11753): the only program of a microcontroller renamed, in the Files view and in the Design pane, then run by its Try it with
// nothing else done: the renamed one is built first and run, in the browser edition too. (The MCP's: test/mcp-renamed-program.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { problems } from './console-helpers.js';
import { setupUi, uiTest, makeProject } from './harness.js';
import { browserEdition } from './browser-edition.mjs';
import { tryDeviceOnBench, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// (the console keeps every run's lines: the n-th time a line is written)
const nth = (page, text, n) => page.waitFor((t, k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length >= k, [text, n], { what: `${text} (${n})`, timeout: 60000 });
const emulate = async (page) => { await stopBench(page); await tryDeviceOnBench(page, 'uno'); };
const WARNINGS = ['WARNING: Try it: uno: link serial: fpga is not run, its end uno.Serial is the terminal serial here (9600 baud, 8N1)'];
const DONE = 'Process "Build (uno)" completed successfully';

uiTest('#11753 the only program of a device renamed, in the Files view and in the Design pane: Try it builds and runs the renamed one, nothing else done; the browser edition too', E, async (page) => {
  await makeProject(env, { name: 'FwNamed', template: 'uart-avr' });
  const dir = path.join(env.server.workspace, 'FwNamed'), there = (f) => fs.existsSync(path.join(dir, f));
  await page.openProject('FwNamed');
  const rename = async (row, to) => {
    // (the Files view's row by its path, the Design pane's by its name)
    await page.waitFor((q) => (window.__row = document.querySelector(`#files-page tr[data-file="${q}"]`) ?? [...document.querySelectorAll('#hier .row')].find((x) => x.textContent.includes(q))), [row], { what: `the row ${row}`, timeout: 20000 });
    await page.eval(() => window.__row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })));
    await page.click('body > .menu-popup .mi', { text: 'Rename…' });
    await page.waitDialog('Rename');
    await page.eval((t) => { const i = document.querySelector('.dlg-overlay .form-grid input[type=text]'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); }, to);
    await page.dialogButton('Rename');
    await page.waitFor((t) => window.Silinx.fileTree.includes(t) && !window.SilinxApp.history.busy(), [to], { what: `${to} there` });
  };
  const built = async (name, n) => { await emulate(page); await nth(page, `uno: its firmware uno/build/${name}.hex, 148 bytes of the flash.`, 1); await nth(page, DONE, n); assert.ok(there(`uno/build/${name}.hex`)); };
  await rename('uno/hello.asm', 'uno/one.asm');
  await built('one', 1);
  await rename('one.asm', 'uno/two.asm');
  await built('two', 2);
  await page.eval(browserEdition, true);
  try {
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await rename('uno/two.asm', 'uno/three.asm');
    await built('three', 3);
  } finally { await stopBench(page); await page.eval(browserEdition, false); }
  assert.deepEqual([...new Set(await problems(page))], WARNINGS);
}, { timeout: 240000 });
