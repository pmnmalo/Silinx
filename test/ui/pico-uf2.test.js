// UI (#9231): a Raspberry Pi Pico's C program given as its .uf2: Implement's Program on its device builds the firmware first,
// then downloads pico.uf2, no board connected nor asked for, the console saying how to copy it to the RPI-RP2 drive; the
// browser edition the same bytes, made in the page; Portuguese. No warnings. (Its blocks: test/rp2040-compile.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { processorProject } from '../../core/processor-board.js';
import { setupUi, uiTest, makeProject } from './harness.js';
import { browserEdition } from './browser-edition.mjs';
import { ROOT } from '../server-helpers.js';

let env;
before(async () => {
  env = await setupUi();
  if (!env?.server) return;
  // (the USB listing's stand-in, no board there: this computer's own never read)
  fs.writeFileSync(path.join(env.server.configDir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { 'usb-devices': path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices') } }));
  fs.writeFileSync(path.join(env.server.configDir, 'usb-devices.json'), '[]');
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const nth = (page, text, n) => page.waitFor((t, k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length >= k, [text, n], { what: `${text} (${n})`, timeout: 45000 })
  .catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-20).join('\n')}`); });
// (a download's name and bytes, kept by the page instead of saved)
const CATCH_DOWNLOADS = () => {
  const click = HTMLAnchorElement.prototype.click, url = URL.createObjectURL, blobs = new Map();
  window.__downloads = [];
  URL.createObjectURL = (b) => { const u = url(b); blobs.set(u, b); return u; };
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return click.call(this);
    const d = { name: this.download };
    window.__downloads.push(d);
    blobs.get(this.href).arrayBuffer().then((b) => { d.bytes = [...new Uint8Array(b)]; });
  };
};
const download = (page, n) => page.waitFor((k) => window.__downloads.length === k && window.__downloads[k - 1].bytes && window.__downloads[k - 1], [n], { what: `download ${n}` });
const program = async (page, label = 'Program') => {
  await page.waitFor(async (m) => !(await import(m)).procState.busy, ['/js/state-proc.js'], { what: 'no process running' });
  await page.treeRow('#procs', label, { exact: true, dbl: true });
};
const DONE = 'Process "Program (pico)" completed successfully';
const COPY = "pico: hold the board's BOOTSEL button while you plug in its USB cable, then copy pico.uf2 to the RPI-RP2 drive that appears: the board starts the program.";

uiTest('#9231 a Pico\'s C, Program: built first, its pico.uf2 downloaded and how to copy it said; the browser edition the same file; Portuguese', E, async (page) => {
  const made = processorProject({ name: 'PicoDrop', files: [] }, 'pico', { languages: { python: 'c' } });
  await makeProject(env, { name: 'PicoDrop', template: 'empty', files: Object.fromEntries(made.writes.map((w) => [w.path, w.text])) });
  const pj = await env.server.api('GET', '/api/projects/PicoDrop');
  await env.server.api('PUT', '/api/projects/PicoDrop', { ...pj, fileTree: undefined, board: 'pico', constraints: null, top: '', devices: made.project.devices });
  const uf2 = path.join(env.server.workspace, 'PicoDrop/pico/build/pico.uf2');
  await page.openProject('PicoDrop');
  await page.eval(CATCH_DOWNLOADS);
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'pico'), [], { what: 'the device' });
  await page.treeRow('#hier', 'pico', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Program'), [], { what: 'its processes' });
  await program(page);
  await nth(page, DONE, 1);
  const first = await download(page, 1), server = [...fs.readFileSync(uf2)];
  assert.equal(first.name, 'pico.uf2');
  assert.deepEqual(first.bytes, server, 'the file beside its .hex');
  assert.deepEqual(first.bytes.slice(0, 4), [0x55, 0x46, 0x32, 0x0a], 'UF2');
  let all = await lines(page);
  for (const l of ["Building pico's firmware first (no pico/build/pico.hex yet)", COPY, 'pico: pico.uf2 downloaded.', 'Program: 0 device(s) programmed, 0 failed, 0 not programmed, 1 given as a .uf2 (pico).']) assert.ok(all.includes(l), `${l}\n${all.join('\n')}`);
  assert.deepEqual(all.filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
  assert.equal(await page.eval(() => document.querySelectorAll('.dlg').length), 0, 'nothing asked');
  // the browser edition: the same file made in the page, none written in the project
  fs.rmSync(uf2);
  await page.eval(browserEdition, true);
  await page.eval(() => { globalThis.SILINX_ASSETS = new URL('/', location.href).href; });
  try {
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await program(page);
    await nth(page, DONE, 2);
    assert.deepEqual(await download(page, 2), first);
    assert.equal(fs.existsSync(uf2), false);
    all = await lines(page);
    assert.equal(all.filter((l) => l === COPY).length, 2);
    assert.deepEqual(all.filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
  } finally {
    await page.eval(browserEdition, false);
    await page.eval(() => { delete globalThis.SILINX_ASSETS; });
  }
  // Portuguese
  await page.eval(async () => { await (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await page.eval(async () => (await import('/js/bench-program-ui.js')).runProgramNodes('pico', 'Program'));
    await nth(page, 'pico: pico.uf2 descarregado.', 1);
    assert.ok((await lines(page)).some((l) => l.startsWith('pico: mantenha premido o botão BOOTSEL da placa enquanto liga o seu cabo USB, depois copie pico.uf2 ')), (await lines(page)).join('\n'));
  } finally { await page.eval(async () => { await (await import('/js/i18n.js')).setLanguage('en'); }); }
  assert.deepEqual(page.console.filter((c) => /^(error|warn)/.test(c.type)).map((c) => c.text), []);
}, { timeout: 240000 });
