// UI: the logic analyzer of an FPGA of a bench of several (#11281, web/js/capture-ui.js with its device): two Basys2, each its own
// top. aa's Logic Analyzer Settings (its own design's signals, saved on the bench beside its constraints, bb's none), its capture
// read from its own board, found by its USB serial number (adepttool's stand-ins: each board its own core), its window, View
// the Last Capture; what bb says with no settings; in Portuguese too. The console with no errors but the one asked for.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const fixture = (f) => fileURLToPath(new URL(`../fixtures/${f}`, import.meta.url));
const PY = spawnSync('sh', ['-c', 'command -v python3'], { encoding: 'utf8' }).stdout.trim();
const D = '.dlg.capture-dialog';
const top = (n) => `module top(input clk, output led);\n  reg [${n - 1}:0] count = 0;\n  always @(posedge clk) count <= count + 1'b1;\n  assign led = count[${n - 1}];\nendmodule\n`;
const UCF = 'NET "clk" LOC = "B8";\nNET "led" LOC = "M5";\n';
const run = (page, id) => page.eval((p) => document.querySelector(`#procs li[data-proc="${p}"] > .row`).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), id);
const title = (page) => page.eval((d) => document.querySelector(`${d} .dlg-title span`).textContent, D);
const close = (page) => page.eval((d) => [...document.querySelectorAll(`${d} .dlg-buttons .btn`)].pop().click(), D);

uiTest('#11281 two Basys2: each its own logic analyzer, its settings on the bench, its capture from its own board; Portuguese', E, async (page) => {
  const conf = env.server.configDir;
  fs.writeFileSync(path.join(conf, 'config.json'), JSON.stringify({ mode: 'silinx', paths: { adepttool: fixture('adepttool-stub'), adepttoolPython: PY,
    'usb-devices': fixture('usb-devices-stub/usb-devices'), 'arduino-cli': path.join(conf, 'none') } }));
  const board = { vendor: '1443', product: '0007', name: 'Digilent Basys2' }, core = (width, from) => ({ width, depth: 16, fill: 2, samples: Array.from({ length: 16 }, (_, k) => (from + k).toString(16)) });
  fs.writeFileSync(path.join(conf, 'usb-devices.json'), JSON.stringify([board, board]));
  fs.writeFileSync(path.join(conf, 'ila-stub.json'), JSON.stringify({ boards: 2, cores: [core(9, 100), core(4, 0)] }));
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'Pair', template: 'uart-two-fpga' });
  const put = (f, text) => env.server.api('PUT', `/api/projects/Pair/file?path=${encodeURIComponent(f)}`, text);
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', '/api/projects/Pair/file?path=bench.circ.json', undefined, { text: true }));
  const part = (id, label, x, serial) => ({ id, type: 'fpga-basys2', x, y: 0, label, module: 'top', constraints: `${label}/top.ucf`, usb: { serial } });
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'aa', 0, '10146A2B3C4E'), part('N2', 'bb', 400, '10146A2B3C4D')], wires: [] }, null, 2),
    'aa/top.v': top(4), 'bb/top.v': top(9), 'aa/top.ucf': UCF, 'bb/top.ucf': UCF })) await put(f, text);
  await page.openProject('Pair');
  await page.implementation();
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-capture-settings-bb"]'), [], { what: 'the analyzer\'s rows' });
  const before = await page.eval(() => window.__console().length);
  // ---- aa's settings: its own design's signals
  await run(page, 'impl-capture-settings-aa');
  await page.waitFor((d) => document.querySelector(d), [D], { what: 'aa\'s settings' });
  assert.equal(await title(page), 'Logic Analyzer Settings (aa)');
  await page.eval((d) => {
    const dlg = document.querySelector(d), list = dlg.querySelector('.capture-probes');
    for (const o of list.options) o.selected = o.value === 'count';
    list.dispatchEvent(new Event('change'));
    for (const [c, v] of [['.capture-depth', '16'], ['.capture-pre', '2']]) { const f = dlg.querySelector(c); f.value = v; f.dispatchEvent(new Event('input')); }
  }, D);
  assert.match(await page.eval((d) => document.querySelector(`${d} .capture-cost`).textContent, D), /^4 bits × 16 samples/);
  await page.eval((d) => document.querySelector(`${d} .dlg-buttons .btn.primary`).click(), D);
  await page.waitConsole(/^aa: Logic analyzer: count; 16 samples on clk\. Implement the design and program the board to capture them\.$/m);
  const parts = JSON.parse(await readWs(env, 'Pair', 'bench.circ.json')).parts;
  assert.deepEqual(parts.map((p) => [p.label, p.capture?.probes, p.capture?.depth]), [['aa', ['count'], 16], ['bb', undefined, undefined]]);
  // ---- its capture: its own board's (the second listed), in a window of its own
  await run(page, 'impl-capture-aa');
  await page.waitFor(() => window.SilinxApp.findDoc('capture:aa'), [], { what: 'aa\'s capture', timeout: 60000 });
  assert.equal(await page.eval(() => window.SilinxApp.findDoc('capture:aa').title), 'Capture (aa: top)');
  assert.deepEqual(JSON.parse(await readWs(env, 'Pair', 'build/nodes/aa/capture.json')).probes[0].samples.slice(0, 3), ['0x0', '0x1', '0x2']);
  assert.doesNotMatch(await page.eval((c) => window.__console().slice(c), before), /ERROR|WARNING/);
  await page.eval(() => window.SilinxApp.closeDoc?.(window.SilinxApp.findDoc('capture:aa')));
  await run(page, 'impl-capture-view-aa');
  await page.waitFor(() => window.SilinxApp.findDoc('capture:aa'), [], { what: 'aa\'s last capture' });
  // ---- bb: none set, said
  await run(page, 'impl-capture-bb');
  await page.waitConsole(/bb: Analyze Design Using the Logic Analyzer: the device has no capture: Logic Analyzer Settings first\./);
  // ---- Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await run(page, 'impl-capture-settings-aa');
    await page.waitFor((d) => document.querySelector(d), [D], { what: 'the dialog in Portuguese' });
    assert.equal(await title(page), 'Definições do Analisador Lógico (aa)');
    await close(page);
  } finally { await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); }); }
}, { timeout: 180000, skip: !PY && 'no Python 3 here' });
