// UI (#7660, the maintainer's): the Simulate and Implement trees' (Emulate's too until its task went, #8051) top row is the bench, as the Design pane's
// (#7593): the project's name, the circuit's icon, its [Circuit] badge (it opens the bench); their rows drawn as the
// Design pane's (web/js/tree-badges.js): a device's name then its meta ("Basys2" "(xc3s250e-4-cp132)", "uno" "(Arduino
// Uno)"), no status slot before a hierarchy's row's icon; each row's height, its icon's place at each level and its
// badge's offset from its name the Design pane's for the same project, measured (a single device's Simulation tab has its
// device's row too, its test benches under it: #11282). A single FPGA project (lock-fpga) and a
// multi-device one (uart-avr: no "Bench (bench.circ.json)" row under the project's any more). In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const PANEL = { sim: '#task-sim-panel', impl: '#procs' };

// the rows of the tree `sel` shown: [label, icon, badges, meta, height, the icon's x from the tree's left, the badge's x
// from the name's right end]
const rows = (page, sel) => page.eval((s) => {
  const host = document.querySelector(s), x0 = host.getBoundingClientRect().left;
  return [...host.querySelectorAll('.row')].filter((r) => r.getClientRects().length).map((r) => {
    const b = r.getBoundingClientRect(), ic = r.querySelector('.ico').getBoundingClientRect(), l = r.querySelector('.lbl').getBoundingClientRect(), bd = r.querySelector('.badge')?.getBoundingClientRect();
    return [r.querySelector('.lbl').textContent, r.querySelector('.ico').dataset.ico, [...r.querySelectorAll('.badge')].map((x) => x.textContent), r.querySelector('.meta')?.textContent ?? null,
      Math.round(b.height), Math.round(ic.left - x0), bd ? Math.round(bd.left - l.right) : null];
  });
}, sel);
const row = (list, label) => list.find((r) => r[0] === label);
// a task in front (its button, #task-switch): edit (Design), sim, impl
const go = (page, t) => page.task(t);   // (impl: Design's Implementation tab, #8388)
async function view(page, v) {
  await go(page, v);
  await page.waitFor((s) => [...(document.querySelector(s)?.querySelectorAll('.row') ?? [])].some((r) => r.getClientRects().length), [PANEL[v]], { what: `the ${v} tree` });
  return rows(page, PANEL[v]);
}

uiTest('#7660 a single FPGA project: each task\'s tree\'s top row the bench, its device\'s name and meta, measured as the Design pane\'s', E, async (page) => {
  await makeProject(env, { name: 'TreeLock', template: 'lock-fpga' });
  await page.openProject('TreeLock');
  await go(page, 'edit');
  await page.waitFor(() => !!document.querySelector('#hier .row[data-key="project"]'), [], { what: 'the Design pane' });
  const design = await rows(page, '#hier');
  const top = row(design, 'TreeLock'), dev = row(design, 'Basys2');
  assert.deepEqual(top.slice(1, 3), ['circuit', ['Circuit']]);
  for (const v of ['sim', 'impl']) {
    const t = await view(page, v);
    // (the bench at the top: its name, icon, badge, row height, icon's place and badge's offset the Design pane's)
    assert.deepEqual(t[0], top, `${v}: the top row`);
    // (its device: Basys2 then its meta, its icon where the Design pane's is)
    const d = row(t, 'Basys2');
    assert.deepEqual([d[1], d[3], d[4], d[5]], ['chip', '(xc3s250e-4-cp132)', dev[4], dev[5]], `${v}: the device row`);
    // (the level under it: its icon 16 px further, as the Design pane's top module's)
    assert.equal(t[2][5], row(design, 'top')[5], `${v}: the third level`);
    // (the Simulation tab's: its test benches, under its device's row, #11282)
    if (v === 'sim') assert.deepEqual([t[1][0], t[2][0], t[2][1]], ['Basys2', 'tb_lock : top', 'sim'], 'sim: the test bench under its device');
  }
  // the badge opens the bench
  await page.eval((s) => document.querySelector(`${s} .row .badge`).click(), PANEL.impl);
  await page.waitFor(() => window.Silinx.active?.circuitEditor && /bench\.circ\.json$/.test(window.Silinx.active.id), [], { what: 'the bench open' });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#7660 a multi-device project: the bench the top row of each task\'s tree (no Bench row under the project\'s), its nodes named as the Design pane\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TreeUart', template: 'uart-avr' });
  await page.openProject('TreeUart');
  await go(page, 'edit');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'uno'), [], { what: 'the Design pane' });
  const design = await rows(page, '#hier');
  const top = row(design, 'TreeUart'), uno = row(design, 'uno');
  assert.deepEqual(top.slice(1, 3), ['circuit', ['Circuit']]);
  for (const v of ['sim', 'impl']) {
    const t = await view(page, v);
    assert.deepEqual(t[0], top, `${v}: the top row`);
    assert.ok(!t.some((r) => /^Bench \(/.test(r[0]) || r[0] === 'TreeUart' && r !== t[0]), `${v}: no Bench row under the project's`);
    const n = row(t, 'uno');
    assert.deepEqual([n[1], n[3], n[4], n[5]], ['board', '(Arduino Uno)', uno[4], uno[5]], `${v}: the node's row`);
    assert.ok(row(t, 'fpga'), `${v}: the FPGA's row`);
  }
  // in Portuguese: the badge's word
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((s) => document.querySelector(`${s} .row .badge`)?.textContent === 'Circuito', [PANEL.impl], { what: 'Circuito' });
    for (const v of ['sim', 'impl']) {
      const t = await view(page, v);
      assert.deepEqual([t[0][0], t[0][2]], ['TreeUart', ['Circuito']], v);
    }
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#11689 chips with no board beside each other: their part and package beside their names in the three trees', E, async (page) => {
  const part = (id, type, label, x, more = {}) => ({ id, type, x, y: 0, label, ...more });
  await makeProject(env, { name: 'TreeChips', start: 'multi', top: '', files: { 'c/src/top.v': 'module top(input a, output y);\n  assign y = a;\nendmodule\n',
    'bench.circ.json': JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', wires: [],
      parts: [part('U1', 'chip:xc3s250e-cp132', 'c', 0, { module: 'top', lang: 'verilog' }), part('U2', 'chip:atmega328p-pdip28', 'm', 400)] }, null, 2) } });
  await page.openProject('TreeChips');
  await go(page, 'edit');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'm'), [], { what: 'the Design pane' });
  const named = (list) => ['c', 'm'].map((l) => row(list, l)?.[3] ?? null), want = ['(XC3S250E CP132)', '(ATMEGA328P PDIP28)'];
  assert.deepEqual(named(await rows(page, '#hier')), want, 'the Design pane');
  for (const v of ['sim', 'impl']) assert.deepEqual(named(await view(page, v)), want, v);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
