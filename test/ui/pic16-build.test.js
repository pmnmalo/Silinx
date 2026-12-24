// UI (#10325): a PIC16's C built in the browser edition, on the real site (scripts/build-standalone.mjs): the
// blinky-picdem2plus example made by New Project, its Implementation tab's Build: the console's exact lines, no warning; Try
// it lights its LED D3; an error in the C said with its file and line, and the build failed; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { buildSite } from './site-lib.js';

let env, site;
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  site = await buildSite(env.tmp);
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);

const ED = '.doc:not([hidden])';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
// the Build of the device (its row's own), run to its end: the console's lines since
async function built(page, label, end) {
  await page.implementation();
  await page.waitFor((l) => [...document.querySelectorAll('#procs .row .lbl')].some((x) => x.textContent === l), [label], { what: `the ${label} row` });
  const from = (await lines(page)).length;
  await page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
  await page.waitFor((n, re) => [...document.querySelectorAll('#console-log .ln')].slice(n).some((l) => new RegExp(re).test(l.textContent)), [from, end], { what: `the end of ${label}`, timeout: 60000 })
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

uiTest('#10325 the browser edition: blinky-picdem2plus made, its C built in the page, tried on its board; an error on its line; Portuguese', E, async (page) => {
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices, [], { what: 'site boot', timeout: 60000 });
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.fill('.dlg-overlay .board-type', 'pic16');
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main select'), [], { what: 'its name page' });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Pic');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-picdem2plus');
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Pic' && !!document.querySelector('#hier .row'), [], { what: 'Pic open' });
  const good = await built(page, 'Build', 'completed successfully|Process failed');
  assert.ok(good.includes('pic16: its program (2 C file(s) of pic16/) for the PIC16F877A (PICDEM 2 Plus), by Silinx\'s PIC16 C compiler.'), good.join('\n'));
  assert.ok(good.some((l) => /^pic16: its firmware pic16\/build\/blinky\.hex, \d+ program word\(s\)\.$/.test(l)), good.join('\n'));
  assert.deepEqual(good.filter((l) => /WARNING|ERROR/.test(l)), []);
  // Try it, on the bench
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-board-art .circ-bd-led.circ-bd-on`)].some((l) => l.dataset.part === 'D3'), [ED], { what: 'D3 lit', timeout: 60000 });
  await page.click(`${ED} .circ-sim-btn`);
  // an error, on its line
  await edit(page, 'pic16/blinky.c', '    if (++steps == 10000) steps = 0;', '    float x;');
  const at = await page.eval(() => window.Silinx.active.editor.view.state.doc.toString().split('\n').findIndex((l) => l.includes('float x;')) + 1);
  const bad = await built(page, 'Build', 'completed successfully|Process failed');
  assert.ok(bad.some((l) => l.startsWith(`ERROR: pic16/blinky.c:${at}: `)), bad.join('\n'));
  assert.ok(!bad.some((l) => l.includes('completed successfully')), bad.join('\n'));
  await edit(page, 'pic16/blinky.c', '    float x;', '    if (++steps == 10000) steps = 0;');
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && document.documentElement.lang === 'pt', [], { what: 'Portuguese', timeout: 60000 });
  if (await page.eval(() => window.Silinx.project?.name !== 'Pic')) await page.eval(() => window.SilinxApp.openProject('Pic'));
  await page.waitFor(() => window.Silinx.project?.name === 'Pic', [], { what: 'Pic' });
  const pt = await built(page, 'Construir', 'palavra\\(s\\) de programa');
  assert.ok(pt.includes('pic16: o seu programa (2 ficheiro(s) C de pic16/) para o PIC16F877A (PICDEM 2 Plus), pelo compilador de C do PIC16 do Silinx.'), pt.join('\n'));
  await page.eval(() => localStorage.removeItem('silinx.lang'));
}, { url: () => 'about:blank', timeout: 600000 });
