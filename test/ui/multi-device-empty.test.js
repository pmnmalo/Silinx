// UI (#7547): an empty multi-device project, made by New Project ▸ Multi-device, before any board is on its bench. Its
// Design pane's one row the project's, its bench's [Circuit] badge (as once it holds a board: no System row, no bench
// row under it); the console's line as it opens names its devices (none yet, then those placed), not a device of its
// own; Open Project's Device empty and its Board "Multi-device". Portuguese; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the Design pane's rows: [label, badges]
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => [r.querySelector('.lbl')?.textContent.trim(), [...r.querySelectorAll('.badge')].map((b) => b.textContent)]));
const opened = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /opened \(|aberto \(/.test(t)));
const reopen = (page, name) => page.eval(async (n) => { await (await import('/js/project.js')).openProject(n); }, name);

uiTest('#7547 an empty multi-device project: one row, the project\'s, its bench\'s [Circuit]; the console names its devices; Open Project\'s columns; Portuguese', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project\'s kind' });
  await page.click('.dlg-overlay .kind-card[data-kind=system] input');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Md7547');
  await page.dialogButton('Next >');
  await page.waitFor(() => /Start with: {3}Multi-device/.test(document.querySelector('.dlg-overlay pre.code-box')?.textContent || ''), [], { what: 'the summary' });
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.active?.id === 'circ:bench.circ.json', [], { what: 'its bench open' });
  // (its one row: md1 ▸ md1 [System] ▸ bench ▸ bench [Circuit] before)
  await page.waitFor(() => document.querySelector('#hier .row .lbl')?.textContent.trim() === 'Md7547', [], { what: 'its Design row' });
  assert.deepEqual(await rows(page), [['Md7547', ['Circuit']]]);
  // (its bench's file its tip, not on its row, #7593)
  assert.deepEqual(await page.eval(() => { const r = document.querySelector('#hier .row[data-key="project"]'); return [r.querySelector('.meta')?.textContent ?? null, r.title]; }), [null, 'bench.circ.json']);
  // (the console: no device yet, not the xc3s250e of its silinx.json)
  assert.match((await opened(page)).at(-1), /Project "Md7547" opened \(a multi-device project, no device on its bench yet\)\.$/);
  // a board and a processor board placed: its devices named as it opens again
  await env.server.api('PUT', `/api/projects/Md7547/file?path=${encodeURIComponent('bench.circ.json')}`, JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl',
    parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga', variant: '250', lang: 'vhdl' }, { id: 'A1', type: 'arduino-uno', x: 40, y: 0, label: 'uno', lang: 'c' }], wires: [] }, null, 2));
  await reopen(page, 'Md7547');
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /opened \(a multi-device project: /.test(l.textContent)), [], { what: 'its devices said' });
  assert.match((await opened(page)).at(-1), /Project "Md7547" opened \(a multi-device project: fpga, uno\)\.$/);
  // Open Project: no device of its own, its Board column "Multi-device"
  const cells = () => page.eval(() => [...document.querySelectorAll('.dlg-overlay tr[data-project="Md7547"] td')].slice(1, 3).map((c) => c.textContent));
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  assert.deepEqual(await cells(), ['', 'Multi-device']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await reopen(page, 'Md7547');
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.endsWith('Projeto "Md7547" aberto (um projeto multidispositivo: fpga, uno).')), [], { what: 'the Portuguese line' });
  await page.menu('Ficheiro', 'Abrir Projeto…');
  await page.waitDialog('Abrir Projeto');
  assert.deepEqual(await cells(), ['', 'Multidispositivo']);
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
