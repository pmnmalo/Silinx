// UI (#8118): a lone FPGA tried on its netlist models, as a bench's FPGA (test/ui/system-emu-models.test.js): its row's
// menu's Try it Properties… chooses its model (kept in silinx.json; its model alone, no devices to tick), its Try it makes it
// once, runs it on the bench's drawing, its box naming it, and makes it again once what it is made from changed (#490's, before the Board
// Emulator went); vga-fpga's Post-Synthesis Model on the compiled engine, its VGA monitor drawing the picture (#561);
// blinky-fpga's Post-Map Model on the event-driven engine, its LEDs moving, again after a Power cycle (#695, #698); a device
// whose toolchain makes no model has no such item. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { onBench, stopBench, untilBenchLeds, benchLeds } from './try-device.js';
import { rowItems, runRowItem } from './row-menu.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BAR = '.doc:not([hidden]) .try-panel';
const logText = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const count = async (page, line) => (await logText(page)).filter((l) => l === line).length;
// (a run slowed down to keep up, #7199: the machine's load, said once, not the design's; the rest none)
const SLOW = /^WARNING: Try it: basys2: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up/;
const clean = async (page) => {
  assert.deepEqual((await logText(page)).filter((l) => /^(WARNING|ERROR)/.test(l) && !SLOW.test(l)), []);
  assert.deepEqual(page.console.filter((c) => ['error', 'warning', 'warn'].includes(c.type)).map((c) => c.text), []);
};
async function open(page, name, template, edit = null) {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name, template });
  await edit?.();
  await page.openProject(name);
  await page.leftTab('design');
  return page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
}
// its Try it Properties: the model `m` chosen
async function choose(page, dev, m, item = 'Try it Properties…') {
  await page.leftTab('design');
  await runRowItem(page, '#hier', dev, item);
  await page.waitFor(() => document.querySelector('.dlg .sys-emu-model'), [], { what: 'its model\'s choice' });
  const seen = await page.eval(() => ({ options: [...document.querySelector('.dlg .sys-emu-model').options].map((o) => o.textContent), boxes: document.querySelectorAll('.dlg input[type=checkbox]').length, title: document.querySelector('.dlg .dlg-title span').textContent,
    labels: [...document.querySelectorAll('.dlg .sys-emu-props label span')].map((x) => x.textContent), gap: Math.round((() => { const r = document.querySelector('.dlg .sys-emu-model-row'), s = r.querySelector('span').getBoundingClientRect(); return r.querySelector('select').getBoundingClientRect().left - s.right; })()) }));
  assert.equal(seen.gap, 8, 'the line and its list apart');
  await page.eval((v) => { document.querySelector('.dlg .sys-emu-model').value = v; document.querySelector('.dlg .dlg-buttons .btn').click(); }, m);
  await page.waitNoDialog();
  return seen;
}
// its Try it, running on the model named `name`
async function tryIt(page, dev, name, item = 'Try it') {
  await stopBench(page);
  await page.leftTab('design');
  await runRowItem(page, '#hier', dev, item);
  await onBench(page, { what: `Try it on ${name}`, timeout: 240000 });
  await page.waitFor((b, n) => document.querySelector(`${b} .sysemu-fpga .sysemu-model`)?.textContent.includes(n), [BAR, name], { what: 'its model named in its box' });
}
const nodeOf = (page) => page.eval(() => document.querySelector('.doc:not([hidden]) .try-panel .sysemu-fpga').dataset.node);

