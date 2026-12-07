// UI (#7516): the Design pane's one tree as the maintainer uses it. The Library's row last, after the device's; a Library
// module that is the device's top: its row in the Library its own icon and its source's badge alone (no top's icon, no
// target views), its row under the device the top's; the action tag "Add" (pt "Adicionar"), the Library's tag a note
// (outlined, no button); a Library module's row dragged onto the bench: its chip's row in the tree at once. A drawn Library
// module (traffic's Boolean algebra, lamps, moved into lib/): in the Library and as a chip on the bench its source's type and
// its drawing's views, no target language; under the device its language too. Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'library ieee; use ieee.std_logic_1164.all;\nentity common is port (a : in std_logic; y : out std_logic); end common;\narchitecture rtl of common is begin y <= not a; end rtl;\n';
// the row `sel`'s icon (its first svg's outerHTML), its badges, its tags (text, element)
const rowOf = (page, sel) => page.eval((s) => { const r = document.querySelector(s); return r && { cls: r.className, ico: r.querySelector('svg')?.outerHTML ?? '', badges: [...r.querySelectorAll('.badge')].map((b) => b.textContent), tags: [...r.querySelectorAll('.row-tag')].map((t) => [t.textContent, t.tagName]) }; }, sel);
const topRows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row[data-key="project"] + ul > li > .row')].map((r) => r.dataset.key));

uiTest('#7516 the Library\'s row last, its module its own icon and badge though the device\'s top; Add; the Library tag a note; a drop shown at once; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TreeFix', board: 'basys2', top: 'common', files: { 'lib/common.vhd': TOP } });
  await page.openProject('TreeFix');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]'), [], { what: 'the Library\'s row', timeout: 30000 });
  // (the Library's row last under the project's)
  const keys = await topRows(page);
  assert.equal(keys.at(-1), 'library', keys.join(', '));
  // (its module: not the top's icon nor class; its source's badge alone; under the device, the top's)
  const inLib = await rowOf(page, '#hier .row[data-key="library"] + ul > li > .row[data-module="common"]');
  const dev = await rowOf(page, '#hier .row[data-key="device"] + ul .row[data-module="common"]');
  assert.ok(!/top-mod/.test(inLib.cls), inLib.cls);
  assert.ok(/top-mod/.test(dev.cls), dev.cls);
  assert.notEqual(inLib.ico, dev.ico);
  assert.deepEqual(inLib.badges, ['VHDL-93']);   // (an HDL module's source type its language)
  // (the tags: the device's Add a button, the Library's tag a note)
  assert.deepEqual((await rowOf(page, '#hier .row[data-key="device"]')).tags, [['Add', 'BUTTON']]);
  assert.deepEqual(inLib.tags, [['Library', 'SPAN']]);
  assert.equal(await page.eval(() => getComputedStyle(document.querySelector('#hier .row-tag[data-tag=library]')).backgroundColor), 'rgba(0, 0, 0, 0)');
  // (the Library module dragged onto the bench: its chip's row at once)
  await page.eval(() => {
    const dt = new DataTransfer(), row = document.querySelector('#hier .row[data-key="library"] + ul .row[data-module="common"]'), to = document.querySelector('#hier .row[data-key="project"]');
    row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  // (no menu, #7801: the chip placed at once, the module's file where it was)
  await page.waitConsole(/^common: its virtual chip U\d+ placed on the bench$/m);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row[data-key^="m:chip:"]')].some((r) => r.dataset.module === 'common'), [], { what: 'the chip\'s row at once' });
  assert.equal(await page.eval(() => document.querySelector('body > .menu-popup')), null);
  assert.deepEqual(await page.eval(() => (window.Silinx.fileTree || []).filter((f) => /common\.vhd$/.test(f))), ['lib/common.vhd']);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);   // (no warnings)
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .row-tag[data-tag=add]')?.textContent === 'Adicionar', [], { what: 'Adicionar' });
    assert.equal(await page.eval(() => getComputedStyle(document.querySelector('#hier .row[data-key="device"] .row-tag[data-tag=add]')).textTransform), 'uppercase');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#7516 a drawn Library module\'s badges: its source\'s type and views in the Library and on the bench, no target language; under the device its language too', E, async (page) => {
  await makeProject(env, { name: 'TreeBadges', template: 'traffic-fpga' });
  const dir = `${env.server.workspace}/TreeBadges`;
  for (const f of ['lamps.bool.json', 'lamps.vhd']) await env.server.api('POST', '/api/projects/TreeBadges/rename', { from: `basys2/src/${f}`, to: `lib/${f}` });
  const d = JSON.parse(fs.readFileSync(`${dir}/lib/lamps.bool.json`, 'utf8'));
  fs.writeFileSync(`${dir}/lib/lamps.bool.json`, JSON.stringify({ ...d, generatedFile: 'lib/lamps.vhd' }, null, 2));
  const bench = JSON.parse(fs.readFileSync(`${dir}/bench.circ.json`, 'utf8'));
  bench.parts.push({ id: 'U9', type: 'module:lamps', x: 0, y: 500 });
  fs.writeFileSync(`${dir}/bench.circ.json`, JSON.stringify(bench, null, 2));
  await page.openProject('TreeBadges');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"] + ul .row[data-module="lamps"] .badge') && document.querySelector('#hier .row[data-key="m:chip:U9"]'), [], { what: 'the Library\'s and the chip\'s rows', timeout: 30000 });
  const lib = await rowOf(page, '#hier .row[data-key="library"] + ul .row[data-module="lamps"]');
  const chip = await rowOf(page, '#hier .row[data-key="m:chip:U9"]');
  const dev = await rowOf(page, '#hier .row[data-key="device"] + ul .row[data-module="lamps"]');
  assert.deepEqual(lib.badges, ['Algebra', 'Schematic']);
  assert.deepEqual(chip.badges, ['Algebra', 'Schematic']);
  assert.deepEqual(dev.badges, ['Algebra', 'Schematic', 'VHDL-2008']);   // (the project's VHDL standard's)
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
