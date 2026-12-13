// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8223): a circuit's ICs in the Design pane's hierarchy, each an instance, `U1 : SN74LS04`, and its virtual chips,
// `U5 : helper`, in the natural order of their instances: on a Circuit project's row (its bench's), then its modules no chip
// uses, their names alone (its top a chip's, its row the top's); under a circuit module's row (lock-circuit's sync); on the
// bench's row of a project with a device, after the device's. An IC's row double-clicked, or its menu's Open, opens its
// circuit with the part selected, in view, its Properties shown. In Portuguese. No warnings, no console error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// the tree's rows: each one's depth, label, its badges' and tags' texts
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => {
  let d = 0;
  for (let li = r.parentElement.parentElement.closest('li'); li; li = li.parentElement.closest('li')) d++;
  return `${'  '.repeat(d)}${r.querySelector('.lbl').textContent} [${[...r.querySelectorAll('.badge, .row-tag')].map((t) => t.textContent).join(', ')}]`;
}));
// (the project's warnings and errors, once each)
const warnings = async (page) => [...new Set((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)))];
const V = (n) => `module ${n}(input a, output y);\n  assign y = a;\nendmodule\n`;
// gates-circuit's bench with a virtual chip of helper (U5) and a 4011 (U10, after U5 in natural order)
const bench = () => {
  const m = JSON.parse(fs.readFileSync(new URL('../../examples/gates-circuit/bench/bench.circ.json', import.meta.url), 'utf8'));
  m.parts.push({ id: 'U10', type: '4011', x: 40, y: 2 }, { id: 'U5', type: 'module:helper', x: 52, y: 2 });
  return JSON.stringify(m, null, 1);
};
const opened = (page, file, id) => page.waitFor((f, i) => window.Silinx.active?.path === f && window.Silinx.active.circuitEditor?.selection().map((x) => x.id).join() === i, [file, id], { what: `${file}, ${id} selected` });
const title = (page) => page.eval(() => document.querySelector('.doc:not([hidden]) .circuit-editor .circ-selection h3')?.textContent ?? null);

uiTest('#8223 a Circuit project: its ICs and its virtual chip as instances, then its module no chip uses; an IC opened; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'IcRows', template: 'gates-circuit', top: 'helper', files: { 'bench.circ.json': bench(), 'src/helper.v': V('helper'), 'src/spare.v': V('spare') } });
  await page.setViewport(1440, 900);
  await page.openProject('IcRows');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:chip:U5"]') && document.querySelector('#hier .row[data-module="spare"]'), [], { what: 'the bench\'s rows', timeout: 30000 });
  assert.deepEqual(await rows(page), ['IcRows [Circuit, Add]', '  U1 : SN74LS04 []', '  U2 : SN74LS10 []', '  U3 : SN74LS10 []', '  U4 : SN74LS20 []',
    '  U5 : helper [Verilog, Virtual]', '  U10 : CD4011B []', '  spare [Verilog, VHDL-2008]']);
  assert.equal(await page.eval(() => document.querySelector('#hier .row[data-key="ic:chip:U1"]').title), 'Hex inverter');
  // (its top, helper, a chip of its bench: its chip's row the top's; an IC's none)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row.top-mod')].map((r) => r.dataset.key)), ['m:chip:U5']);
  // (double-clicked: the bench opened, U1 selected, its Properties shown)
  await page.treeRow('#hier', 'U1 : SN74LS04', { dbl: true, exact: true });
  await opened(page, 'bench.circ.json', 'U1');
  assert.match(await title(page) ?? '', /^U1: /);
  // (its menu's Open: U10 selected)
  await page.leftTab('design');
  await page.treeRow('#hier', 'U10 : CD4011B', { right: true, exact: true });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('body > .menu-popup [role=menuitem]')].map((i) => i.textContent.trim())), ['Open']);
  await page.eval(() => document.querySelector('body > .menu-popup [role=menuitem]').click());
  await opened(page, 'bench.circ.json', 'U10');
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.leftTab('design');
    await page.waitFor(() => document.querySelector('#hier .row[data-key="ic:chip:U1"]')?.title === 'Seis inversores', [], { what: 'its tip in Portuguese' });
    await page.treeRow('#hier', 'U2 : SN74LS10', { right: true, exact: true });
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('body > .menu-popup [role=menuitem]')].map((i) => i.textContent.trim())), ['Abrir']);
    await page.eval(() => document.querySelector('body > .menu-popup [role=menuitem]').click());
    await opened(page, 'bench.circ.json', 'U2');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#8223 a circuit module\'s row: its IC under it (lock-circuit\'s sync), opened in its circuit', E, async (page) => {
  await makeProject(env, { name: 'IcNested', template: 'lock-circuit' });
  await page.setViewport(1440, 900);
  await page.openProject('IcNested');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="ic:safe/synchroniser/U1"]'), [], { what: 'sync\'s IC', timeout: 30000 });
  assert.deepEqual((await rows(page)).filter((r) => /synchroniser|U1/.test(r)), ['    synchroniser : sync [Circuit, Schematic, VHDL-2008]', '      U1 : SN74LS175 []']);
  await page.treeRow('#hier', 'U1 : SN74LS175', { dbl: true, exact: true });
  await opened(page, 'src/sync.circ.json', 'U1');
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#8223 a project with a device: the bench\'s ICs on its row, after the device\'s', E, async (page) => {
  await makeProject(env, { name: 'IcDevice', template: 'blinky-esp32c3' });
  await page.openProject('IcDevice');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="ic:chip:U2"]'), [], { what: 'the bench\'s ICs', timeout: 30000 });
  assert.deepEqual(await rows(page), ['IcDevice [Circuit, Add]', '  esp32c3 [MicroPython, Add]', '    main.py []', '  U1 : SN74LS595 []', '  U2 : SN74LS595 []']);
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