uiTest('#8118 #490 a lone FPGA on its Post-Synthesis model: chosen in its Try it Properties, made once and run, made again after a change; Portuguese', E, async (page) => {
  const dev = await open(page, 'OwnModel', 'gates-fpga');
  assert.deepEqual(await choose(page, dev, 'postsynth'), { options: ['Behavioral (RTL)', 'Post-Synthesis', 'Post-Translate', 'Post-Map', 'Post-Place & Route'], boxes: 0, title: 'Try it Properties', labels: ['The model it runs on:'], gap: 8 });
  await page.waitConsole(/^Try it Properties: Try it runs every device; basys2 on its Post-Synthesis model$/m);
  await page.waitFor(async () => !!(await (await fetch('/api/projects/OwnModel')).json()).system, [], { what: 'its model saved' });
  assert.deepEqual(JSON.parse(await readWs(env, 'OwnModel', 'silinx.json')).system, { emulate: { models: { basys2: 'postsynth' } } });
  const FIRST = 'Try it: basys2: basys2\'s post-synthesis model is not made yet: its flow makes it first.', AGAIN = 'Try it: basys2: basys2\'s post-synthesis model is out of date: its flow makes it again.';
  await tryIt(page, dev, 'Post-Synthesis');
  assert.equal(await count(page, FIRST), 1);
  assert.ok((await logText(page)).some((l) => /^Try it: \S+ on its board, its Post-Synthesis model$/.test(l)));
  // again: not made again
  await tryIt(page, dev, 'Post-Synthesis');
  assert.deepEqual([await count(page, FIRST), await count(page, AGAIN)], [1, 0]);
  // what it is made from changed (its constraints: its one HDL file is its schematic's, made again from it), the project
  // opened again (its marks kept): out of date, made again, once
  await stopBench(page);
  const src = await page.eval(() => window.Silinx.project.constraints);
  await writeWs(env, 'OwnModel', src, `${await readWs(env, 'OwnModel', src)}# changed\n`);
  await page.openProject('OwnModel');
  await tryIt(page, dev, 'Post-Synthesis');
  assert.equal(await count(page, AGAIN), 1);
  // Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    const pt = await choose(page, dev, 'rtl', 'Propriedades do Experimentar…');
    assert.deepEqual([pt.title, pt.options[1], pt.labels], ['Propriedades do Experimentar', 'Pós-Síntese', ['O modelo em que corre:']]);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await clean(page);
}, { timeout: 480000 });

uiTest('#8118 #561 vga-fpga\'s Post-Synthesis model on the compiled engine: its VGA monitor draws the picture', E, async (page) => {
  const dev = await open(page, 'OwnVga', 'vga-fpga');
  await choose(page, dev, 'postsynth');
  await tryIt(page, dev, 'Post-Synthesis');
  assert.equal(await page.eval((b) => document.querySelector(`${b} .sysemu-engine`).value, BAR), 'compiled');
  await page.waitFor((b) => document.querySelector(`${b} .emu-vga-nosig`)?.hidden, [BAR], { what: 'a picture', timeout: 120000 });
  await page.waitFor((b) => /^640×480 · 59\.\d\d Hz/.test(document.querySelector(`${b} .emu-vga-stat`)?.textContent ?? ''), [BAR], { what: 'its frames timed', timeout: 120000 });
  await clean(page);
}, { timeout: 480000 });

uiTest('#8118 #695 #698 blinky-fpga\'s Post-Map model on the event-driven engine: its LEDs move, again after a Power cycle', E, async (page) => {
  // (a divider of 625, its light a step every 20 000 cycles: #695's, the event-driven engine far slower than the board)
  const dev = await open(page, 'OwnMap', 'blinky-fpga', async () => {
    const f = JSON.parse(await readWs(env, 'OwnMap', 'silinx.json')).files.map((x) => x.path).find((x) => /(^|\/)top\.vhd$/.test(x)), text = await readWs(env, 'OwnMap', f);
    assert.match(text, /DIV {6}: integer := 0;/);
    await writeWs(env, 'OwnMap', f, text.replace(/DIV {6}: integer := 0;/, 'DIV      : integer := 625;'));
  });
  await choose(page, dev, 'postmap');
  await tryIt(page, dev, 'Post-Map');
  await page.eval((b) => { const s = document.querySelector(`${b} .sysemu-engine`); s.value = 'event'; s.dispatchEvent(new Event('change', { bubbles: true })); }, BAR);
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-engine`)?.value === 'event', [BAR], { what: 'the event-driven engine' });
  try {
    const node = await nodeOf(page);
    const moves = async (what) => {
      const was = await untilBenchLeds(page, node, (l) => l.some(Boolean), { what: `${what}: an LED lit`, timeout: 120000 });
      await untilBenchLeds(page, node, (l) => l.some(Boolean) && l.join() !== was.join(), { what: `${what}: another LED`, timeout: 120000 });
    };
    await moves('its run');
    await page.click(`${BAR} .try-bar .asm-btn`, { text: '⟲ Power cycle' });
    await moves('after a Power cycle');
    assert.equal((await benchLeds(page, node)).length, 8);
  } finally { await page.eval(async () => { const [{ prefKey }, { ENGINE_KEY }] = await Promise.all([import('/js/prefs.js'), import('/core/emulate-engine.js')]); localStorage.removeItem(prefKey(ENGINE_KEY)); }); }
  await clean(page);
}, { timeout: 480000 });

uiTest('#8118 a device whose toolchain makes no model: no Try it Properties… in its menu', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OwnNone', template: 'blinky-fpga', board: 'step-mxo2' });
  await page.openProject('OwnNone');
  await page.leftTab('design');
  const dev = await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
  const items = await rowItems(page, '#hier', dev);
  assert.ok(items.includes('Try it') && !items.includes('Try it Properties…'), String(items));
});
