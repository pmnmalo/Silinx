// UI: the Arduino Uno R4 WiFi (#10124): a program that shows a picture on its LED matrix, run by Try it on its drawing: its
// lit LEDs lit and no other, their brightness, their tip, in English and in Portuguese; stopped, dark. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, writeWs, makeProject } from './harness.js';
import { tryDeviceOnBench, boardArtOf } from './try-device.js';
import { newProjectJson } from '../../core/project-defaults.js';
import { processorProject } from '../../core/processor-board.js';
import { nodeRa4m1 } from '../../core/bench-plan.js';
import { buildRa4m1Node } from '../../core/ra4m1-device-build.js';
import { clangRun } from '../stm32-lib.mjs';
import { SCAN } from '../uno-r4-matrix-lib.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const problems = (page) => page.console.filter((c) => ['warning', 'warn', 'error'].includes(c.type)).map((c) => c.text);
const ED = '.doc:not([hidden]) .circuit-editor';
const FRAME = [0xA5A5F00F, 0x12345678, 0xFFFF0000], ON = Array.from({ length: 96 }, (_, i) => i).filter((i) => (FRAME[i >> 5] >>> (i & 31)) & 1);

uiTest('#10124 Try it on an Uno R4 WiFi: its LED matrix shows the program\'s picture, no other LED lit; its tip in Portuguese too; stopped, dark', E, async (page) => {
  const name = 'R4Wifi', r = processorProject(newProjectJson(name), 'uno-r4-wifi'), files = Object.fromEntries(r.writes.map((w) => [w.path, w.text]));
  const main = Object.keys(files).find((f) => /main\.c$/.test(f)), id = main.split('/')[0];
  files[main] = SCAN(FRAME);
  await makeProject(env, { name, top: '', files });
  await writeWs(env, name, 'silinx.json', JSON.stringify(r.project, null, 2));
  const n = { id, kind: 'mcu', board: 'uno-r4-wifi', firmware: r.firmware }, prog = nodeRa4m1(n, [main]);
  const built = await buildRa4m1Node(n, prog, async (p) => files[p], clangRun);
  assert.deepEqual([built.ok, built.warnings], [true, 0], built.error);
  await writeWs(env, name, prog.hex, built.hex);
  await page.openProject(name);
  await tryDeviceOnBench(page, id);
  const art = await boardArtOf(page, id);
  const matrix = () => page.eval((x) => [...document.querySelector(x).closest('[data-id]').querySelectorAll('[data-part=matrix]')].map((e) => ({
    k: Number(e.dataset.k), on: e.classList.contains('circ-bd-on'), light: Number(e.getAttribute('fill-opacity') ?? 0), tip: e.querySelector('title')?.textContent })), art);
  const until = async (want) => { let m; for (let k = 0; k < 400; k++) { m = await matrix(); if (m.length === 96 && String(m.filter((q) => q.on).map((q) => q.k)) === String(want)) return m; await new Promise((f) => setTimeout(f, 300)); } throw new Error(`lit: ${m.filter((q) => q.on).map((q) => q.k)}`); };
  const m = await until(ON);
  assert.ok(m.filter((q) => q.on).every((q) => q.light > 0.85), 'fully lit');
  const tips = async () => [...new Set((await matrix()).map((q) => q.tip))];
  assert.deepEqual(await tips(), ['LED matrix, 12 x 8']);
  await page.screenshot(`${env.shotDir}/uno-r4-wifi-matrix.png`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((x) => document.querySelector(x).closest('[data-id]').querySelector('[data-part=matrix] title')?.textContent === 'Matriz de LEDs, 12 x 8', [art], { what: 'the tip in Portuguese' });
    assert.deepEqual(await tips(), ['Matriz de LEDs, 12 x 8']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.deepEqual((await matrix()).filter((q) => q.on), []);
  assert.deepEqual(problems(page), []);
}, { timeout: 300000 });
