// UI: a device with no board, on its bench as its own chip (#6840). A single device project with an XC3S250E PQ208 and no board:
// the project's row its bench, opened: the chip drawn, its black body, its 208 leads on its four sides and its pins, its
// marking (XILINX, XC3S250E, PQ208), its tip; its Check with no warning, in Portuguese too. A CP132's ball grid, its rows
// and columns named, its centre empty. No console warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));

async function openBench(page, name, pkg, device = { family: 'spartan3e', part: 'xc3s250e', package: pkg, speed: '-4' }) {
  await makeProject(env, { name, board: null, device });
  await page.openProject(name);
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the project its bench' });
  await page.eval(() => document.querySelector('#hier .row[data-key="project"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor((ed) => window.Silinx.active?.path === 'bench.circ.json' && !!document.querySelector(`${ed} [data-id="U1"] .circ-chip-body`), [ED], { what: 'the chip on the bench' });
}
const chip = (page) => page.eval((ed) => {
  const g = document.querySelector(`${ed} [data-id="U1"]`);
  return { marks: [...g.querySelectorAll('.circ-chip-mark')].map((t) => t.textContent), pins: g.querySelectorAll('.circ-pin').length, leads: g.querySelectorAll('.circ-chip-lead').length,
    grid: [...g.querySelectorAll('.circ-chip-grid')].map((t) => t.textContent), tip: g.querySelector('title')?.textContent };
}, ED);

uiTest('#6840 a device with no board: its bench its chip, a PQ208 drawn with its leads, its pins and its marking; its Check with no warning, Portuguese too', E, async (page) => {
  await openBench(page, 'ChipQfp', 'pq208');
  assert.deepEqual(await chip(page), { marks: ['XILINX', 'XC3S250E', 'PQ208'], pins: 208, leads: 1, grid: [], tip: 'U1  XC3S250E PQ208' });
  // (the device's settings on its part: its top, constraints and language, the project's format 3, #7191, #7204)
  assert.deepEqual(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts), [{ id: 'U1', type: 'chip:xc3s250e-pq208', x: 0, y: 0, label: 'xc3s250e', module: '', constraints: 'xc3s250e/constraints/top.ucf', lang: 'vhdl' }]);
  await page.click(`${ED} .circ-check`);
  await page.waitConsole(/completed successfully(?! with)/);
  assert.deepEqual(await problems(page), []);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.click(`${ED} .circ-check`);
    await page.waitConsole(/concluído com sucesso|completed successfully(?! with)/);
    assert.deepEqual(await problems(page), []);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});

uiTest('#6840 a CP132: its ball grid from above, its rows lettered and its columns numbered, its centre empty', E, async (page) => {
  await openBench(page, 'ChipBga', 'cp132');
  const c = await chip(page);
  assert.deepEqual([c.marks, c.pins, c.leads, c.tip], [['XILINX', 'XC3S250E', 'CP132'], 132, 0, 'U1  XC3S250E CP132']);
  assert.deepEqual(c.grid.filter((t) => /^\d+$/.test(t)), Array.from({ length: 14 }, (_, k) => String(k + 1)));
  assert.deepEqual(c.grid.filter((t) => /^[A-Z]+$/.test(t)), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P']);
  assert.deepEqual(await problems(page), []);
});

uiTest('#6901 a Spartan-7 with no board, the XC7S6 CPGA196: its chip on its bench, its ball grid 14 by 14, full; Intel\'s F17 by its size, 16 by 16', E, async (page) => {
  await openBench(page, 'ChipS7', 'cpga196', { family: 'spartan7', part: 'xc7s6', package: 'cpga196', speed: '-1' });
  const c = await chip(page);
  assert.deepEqual([c.marks, c.pins, c.leads, c.tip], [['XILINX', 'XC7S6', 'CPGA196'], 196, 0, 'U1  XC7S6 CPGA196']);
  assert.deepEqual(c.grid.filter((t) => /^[A-Z]+$/.test(t)), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P']);
  await openBench(page, 'ChipF17', 'f17', { family: 'cyclone4e', part: 'ep4ce22', package: 'f17', speed: 'c7' });
  const f = await chip(page);
  assert.deepEqual([f.marks, f.pins, f.tip], [['INTEL', 'EP4CE22', 'F17'], 256, 'U1  EP4CE22 F17']);
  assert.equal(f.grid.filter((t) => /^\d+$/.test(t)).length, 16);
  assert.deepEqual(await problems(page), []);
});

uiTest('#6876 a Cyclone V with no board, the 5CEBA4 F23: its chip by its package, an FBGA-484\'s grid 22 by 22, its balls Quartus\'s (PIN_A8)', E, async (page) => {
  await openBench(page, 'ChipF23', 'f23', { family: 'cyclone5', part: '5ceba4', package: 'f23', speed: 'c7' });
  const c = await chip(page);
  assert.deepEqual([c.marks, c.pins, c.leads, c.tip], [['INTEL', '5CEBA4', 'F23'], 484, 0, 'U1  5CEBA4 F23']);
  assert.deepEqual(c.grid.filter((t) => /^\d+$/.test(t)), Array.from({ length: 22 }, (_, k) => String(k + 1)));
  assert.deepEqual(c.grid.filter((t) => /^[A-Z]+$/.test(t)), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'T', 'U', 'V', 'W', 'Y', 'AA', 'AB']);
  const tips = await page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id="U1"] .circ-pin title`)].map((t) => t.textContent), ED);
  assert.deepEqual([tips[0], tips[7], tips.at(-1)], ['U1 pin 1 (PIN_A1)', 'U1 pin 8 (PIN_A8)', 'U1 pin 484 (PIN_AB22)']);
  assert.deepEqual(await problems(page), []);
});

uiTest('#8159 an iCE40 UWG30 its 6 rows of 5 balls, rows A–F, columns 1–5; a QN84 its two rows of pads, 84 pins, A1 and B1 at its left side\'s top', E, async (page) => {
  await openBench(page, 'ChipUwg30', 'uwg30', { family: 'ice40', part: 'ice40up5k', package: 'uwg30', speed: '' });
  const u = await chip(page);
  assert.deepEqual([u.marks, u.pins, u.leads, u.tip], [['LATTICE', 'ICE40UP5K', 'UWG30'], 30, 0, 'U1  ICE40UP5K UWG30']);
  assert.deepEqual([u.grid.filter((t) => /^\d+$/.test(t)), u.grid.filter((t) => /^[A-Z]+$/.test(t))], [['1', '2', '3', '4', '5'], ['A', 'B', 'C', 'D', 'E', 'F']]);
  await openBench(page, 'ChipQn84', 'qn84', { family: 'ice40', part: 'ice40lp1k', package: 'qn84', speed: '' });
  const q = await chip(page);
  assert.deepEqual([q.marks, q.pins, q.leads, q.grid, q.tip], [['LATTICE', 'ICE40LP1K', 'QN84'], 84, 1, [], 'U1  ICE40LP1K QN84']);
  const tips = await page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id="U1"] .circ-pin title`)].map((t) => t.textContent), ED);
  assert.deepEqual([tips[0], tips[47], tips[48], tips[83]], ['U1 pin 1 (A1)', 'U1 pin 48 (A48)', 'U1 pin 49 (B1)', 'U1 pin 84 (B36)']);
  assert.deepEqual(await problems(page), []);
});
