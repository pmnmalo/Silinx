// UI (#8945): a MicroPython device's Program. A single device project of a Raspberry Pi Pico, its Implement tree's Program
// on (no longer off); run with no board the local server sees, Choose the Board offers Web Serial…: its program written
// over its raw REPL on a fake Web Serial port, a simulated MicroPython board's (core/raw-repl-sim.js), as main.py, read
// back, the board soft-reset; the console's lines exactly, the board's file system its program; Skip: not programmed,
// said; a board with no MicroPython: why said. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const isOff = (page, label) => page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l)?.classList.contains('disabled') ?? null, label);
const run = (page, label) => page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const runLines = async (page, what) => { const all = await lines(page), i = all.findLastIndex((l) => l.includes(what) && !/^Process /.test(l)); return all.slice(i).filter((l) => l.trim()); };
const create = (page, name, board) => page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), name, board);
const dlg = (page) => page.waitFor(() => document.querySelector('.dlg .dlg-title span')?.textContent === 'Choose the Board', [], { what: 'Choose the Board' });
const press = (page, label) => page.eval((l) => [...document.querySelectorAll('.dlg .dlg-buttons button')].find((b) => b.textContent === l).click(), label);

// a fake Web Serial in the page: its port a simulated MicroPython board's on a Pico's USB id (window.__board, window.__port)
const FAKE_SERIAL = async (faults) => {
  const { MicroPythonBoard } = await import('/core/raw-repl-sim.js');
  const { simulatedPort } = await import('/core/stk500-sim.js');
  window.__board = new MicroPythonBoard({ files: { 'main.py': 'print("the old program")\n' }, faults });
  window.__port = simulatedPort(window.__board, { usbVendorId: 0x2e8a, usbProductId: 0x0005 });
  Object.defineProperty(navigator, 'serial', { configurable: true, value: { async requestPort(o) { window.__asked = o; return window.__port; } } });
};

uiTest('#8945 a Pico\'s Program: on; over Web Serial, its program written as main.py over its raw REPL, read back, the board soft-reset; Skip; no MicroPython', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await create(page, 'PicoProg', 'pico');
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'Program'), [], { what: 'the Pico\'s Implement' });
  assert.equal(await isOff(page, 'Program'), false, 'its Program on');
  const main = await page.eval(async () => (await import('/js/api.js')).api.readFile('PicoProg', 'pico/main.py'));

  // Skip: not programmed, said
  await page.eval(FAKE_SERIAL);
  await run(page, 'Program');
  await dlg(page);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .dlg-buttons button')].map((b) => b.textContent)), ['Web Serial…', 'Skip']);
  await press(page, 'Skip');
  await page.waitConsole(/^Process failed: /m, { timeout: 30000 });
  assert.equal(await page.eval(() => window.__board.text('main.py')), 'print("the old program")\n', 'nothing written');

  // Web Serial…: its program written
  await run(page, 'Program');
  await dlg(page);
  await press(page, 'Web Serial…');
  await page.waitConsole(/^Process "Program \(pico\)" completed successfully$/m, { timeout: 30000 });
  assert.deepEqual(await runLines(page, 'Program (pico)'), ['Started : "Program (pico)".',
    'pico: writing pico/main.py as main.py on USB 2e8a:0005 over its raw REPL (115200 baud, Web Serial).',
    `pico: main.py written (${main.length} bytes, read back the same).`,
    'pico: the board soft-reset: MicroPython runs its main.py.',
    'Program summary (each board in turn):', '  pico: programmed, pico/main.py by its raw REPL (Web Serial)',
    'Program: 1 device(s) programmed (pico), 0 failed, 0 not programmed.', 'Process "Program (pico)" completed successfully']);
  assert.deepEqual(await page.eval(() => [window.__board.text('main.py'), window.__board.resets, window.__asked]), [main, 1, { filters: [{ usbVendorId: 0x2e8a, usbProductId: 0x0005 }] }]);

  // a board with no MicroPython: why said
  await page.eval(FAKE_SERIAL, { silent: true });
  await run(page, 'Program');
  await dlg(page);
  await press(page, 'Web Serial…');
  // (its own run's end: the Skip's run ended the same way)
  await page.waitConsole(/^ERROR: pico: its board did not answer as MicroPython's raw REPL/m, { timeout: 30000 });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === 'Process failed: the device(s) pico not programmed').length === 2, [], { what: 'its run\'s end' });
  assert.deepEqual((await runLines(page, 'Program (pico)')).filter((l) => /^(WARNING|ERROR)/.test(l)),
    ['ERROR: pico: its board did not answer as MicroPython\'s raw REPL (no "raw REPL; CTRL-B to exit"): is MicroPython on it?']);
  assert.deepEqual((await lines(page)).filter((l) => /^WARNING/.test(l)), [], 'no warnings');
});
