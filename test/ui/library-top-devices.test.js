// UI (#8298, #8299, #8300, #8301): two FPGA devices sharing a Library top, as the maintainer's blinky-fpga had them: basys2
// and fpga (both Basys2), top moved to the Library (lib/top.vhd) and the top of both, fpga naming no constraints file, the
// project's constraints its file (fpga/constraints/top.ucf). Unset and Set as Top Module on fpga's top row: that row stays
// selected (before: basys2's, the two rows one key), its top-module look gone once unset and back once set, basys2's kept
// (before: the top's look stayed, any device's top by name); fpga's top.ucf listed once (before: twice, the project's and the
// device's); opened, fpga's I/O Pin Planning, no warning (before: 'Select a top-level module first.').
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

// the rows of top: [the device it is under, top-mod, its icon, selected]
const tops = (page) => page.eval(() => [...document.querySelectorAll('#hier .row[data-module="top"]')].map((r) => {
  const dev = r.parentElement.parentElement.closest('li')?.querySelector(':scope > .row');
  return [dev?.querySelector('.lbl')?.textContent ?? null, r.classList.contains('top-mod'), r.querySelector('.ico')?.dataset.ico ?? null, r.classList.contains('sel')];
}).filter(([d]) => d === 'basys2' || d === 'fpga').sort());
// fpga's top row's menu: its item `label` chosen
async function fpgaTopMenu(page, label) {
  await page.waitFor(() => [...document.querySelectorAll('#hier .row[data-module="top"]')].some((r) => r.parentElement.parentElement.closest('li')?.querySelector(':scope > .row .lbl')?.textContent === 'fpga'), [], { what: 'top under fpga' });
  await page.eval(() => {
    const r = [...document.querySelectorAll('#hier .row[data-module="top"]')].find((x) => x.parentElement.parentElement.closest('li')?.querySelector(':scope > .row .lbl')?.textContent === 'fpga');
    r.querySelector('.lbl').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    r.querySelector('.lbl').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 }));
  });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: label });
}

uiTest('#8298 #8299 #8300 #8301 two devices sharing a Library top: Unset / Set as Top Module on fpga\'s row, that row selected and marked; its top.ucf once, its I/O Pin Planning', E, async (page) => {
  await makeProject(env, { name: 'TwoLibTop', template: 'blinky-fpga' });
  await env.server.api('POST', '/api/projects/TwoLibTop/rename', { from: 'basys2/src/top.vhd', to: 'lib/top.vhd' });
  const dir = path.join(env.server.workspace, 'TwoLibTop'), file = path.join(dir, 'bench.circ.json'), bench = JSON.parse(fs.readFileSync(file, 'utf8'));
  const b = bench.parts.find((p) => p.label === 'basys2');
  b.modules = ['top'];
  bench.parts.push({ id: 'F2', type: 'fpga-basys2', x: (b.x ?? 0) + 600, y: b.y ?? 0, label: 'fpga', module: 'top', lang: 'vhdl', modules: ['top'] });
  fs.writeFileSync(file, JSON.stringify(bench, null, 2));
  fs.mkdirSync(path.join(dir, 'fpga/constraints'), { recursive: true });
  fs.copyFileSync(path.join(dir, 'basys2/constraints/top.ucf'), path.join(dir, 'fpga/constraints/top.ucf'));
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ ...pj, constraints: 'fpga/constraints/top.ucf' }, null, 2));
  await page.openProject('TwoLibTop');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelectorAll('#hier .row.top-mod[data-module="top"]').length === 2, [], { what: 'the two tops', timeout: 30000 });

  // (#8298, #8299: unset, fpga's row selected, a plain module's; basys2's the top)
  await fpgaTopMenu(page, 'Unset as Top Module');
  await page.waitConsole(/^Unset as Top Module: 'top' is no longer fpga's top module: fpga has none/m);
  await page.waitFor(() => document.querySelectorAll('#hier .row.top-mod[data-module="top"]').length === 1, [], { what: 'one top' });
  assert.deepEqual(await tops(page), [['basys2', true, 'moduleTop', false], ['fpga', false, 'vhdl', true]]);
  // (set again: fpga's row selected, the top's)
  await fpgaTopMenu(page, 'Set as Top Module');
  await page.waitConsole(/^Set as Top Module: 'top' is now fpga's top module/m);
  await page.waitFor(() => document.querySelectorAll('#hier .row.top-mod[data-module="top"]').length === 2, [], { what: 'the two tops again' });
  assert.deepEqual(await tops(page), [['basys2', true, 'moduleTop', false], ['fpga', true, 'moduleTop', true]]);

  // (#8300, #8302: each device's top its [I/O Pins], no constraints rows)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row.top-mod')].map((r) => [r.closest('li').parentElement.closest('li').querySelector(':scope > .row .lbl').textContent.split(' ')[0], !!r.querySelector('.row-tag[data-tag=pins]')]).sort()),
    [['basys2', true], ['fpga', true]]);
  assert.equal(await page.eval(() => document.querySelectorAll('#hier .row[data-constraints]').length), 0);
  // (#8301: fpga's [I/O Pins], its I/O Pin Planning, for its top)
  await page.eval(() => [...document.querySelectorAll('#hier .row.top-mod')].find((r) => r.closest('li').parentElement.closest('li').querySelector(':scope > .row .lbl').textContent.startsWith('fpga')).querySelector('.row-tag[data-tag=pins]').click());
  await page.waitFor(() => window.Silinx.active?.id === 'pins:fpga', [], { what: 'fpga\'s I/O Pin Planning' });
  assert.equal(await page.eval(() => window.Silinx.active.title), 'I/O Pin Planning (fpga)');
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
