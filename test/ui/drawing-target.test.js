// UI (#7708, the maintainer's, seen on uart-fpga-pic24's pic node): a CPU node's drawing whose C the user deleted (the Files
// view's Delete, here through the page's API as it deletes) keeps it deleted, its [C] badge marked not made, as the project
// is read again; clicked, its C made and opened, said. A flow that needs it (Check Syntax) makes it first, said. An empty
// FSM's [C] clicked says its errors and opens it. In Portuguese: the errors' line. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NAME = 'Target7708';
const disk = (f) => path.join(env.server.workspace, NAME, f);
const TRAFFIC = (({ generatedFile, ...m }) => m)(JSON.parse(fs.readFileSync(new URL('../../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8')));   // (unlinked)
const EMPTY = { version: 1, kind: 'fsm', name: 'empty', lang: 'vhdl', type: 'moore', clock: 'clk', reset: { name: 'rst', active: 'high', sync: false }, encoding: 'binary', style: '3process', inputs: [], outputs: [], states: [], transitions: [], initial: '' };
const badge = (page, f) => page.eval((p) => document.querySelector(`#hier .row[data-key="cpu:${p}"] .badge:not(.base)`)?.title ?? null, f);
const click = (page, f) => page.eval((p) => document.querySelector(`#hier .row[data-key="cpu:${p}"] .badge:not(.base)`).click(), f);
const MISSING = 'Not made: its file is not in the project folder: a click makes it';
// the C deleted by the user, as the Files view deletes it, the project read again
const deleteC = (page) => page.eval(async (n) => { await (await import('/js/api.js')).api.deleteFile(n, 'pic/fsm.c'); await (await import('/js/project.js')).reloadProject(); }, NAME);

uiTest('#7708 a CPU drawing\'s C deleted: its badge not made; clicked, made and opened; a flow makes it first; errors said; Portuguese', E, async (page) => {
  await makeProject(env, { name: NAME, template: 'uart-fpga-pic24', files: { 'pic/fsm.fsm.json': JSON.stringify({ ...TRAFFIC, name: 'fsm' }, null, 2), 'pic/empty.fsm.json': JSON.stringify(EMPTY, null, 2) } });
  await page.openProject(NAME);
  await page.waitFor((p) => document.querySelector(`#hier .row[data-key="cpu:${p}"] .badge:not(.base)`)?.title === 'Generated from the state diagram', ['pic/fsm.fsm.json'], { what: 'its C made' });
  // (deleted: left so, its badge not made)
  await deleteC(page);
  await page.waitFor((p, t) => document.querySelector(`#hier .row[data-key="cpu:${p}"] .badge:not(.base)`)?.title === t, ['pic/fsm.fsm.json', MISSING], { what: 'its [C] not made' });
  assert.equal(fs.existsSync(disk('pic/fsm.c')), false, 'not made again on its own');
  // (clicked: made, opened, said)
  await click(page, 'pic/fsm.fsm.json');
  await page.waitFor(() => window.Silinx.active?.path === 'pic/fsm.c', [], { what: 'its C opened' });
  await page.waitConsole(/^pic\/fsm\.c generated from pic\/fsm\.fsm\.json$/m);
  assert.ok(fs.existsSync(disk('pic/fsm.c')));
  // (deleted again: Check Syntax makes it first)
  await deleteC(page);
  await page.waitFor((p, t) => document.querySelector(`#hier .row[data-key="cpu:${p}"] .badge:not(.base)`)?.title === t, ['pic/fsm.fsm.json', MISSING], { what: 'its [C] not made again' });
  const n0 = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === 'pic/fsm.c generated from pic/fsm.fsm.json').length);
  await page.eval(async () => (await import('/js/processes.js')).checkSyntax('uart'));
  await page.waitFor((n) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === 'pic/fsm.c generated from pic/fsm.fsm.json').length > n, [n0], { what: 'made by Check Syntax' });
  assert.ok(fs.existsSync(disk('pic/fsm.c')));
  // (the empty FSM's [C], not made: clicked, its errors said, its drawing opened)
  assert.equal(await badge(page, 'pic/empty.fsm.json'), 'Not made: it has errors: The diagram has no states: double-click the drawing to add one');
  await click(page, 'pic/empty.fsm.json');
  await page.waitConsole(/^WARNING: pic\/empty\.fsm\.json: its C not made: it has errors: The diagram has no states: double-click the drawing to add one$/m);
  await page.waitFor(() => window.Silinx.active?.id === 'fsm:pic/empty.fsm.json', [], { what: 'the drawing opened' });
  // (in Portuguese: the errors' line)
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await click(page, 'pic/empty.fsm.json');
    await page.waitConsole(/^WARNING: pic\/empty\.fsm\.json: o seu C não gerado: tem erros: O diagrama não tem estados/m);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
