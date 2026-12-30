// UI (#7787): a microcontroller's firmware built before it runs. The uart-avr example with no .hex (as the examples ship
// none): the uno's Try it (its row's, on the bench's drawing since #8372) builds it first (its line, then Build's run,
// Silinx's AVR assembler, its .hex written), then runs it; again: nothing built; the browser edition (its page's own build) the same, with the
// record of its build kept so an .asm edited since is built again, said why; in Portuguese too; the run's one warning (uno alone: its serial link's FPGA not run).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { browserEdition } from './browser-edition.mjs';
import { tryDeviceOnBench, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const said = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
// (the console keeps every run's lines: the n-th time a line is written)
const count = (page, text) => page.eval((t) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length, text);
const nth = (page, text, n) => page.waitFor((t, k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length >= k, [text, n], { what: `${text} (${n})`, timeout: 60000 });
const emulate = async (page) => { await stopBench(page); await tryDeviceOnBench(page, 'uno'); };   // (its row's Try it, the bench's run stopped first)
// (the page's own write: its file cache follows, as an edit in its editor)
const edit = (page, more) => page.eval(async (m) => { const { api } = await import('/js/api.js'); const { S } = await import('/js/app.js'); await api.writeFile(S.project.name, 'uno/hello.asm', `${await api.readFile(S.project.name, 'uno/hello.asm')}${m}`); }, more);
// (uno alone: its serial link's other end, the FPGA, not run: the terminal here, the run's one warning)
const WARNINGS = ['WARNING: Try it: uno: link serial: fpga is not run, its end uno.Serial is the terminal serial here (9600 baud, 8N1)'];
const FIRST = 'Building uno\'s firmware first (no uno/build/hello.hex yet)';
const DONE = 'Process "Build (uno)" completed successfully';

uiTest('#7787 Try it builds a node\'s missing firmware first, then runs it, its one warning; the browser edition the same, an edited .asm built again; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'FwFirst', template: 'uart-avr' });
  const dir = path.join(env.server.workspace, 'FwFirst');
  fs.rmSync(path.join(dir, 'uno/build/hello.hex'), { force: true });
  await page.openProject('FwFirst');
  // the local server's: built first by its Build, then emulated
  await emulate(page);
  const all = await lines(page);
  const at = all.indexOf(FIRST);
  assert.ok(at >= 0, all.join('\n'));
  for (const l of ['uno: its program uno/hello.asm for arduino-uno, by Silinx\'s AVR assembler.', 'uno: its firmware uno/build/hello.hex, 148 bytes of the flash.', DONE]) assert.ok(all.indexOf(l) > at, `${l}\n${all.join('\n')}`);
  assert.ok(fs.existsSync(path.join(dir, 'uno/build/hello.hex')));
  // up to date: nothing built
  await emulate(page);
  await page.eval(() => new Promise((r) => setTimeout(r, 300)));
  assert.equal(await count(page, FIRST), 1);
  assert.equal(await count(page, DONE), 1);
  // the browser edition: its page's plan and build, the record of its build kept
  fs.rmSync(path.join(dir, 'uno/build/hello.hex'), { force: true });
  await page.eval(browserEdition, true);
  try {
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await emulate(page);
    await nth(page, FIRST, 2);
    await nth(page, DONE, 2);
    assert.ok(fs.existsSync(path.join(dir, 'uno/build/hello.hex')));
    assert.ok(fs.existsSync(path.join(dir, 'build/nodes/uno/firmware/built-from.json')));
    // (its .asm edited since: built again, said why)
    await edit(page, '; edited\n');
    await emulate(page);
    await nth(page, 'Building uno\'s firmware first (uno/hello.asm changed since its last build)', 1);
    await nth(page, DONE, 3);
    // (in Portuguese)
    await edit(page, '; again\n');
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    await emulate(page);
    await page.waitConsole(/^A construir primeiro o firmware de uno \(uno\/hello\.asm mudou desde a sua última construção\)$/m, { timeout: 60000 });
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    await page.eval(browserEdition, false);
  }
  assert.deepEqual([...new Set(await said(page))], WARNINGS, 'its one warning (the console redrawn in English)');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });

const GONE = "ERROR: uno: its program 'hello' is not in its folder uno/ (its firmware is uno/build/hello.hex): put it back, or set another program as its top";
// (its row's Try it, not waited for: the run does not start)
const start = async (page) => {
  await page.waitFor(async () => !!(await import('/js/design-bench.js')).shownSystem()?.system?.nodes.some((n) => n.id === 'uno'), [], { what: 'the bench\'s device', timeout: 60000 });
  await page.eval(async () => { const s = (await import('/js/design-bench.js')).shownSystem(); await (await import('/js/try-it.js')).tryIt({ node: s.system.nodes.find((n) => n.id === 'uno') }); });
};
uiTest('#11753 Try it of a device whose program set as its top is gone: refused by its name, its earlier .hex not run nor written over; the browser edition, Portuguese', E, async (page) => {
  await makeProject(env, { name: 'FwGone', template: 'uart-avr' });
  const dir = path.join(env.server.workspace, 'FwGone'), hex = path.join(dir, 'uno/build/hello.hex');
  // (renamed outside Silinx, its last build's .hex there)
  fs.mkdirSync(path.dirname(hex), { recursive: true });
  fs.writeFileSync(hex, ':00000001FF\n');
  fs.renameSync(path.join(dir, 'uno/hello.asm'), path.join(dir, 'uno/other.asm'));
  await page.openProject('FwGone');
  await start(page);
  await nth(page, GONE, 1);
  await page.eval(browserEdition, true);
  try {
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await start(page);
    await nth(page, GONE, 2);
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    await start(page);
    await page.waitConsole(/uno: o seu programa 'hello' não está na sua pasta uno\/ \(o seu firmware é uno\/build\/hello\.hex\): reponha-o, ou defina outro programa como o seu topo$/m, { timeout: 60000 });
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    await page.eval(browserEdition, false);
  }
  assert.equal(await count(page, DONE), 0, 'nothing built');
  assert.equal(fs.readFileSync(hex, 'utf8'), ':00000001FF\n');
  assert.deepEqual([...new Set(await said(page))], [GONE]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });
