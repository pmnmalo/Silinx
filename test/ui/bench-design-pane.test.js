// UI: the Design pane read from what the bench holds (#7925, web/js/design-bench.js devicesInFolders over
// core/bench-devices.js benchLoneOf): a bench holding no device has the bench's own modules under its row, no device row
// (Add Source's place and kind the bench's); its devices placed, each its row; whatever the project's profile says.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, writeWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const bench = (parts) => `${JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires: [] }, null, 2)}\n`;
// what the Design pane reads of the open project: its rows' labels, whether its devices are each in its folder, Add
// Source's place and kind of device
const read = (page) => page.eval(async () => {
  const D = await import('/js/design-bench.js');
  return { rows: [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent), devices: D.devicesInFolders(), place: D.newSourcePlace('src')?.node ?? null, kind: D.singleKind() };
});

uiTest('#7925 a bench holding no device: the Design pane the bench\'s row alone; its devices placed, each its row', E, async (page) => {
  await makeProject(env, { name: 'Empty', start: 'multi' });
  await page.openProject('Empty');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]'), [], { what: 'the project\'s row' });
  // (made a multi-device project, its bench empty: no device, its sources the bench's, #7925 A3)
  assert.deepEqual(await page.eval(() => window.Silinx.project.onBench), []);
  // (its bench holding no device yet: no System of devices, whatever it started as, #7925 A3)
  assert.deepEqual(await read(page), { rows: ['Empty'], devices: false, place: null, kind: 'design' });
  // (two devices placed on its bench: each its folder, the first FPGA's Add Source's)
  await writeWs(env, 'Empty', 'bench.circ.json', bench([{ id: 'F1', type: 'fpga-basys2', label: 'basys2', x: 0, y: 0 }, { id: 'A1', type: 'arduino-uno', label: 'uno', x: 60, y: 0 }]));
  await page.openProject('Empty');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'uno'), [], { what: 'the devices\' rows' });
  const r = await read(page);
  assert.deepEqual([r.devices, r.place, r.kind], [true, 'basys2', 'fpga']);
  assert.ok(['basys2', 'uno'].every((d) => r.rows.includes(d)), r.rows.join(', '));
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
});

uiTest('#7925 Simulate\'s tree by the bench: a bench of two devices its devices\' tree; a bench of none the test benches\'', E, async (page) => {
  await makeProject(env, { name: 'Wired', start: 'circuit' });
  await writeWs(env, 'Wired', 'bench.circ.json', bench([{ id: 'F1', type: 'fpga-basys2', label: 'basys2', x: 0, y: 0 }, { id: 'A1', type: 'arduino-uno', label: 'uno', x: 60, y: 0 }]));
  await page.openProject('Wired');
  const tree = () => page.eval(async () => [window.Silinx.project.onBench.length, (await import('/js/tasks-sim-panel.js')).benchTree(window.Silinx.project)]);
  assert.deepEqual(await tree(), [2, true]);
  await makeProject(env, { name: 'Bare', start: 'multi' });
  await page.openProject('Bare');
  assert.deepEqual(await tree(), [0, false]);
});
