// UI: the Design pane's Modules (#7198, the project model #7189's phase 10): under the Hierarchy, each module once with its
// views' badges and its uses' count (pong-fpga: debounce ×4, pong ×0, sevenseg ×1), its tip saying where; a click
// selects it, a double-click opens its source; folded and its divider dragged, both kept for the project across a
// reload; in Portuguese. Selected, its instances marked in the Hierarchy; opened, the console says how many its change
// affects; dragged onto the bench's row, a chip of it on the bench. No console error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
// a module of the Modules dragged and dropped onto the Hierarchy's row `sel`
const drop = (page, name, sel) => page.eval((n, s) => {
  const dt = new DataTransfer(), row = document.querySelector(`#mods .mod-row[data-module="${n}"]`), to = document.querySelector(s);
  row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
}, name, sel);
const mods = (page) => page.eval(() => [...document.querySelectorAll('#mods .mod-row')].map((r) => `${r.dataset.module} ${r.querySelector('.mod-uses').textContent}`));

uiTest('#7198 the Design pane\'s Modules: each module once with its uses; selected, opened; folded and resized, kept; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'ModsPj', template: 'pong-fpga' });
  await page.openProject('ModsPj');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelectorAll('#mods .mod-row').length === 3, [], { what: 'the modules', timeout: 30000 });
  assert.deepEqual(await mods(page), ['debounce ×4', 'pong ×0', 'sevenseg ×1']);
  assert.equal(await page.eval(() => document.querySelector('#mods [data-module="sevenseg"] .mod-uses').title), 'Used 1 time(s): display in pong');
  assert.equal(await page.eval(() => document.querySelector('#mods [data-module="pong"] .mod-uses').title), 'Not used: a module of the project no top instantiates');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#mods [data-module="debounce"] .badge')].map((b) => b.textContent)), ['Verilog']);
  // (the Hierarchy's rows untouched: its own, above)
  assert.ok(await page.eval(() => !!document.querySelector('#hier .row[data-key^="m:"]') && !document.querySelector('#hier .mod-row')));
  // (a click selects it, its four instances marked in the Hierarchy; a double-click opens its source, what it affects said)
  await page.click('#mods [data-module="debounce"]');
  assert.equal(await page.eval(() => document.querySelector('#mods .row.sel')?.dataset.module), 'debounce');
  assert.equal(await page.eval(() => document.querySelectorAll('#hier .row.same-mod').length), 4);
  await page.eval(() => document.querySelector('#mods [data-module="debounce"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.path === 'basys2/src/debounce.v', [], { what: 'its source open' });
  await page.waitConsole(/^debounce: this change affects 4 instances$/m);
  // (a Hierarchy's instance selected: its module's others marked too)
  await page.click('#hier .row[data-module="sevenseg"]');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.row.same-mod')].map((r) => r.dataset.module)), ['sevenseg', 'sevenseg']);
  // (dragged onto the bench's row: its chip on the bench)
  await drop(page, 'sevenseg', '#hier .row[data-key="project"]');
  await page.waitConsole(/^sevenseg: its chip U1 placed on the bench$/m);
  const bench = JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'ModsPj', 'bench', 'bench.circ.json'), 'utf8'));
  assert.deepEqual(bench.parts.filter((p) => p.type === 'module:sevenseg').map((p) => p.id), ['U1']);
  // (its divider dragged up: taller; folded; both kept across a reload)
  const h0 = await page.eval(() => document.querySelector('.mods-section').getBoundingClientRect().height);
  const d = await page.eval(() => { const r = document.querySelector('.design-divider').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 2 }; });
  await page.eval(({ x, y }) => {
    const el = document.querySelector('.design-divider');
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 1 }));
    el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y - 60, pointerId: 1 }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y - 60, pointerId: 1 }));
  }, d);
  const h1 = await page.eval(() => document.querySelector('.mods-section').getBoundingClientRect().height);
  const kept = await page.eval(() => document.querySelector('.mods-section').style.height);   // (what is kept: its height, as set)
  assert.match(kept, /^\d+px$/);
  assert.ok(h1 - h0 >= 55 && h1 - h0 <= 66, `${h0} → ${h1}`);   // (60 px up, from where the divider was grabbed)
  await page.click('.mods-caption');
  assert.equal(await page.eval(() => document.querySelector('.mods-section').classList.contains('folded')), true);
  await page.eval(() => location.reload());
  await page.waitFor(() => window.Silinx?.project?.name === 'ModsPj' && document.querySelector('.mods-section'), [], { what: 'reopened', timeout: 30000 });
  await page.leftTab('design');
  assert.equal(await page.eval(() => document.querySelector('.mods-section').classList.contains('folded')), true, 'still folded');
  await page.click('.mods-caption');
  await page.waitFor(() => document.querySelectorAll('#mods .mod-row').length === 3, [], { what: 'unfolded' });
  // (its height as set kept, not its drawn height, which a smaller window or a slower layout may change: #7270's CI run)
  await page.waitFor((k) => document.querySelector('.mods-section').style.height === k, [kept], { what: `its height kept (${kept})` });
  // Portuguese
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => document.querySelector('.mods-caption').textContent.includes('Módulos'), [], { what: 'Módulos' });
    assert.equal(await page.eval(() => document.querySelector('#mods [data-module="debounce"] .mod-uses').title), 'Usado 4 vez(es): dbR em pong, dbL em pong, db1 em pong, db2 em pong');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});


uiTest('#7197 a module dropped on a multi-device project\'s FPGA: in its Modules, its source where it is; the Arduino refuses it; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'ModsSys', template: 'uart-avr', files: { 'src/extra.vhd': 'library ieee;\nuse ieee.std_logic_1164.all;\nentity extra is port (a : in std_logic; y : out std_logic); end extra;\narchitecture r of extra is begin y <= a; end r;\n' } });
  await page.openProject('ModsSys');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#mods .mod-row[data-module="extra"]') && document.querySelector('#hier .row[data-key$=":uno"]'), [], { what: 'the modules and the devices', timeout: 30000 });
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await drop(page, 'extra', '#hier .row[data-key$=":uno"]');
    await page.waitConsole(/extra: uno não tem lista de módulos \(uma FPGA tem\): ponha o módulo na sua pasta$/m);
    await drop(page, 'extra', '#hier .row[data-key$=":fpga"]');
    await page.waitConsole(/^extra colocado em fpga: os seus Módulos agora extra$/m);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  const bench = JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'ModsSys', 'bench', 'bench.circ.json'), 'utf8'));
  assert.deepEqual(bench.parts.find((p) => p.label === 'fpga').modules, ['extra']);
  assert.ok(fs.existsSync(path.join(env.server.workspace, 'ModsSys', 'src', 'extra.vhd')), 'its source where it is');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
