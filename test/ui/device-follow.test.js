// UI (#11511): an FPGA of a bench of two Basys2 renamed while its views are open: its rows' marks, its Design Summary, its RTL schematic, its
// implemented design and its timing's report are its new name's; another device placed under the old name has none of
// them. Renamed in the editor and not saved yet, a row of its clicked: the save the process starts with renames it, and it is
// built under its new name; Back-annotate's question open while it is renamed: its pins in its file where that is now; taken
// off: the process stops, said, in Portuguese too. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const top = (n) => `module top(input clk, output led);\n  reg [${n - 1}:0] count${n} = 0;\n  always @(posedge clk) count${n} <= count${n} + 1'b1;\n  assign led = count${n}[${n - 1}];\nendmodule\n`;
const UCF = 'NET "clk" LOC = "B8";\nNET "led" LOC = "M5";\n';
const marks = (page, id) => page.eval((n) => Object.fromEntries([...document.querySelectorAll(`#procs li[data-proc="impl-top-${n}"] .row .status`)].filter((s) => s.dataset.status).map((s) => [s.previousElementSibling.textContent, s.dataset.status])), id);
const run = (page, id) => page.eval((p) => document.querySelector(`#procs li[data-proc="${p}"] > .row`).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), id);
const shown = (page, id) => page.waitFor((p) => document.querySelector(`#procs li[data-proc="${p}"]`), [id], { what: id });
const active = (page, id) => page.waitFor((x) => window.Silinx.active?.id === x, [id], { what: id, timeout: 60000 });
const views = (page) => page.eval(() => window.Silinx.docs.filter((d) => !d.path || d.path.startsWith('build/')).map((d) => [d.id, d.tab.querySelector('.tlabel').textContent]).sort());
const VIEWS = (id) => [[`file:build/nodes/${id}/build/open/timing.txt`, 'timing.txt'], [`fpgaview:${id}`, `FPGA (${id}: top)`], [`rtl:${id}/top`, `top (${id}) (RTL)`], [`summary:${id}`, `Design Summary (${id})`]];
const MARKS = { 'Synthesize - Yosys': 'ok', 'Implement Design': 'ok', Translate: 'ok', Map: 'ok', 'Place & Route': 'ok', 'View RTL Schematic': 'ok', 'Check Syntax': 'ok' };

uiTest('#11511 a device renamed keeps its rows\' marks and its open views, under its new name; one placed under the old name has none', () => env, async (page) => {
  await makeProject(env, { name: 'Pair', template: 'uart-two-fpga' });
  const at = (f) => `/api/projects/Pair/file?path=${encodeURIComponent(f)}`, put = (f, text) => env.server.api('PUT', at(f), text);
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', at('bench.circ.json'), undefined, { text: true }));
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label, module: 'top', constraints: `${label}/top.ucf` });
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'aa', 0), part('N2', 'bb', 400)], wires: [] }, null, 2),
    'aa/top.v': top(4), 'bb/top.v': top(9), 'aa/top.ucf': UCF, 'bb/top.ucf': UCF })) await put(f, text);
  await page.openProject('Pair');
  await page.implementation();
  await shown(page, 'impl-top-aa');
  await run(page, 'impl-impl-aa');
  await page.waitConsole(/^Process "Implement Design \(aa\)" completed successfully$/m, { timeout: 180000 });
  await run(page, 'impl-check-aa');
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-check-aa"] > .row .status')?.dataset.status === 'ok', [], { what: 'Check Syntax' });
  for (const [row, id] of [['timrep', 'file:build/nodes/aa/build/open/timing.txt'], ['summary', 'summary:aa'], ['rtl', 'rtl:aa/top'], ['fpgaview', 'fpgaview:aa']]) { await run(page, `impl-${row}-aa`); await active(page, id); }
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-par-aa"] > .row .status')?.dataset.status === 'ok', [], { what: 'aa\'s marks' });
  assert.deepEqual([await views(page), await marks(page, 'aa')], [VIEWS('aa'), MARKS]);
  // renamed on its bench, as its Properties write it
  const put1 = (parts) => page.eval(async (ps) => {
    await window.SilinxApp.openFile('bench.circ.json');
    const d = window.Silinx.active, m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: [...m.parts.map((p) => ({ ...p, ...(ps[p.id] ?? {}) })), ...(ps.more ?? [])] }, { mine: true });
    await (await import('/js/documents.js')).flushDoc(d);
  }, parts).then(() => page.implementation());
  await put1({ N1: { label: 'left', constraints: 'left/top.ucf' } });
  await shown(page, 'impl-top-left');
  await page.waitFor(() => window.Silinx.docs.some((d) => d.id === 'file:build/nodes/left/build/open/timing.txt'), [], { what: 'its report under its new name' });
  // (the side pane left as it was: the bench's rows, not the Design tab's)
  assert.equal(await page.eval(() => document.getElementById('left').dataset.page), 'impl');
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-par-left"] > .row .status')?.dataset.status === 'ok', [], { what: 'its marks' });
  assert.deepEqual([await views(page), await marks(page, 'left')], [VIEWS('left'), MARKS]);
  assert.equal(await page.eval(() => window.Silinx.docs.find((d) => d.id === 'summary:left').el.textContent.includes('Placed and Routed')), true);
  // another placed under the name it had
  await put1({ more: [part('N3', 'aa', 800)] });
  await page.waitFor(() => window.Silinx.viewTexts['bench.circ.json']?.includes('"N3"'), [], { what: 'its bench read' });
  await page.leftTab('design');   // (its row drawn when the tab is shown again)
  await page.implementation();
  await shown(page, 'impl-n-aa');
  assert.deepEqual([await views(page), await marks(page, 'aa'), await marks(page, 'left')], [VIEWS('left'), {}, MARKS]);
  assert.deepEqual((await problems(page)).filter((l) => !/no constraints file|no module/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => ['error', 'warning', 'warn'].includes(c.type)).map((c) => c.text), []);
}, { timeout: 480000 });

