// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#6874): a module placed on the project's bench (a part `module:inc2`) is an instance row under the project's row,
// `U9 : inc2`, its badges its module's, tagged Virtual, and its module's own instances under it (`u0 : inc`, `u1 : inc`),
// as a top's are: in a project with no device and in one with a board (after the board's row). In Portuguese (its tag).
// No warnings, no console error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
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
const warnings = async (page) => [...new Set((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)))];
const INC = 'module inc(input [1:0] a, output [1:0] y);\n  assign y = a + 1;\nendmodule\n';
const INC2 = 'module inc2(input [1:0] a, output [1:0] y);\n  wire [1:0] m;\n  inc u0 (.a(a), .y(m));\n  inc u1 (.a(m), .y(y));\nendmodule\n';
// the project `name` made (`opts`, makeProject's), inc and inc2 in its src/, inc2 placed on its bench as U9
async function withChip(name, opts) {
  await makeProject(env, { name, ...opts, files: { 'src/inc.v': INC, 'src/inc2.v': INC2 } });
  const api = env.server.api, at = `/api/projects/${encodeURIComponent(name)}/file?path=bench.circ.json`;
  const bench = JSON.parse(await api('GET', at));
  bench.parts.push({ id: 'U9', type: 'module:inc2', x: 52, y: 2 });
  await api('PUT', at, JSON.stringify(bench, null, 1));
}
const shown = async (page, name) => {
  await page.openProject(name);
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:chip:U9"]') && [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'u1 : inc'), [], { what: 'U9 and its instances', timeout: 30000 });
};

uiTest('#6874 a module on the bench of a project with no device: U9 : inc2 under the project\'s row, its instances under it; Portuguese', E, async (page) => {
  await withChip('ChipRows', { template: 'gates-circuit', top: '' });
  await page.setViewport(1440, 900);
  await shown(page, 'ChipRows');
  const r = await rows(page);
  // (its instances' badges their module's, as any instance's of the project: its file's language, then the project's
  // VHDL standard; the gates-circuit template's chips after it)
  assert.deepEqual(r.slice(r.indexOf('  U9 : inc2 [Verilog, Virtual]'), r.indexOf('  U9 : inc2 [Verilog, Virtual]') + 3), ['  U9 : inc2 [Verilog, Virtual]', '    u0 : inc [Verilog, VHDL-2008]', '    u1 : inc [Verilog, VHDL-2008]']);
  assert.match(r[0], /^ChipRows \[/);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.leftTab('design');
    await page.waitFor(() => [...document.querySelectorAll('#hier .row[data-key="m:chip:U9"] .row-tag')].some((t) => t.textContent === 'Virtual'), [], { what: 'its tag in Portuguese' });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#6874 a module on the bench of a project with a board: its row after the board\'s, its instances under it', E, async (page) => {
  await withChip('ChipBoard', { board: 'basys2' });
  await shown(page, 'ChipBoard');
  const r = await rows(page);
  // (its instances' badges their module's: its file's language, then its board's VHDL standard)
  assert.deepEqual(r.slice(r.indexOf('  U9 : inc2 [Verilog, Virtual]')), ['  U9 : inc2 [Verilog, Virtual]', '    u0 : inc [Verilog, VHDL-93]', '    u1 : inc [Verilog, VHDL-93]']);
  assert.ok(r.findIndex((x) => /^ {2}basys2 /.test(x)) < r.indexOf('  U9 : inc2 [Verilog, Virtual]'), r.join('\n'));
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
