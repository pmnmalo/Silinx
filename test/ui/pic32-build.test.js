// UI (#11103): a PIC32's C built in the browser edition, on the real site (scripts/build-standalone.mjs): a new project's
// starter program, its Implementation tab's Build by GNU GCC in the page's worker (@silinx/mips-gcc): the
// console's exact lines, no warning; Try it on the bench lights its LED D3; Try it a C function, its result; an error in the C
// said with its file and line, the build failed; Portuguese. The package as the tests' shared folder keeps it
// (test/mips-gcc-lib.mjs), when it is there, put in the page's cache, else downloaded from npm's registry.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { consoleLines } from './console-helpers.js';
import { buildSite } from './site-lib.js';
import { MIPS_GCC } from '../../core/mips-gcc-pin.js';

let env, site;
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  site = await buildSite(env.tmp);
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);

const ED = '.doc:not([hidden])';
const lines = async (page) => (await consoleLines(page)).map((l) => l.trim());
// the Build of the device (its row's own), run to its end: the console's lines since
async function built(page, label, end) {
  await page.implementation();
  await page.waitFor((l) => [...document.querySelectorAll('#procs .row .lbl')].some((x) => x.textContent === l), [label], { what: `the ${label} row` });
  const from = (await lines(page)).length;
  await page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
  await page.waitFor((n, re) => [...document.querySelectorAll('#console-log .ln')].slice(n).some((l) => new RegExp(re).test(l.textContent)), [from, end], { what: `the end of ${label}`, timeout: 240000 })
    .catch(async (e) => { throw new Error(`${e.message}:\n${(await lines(page)).slice(from).join('\n')}`); });
  return (await lines(page)).slice(from);
}
const edit = (page, f, from, to) => page.eval(async (path, a, b) => {
  await window.SilinxApp.openFile(path);
  const { view } = window.Silinx.active.editor, at = view.state.doc.toString().indexOf(a);
  if (at < 0) throw new Error(`no '${a}' in ${path}`);
  view.dispatch({ changes: { from: at, to: at + a.length, insert: b } });
  await window.SilinxApp.saveAll();
}, f, from, to);

const SHARED = path.join(process.env.SILINX_MIPS_GCC_DIR ?? path.join(os.tmpdir(), 'silinx-mips-gcc-tests', MIPS_GCC.version), 'package.tgz');
const P = `${ED} .try-routine`;

uiTest('#11103 the browser edition: a PIC32 board\'s project made, its C built in the page, tried on its board; a function called; an error on its line; Portuguese', E, async (page) => {
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices, [], { what: 'site boot', timeout: 60000 });
  if (fs.existsSync(SHARED)) await page.eval(async (url, b64) => { await (await caches.open('silinx-mips-gcc')).put(url, new Response(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))); }, MIPS_GCC.url, fs.readFileSync(SHARED).toString('base64'));
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.fill('.dlg-overlay .board-type', 'pic32');
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main select'), [], { what: 'its name page' });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Mips');
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Mips' && !!document.querySelector('#hier .row'), [], { what: 'Mips open' });
  const good = await built(page, 'Build', 'completed successfully|Process failed');
  assert.ok(good.includes(`pic32: its program (1 C file(s) of pic32/) for the PIC32MX360F512L (Explorer 16/32 (PIC32MX360F512L)), by Silinx's mipsel-elf-gcc 16.2.0 (GNU GCC in WebAssembly, @silinx/mips-gcc ${MIPS_GCC.version}).`), good.join('\n'));
  assert.ok(good.some((l) => /^pic32: its firmware pic32\/build\/pic32\.hex, \d+ bytes of the flash\.$/.test(l)), good.join('\n'));
  assert.deepEqual(good.filter((l) => /WARNING|ERROR/.test(l)), []);
  // Try it, on the bench
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-board-art .circ-bd-led.circ-bd-on`)].some((l) => l.dataset.part === 'D3'), [ED], { what: 'D3 lit', timeout: 60000 });
  await page.click(`${ED} .circ-sim-btn`);
  // Try it a C function: built with a caller in the page's worker, its result
  await edit(page, 'pic32/main.c', 'int main(void) {', 'int twice(int x) { return 2 * x; }\n\nint main(void) {');
  await page.click(`${ED} .try-routine-btn`);
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the Try it panel' });
  await page.fill(`${P} .try-routine-pick`, 'twice');
  await page.fill(`${P} .try-routine-regs`, '21');
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-call`).title, P), 'Build the program with a caller by mipsel-elf-gcc and call the function');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^twice\(21\) returned 42 after \d+ cycle\(s\)\.$/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'its result', timeout: 120000 })
    .catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-6).join('\n')}`); });
  assert.ok((await lines(page)).includes('Try it pic32/main.c: twice built by mipsel-elf-gcc…'));
  // an error, on its line
  await edit(page, 'pic32/main.c', 'LATAINV = 1;', 'LATAINV = y;');
  const at = await page.eval(() => window.Silinx.active.editor.view.state.doc.toString().split('\n').findIndex((l) => l.includes('LATAINV = y;')) + 1);
  const bad = await built(page, 'Build', 'completed successfully|Process failed');
  assert.deepEqual(bad.filter((l) => l.startsWith('ERROR: pic32/main.c')).map((l) => l.replace(/:\d+: /, ': ')), [`ERROR: pic32/main.c:${at}: 'y' undeclared (first use in this function)`], bad.join('\n'));
  assert.ok(!bad.some((l) => l.includes('completed successfully')), bad.join('\n'));
  await edit(page, 'pic32/main.c', 'LATAINV = y;', 'LATAINV = 1;');
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && document.documentElement.lang === 'pt', [], { what: 'Portuguese', timeout: 60000 });
  if (await page.eval(() => window.Silinx.project?.name !== 'Mips')) await page.eval(() => window.SilinxApp.openProject('Mips'));
  await page.waitFor(() => window.Silinx.project?.name === 'Mips', [], { what: 'Mips' });
  const pt = await built(page, 'Construir', 'bytes da flash|falhou');
  assert.ok(pt.some((l) => l.startsWith('pic32: o seu programa (1 ficheiro(s) C de pic32/) para o PIC32MX360F512L')), pt.join('\n'));
  assert.deepEqual(pt.filter((l) => /WARNING|ERROR|AVISO|ERRO/.test(l)), []);
  await page.eval(() => localStorage.removeItem('silinx.lang'));
}, { url: () => 'about:blank', timeout: 600000 });