uiTest('#11511 a process keeps to its device: renamed by the save it starts with, renamed while Back-annotate asks, taken off', () => env, async (page) => {
  await makeProject(env, { name: 'Under', template: 'uart-two-fpga' });
  const at = (f) => `/api/projects/Under/file?path=${encodeURIComponent(f)}`, put = (f, text) => env.server.api('PUT', at(f), text), get = (f) => env.server.api('GET', at(f), undefined, { text: true });
  const { cables: _, ...own } = JSON.parse(await get('bench.circ.json'));
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label, module: 'top', constraints: `${label}/top.ucf` });
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'aa', 0), part('N2', 'bb', 400)], wires: [] }, null, 2),
    'aa/top.v': top(4), 'bb/top.v': top(9), 'aa/top.ucf': UCF, 'bb/top.ucf': UCF })) await put(f, text);
  await page.openProject('Under');
  await page.implementation();
  await shown(page, 'impl-top-aa');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.implementation();
  await shown(page, 'impl-pin2ucf-aa');
  // the bench edited (`to`: N1's name, null: taken off) and, not saved yet, the row `row` run in the same turn
  const edit = (to, row, save = false) => page.eval(async (name, r, now) => {
    const d = window.SilinxApp.findDoc('circ:bench.circ.json'), m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: name === null ? m.parts.filter((p) => p.id !== 'N1') : m.parts.map((p) => (p.id === 'N1' ? { ...p, label: name, constraints: `${name}/top.ucf` } : p)) }, { mine: true });
    if (r) document.querySelector(`#procs li[data-proc="${r}"] > .row`).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    if (now) await (await import('/js/documents.js')).flushDoc(d);
  }, to, row, save);
  // (a board's ports all have their pins, or its build refuses it: its file read as one with none, for the question to open)
  await page.eval(async () => {
    const { api } = await import('/js/api.js'), read = api.readFile;
    api.readFile = async (p, f, ...more) => (f === 'left/top.ucf' && window.__console().includes('"Back-annotate Pin Locations (left)" completed') ? '# no pin yet\n' : read.call(api, p, f, ...more));
  });
  await edit('left', 'impl-pin2ucf-aa');
  await page.waitConsole(/^Process "Back-annotate Pin Locations \(left\)" completed successfully$/m, { timeout: 180000 });
  await page.waitDialog('Back-annotate Pin Locations');
  await edit('third', null, true);
  await page.waitFor(() => window.Silinx.fileTree.includes('third/top.ucf'), [], { what: 'its folder renamed' });
  await page.dialogButton('Yes');
  await page.waitConsole(/^Back-annotated 2 pin location\(s\) into third\/top\.ucf\.$/m);
  assert.match(await get('third/top.ucf'), /^# no pin yet\n[\s\S]*NET "clk"\s+LOC = "[A-Z]+\d+"[\s\S]*NET "led"\s+LOC = "[A-Z]+\d+"/);
  assert.equal(await page.eval(() => window.Silinx.fileTree.some((f) => /^(aa|left)\//.test(f))), false);
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-pin2ucf-third"] > .row .status')?.dataset.status, [], { what: 'its mark' });
  // taken off: nothing built, said
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await edit(null, 'impl-impl-third');
  await page.waitConsole(/^Processo "Implement Design \(third\)" parado: third já não está na bancada\.$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await page.waitConsole(/^Process "Implement Design \(third\)" stopped: third is no longer on the bench\.$/m);
  assert.deepEqual(await marks(page, 'bb'), {});
  assert.deepEqual(page.console.filter((c) => ['error', 'warning', 'warn'].includes(c.type)).map((c) => c.text), []);
}, { timeout: 480000 });
