// UI: Export Project (.zip)…'s LibreLane (chip) (#11128, web/js/chip-export.js): its fields shown for it alone, a wrong period said
// beside them; a design with an error makes no file, its message in the console; corrected, its .zip downloaded, the period kept
// for the next; a project with no HDL module; Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import zlib from 'node:zlib';
import { setupUi, uiTest, makeProject, waitDownload } from './harness.js';
import { readZip, textOf } from '../../core/zip.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FILE = 'xc3s250e/src/cnt.v';
const CNT = t => `module cnt (input clk, input rst, output reg [3:0] q = 0, output reg t = 0);\n  always @(posedge clk) begin\n    if (rst) q <= 0; else q <= q + 1'b1;\n    ${t}\n  end\nendmodule\n`;
const PERIOD = '.dlg-overlay input[data-field=chip-period]';
const open = async (page, pt = false) => { await page.menu(pt ? 'Ficheiro' : 'File', pt ? 'Exportar Projeto (.zip)…' : 'Export Project (.zip)…'); await page.waitDialog(pt ? 'Exportar Projeto' : 'Export Project'); };
const fields = page => page.eval(() => { const el = document.querySelector('.dlg-overlay .chip-fields'); return !!el?.getClientRects().length; });
const setPeriod = (page, v) => page.eval((s, x) => { const i = document.querySelector(s); i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); }, PERIOD, v);

uiTest('#11128 Export Project\'s LibreLane (chip): its fields, a refused design, the .zip, the period kept; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ChipBad', top: 'cnt', files: { [FILE]: CNT('t <= ~t;') } });
  await makeProject(env, { name: 'ChipGood', top: 'cnt', files: { [FILE]: CNT('if (rst) t <= 0; else t <= ~t;') } });
  await page.openProject('ChipBad');
  await open(page);
  assert.equal(await fields(page), false, 'the fields are LibreLane\'s alone');
  await page.click('.dlg-overlay input[data-field=software-librelane]');
  assert.equal(await fields(page), true);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .chip-fields select')].map((s) => [s.value, s.options.length])), [['cnt', 1], ['sky130', 1]]);
  assert.equal(await page.eval(s => document.querySelector(s).value, PERIOD), '20');
  // a wrong period: said beside the fields, the window still open
  await setPeriod(page, '0');
  await page.dialogButton('Export');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .verify-error').textContent), 'The clock period is a number of ns from 1 to 10000, of 3 decimal places at most');
  await setPeriod(page, '25');
  await page.dialogButton('Export');
  await page.waitConsole(/Process "Check for a Chip" failed \(1 error\(s\), 0 warning\(s\)\)/, { timeout: 30000 });
  assert.match(await page.consoleText(), /Register <t> has a known value at the start of the simulation, and an unknown one on a chip: the reset rst does not set it\./);
  assert.ok(!/Exported/.test(await page.consoleText()), 'no file');

  // a module and a clock whose names would leave the folder, or be a command: refused, no file
  const nasty = (top, clk) => `module ${top}(input ${clk}, input rst, output reg q = 0);\n  always @(posedge ${clk}) if (rst) q <= 0; else q <= ~q;\nendmodule\n`;
  await makeProject(env, { name: 'ChipNames', top: 'c', files: { 'xc3s250e/src/a.v': nasty('\\a/../b ', 'clk'), 'xc3s250e/src/c.v': nasty('c', '\\c}];x ') } });
  await page.openProject('ChipNames');
  for (const [top, why] of [['a/../b', /The module's name, <a\/\.\.\/b>, goes into the files and the commands of a project for a chip/], ['c', /The clock's name, <c}\];x>, goes into the files and the commands of a project for a chip/]]) {
    await open(page);
    await page.eval((t) => { const s = document.querySelector('.dlg-overlay [data-field=chip-top]'); s.value = t; s.dispatchEvent(new Event('change', { bubbles: true })); if (s.value !== t) throw new Error([...s.options].map(o => o.value).join('|')); }, top);
    await page.dialogButton('Export');
    await page.waitConsole(why, { timeout: 30000 });
    await page.waitFor(() => !window.Silinx.currentJob, [], { what: 'the check ended' });
  }
  assert.ok(!/Exported/.test(await page.consoleText()), 'no file');

  await page.openProject('ChipGood');
  await open(page);
  assert.deepEqual(await page.eval(s => [document.querySelector('.dlg-overlay input[data-field=software-librelane]').checked, document.querySelector(s).value], PERIOD), [true, '25'], 'the choice and the period kept');
  await page.dialogButton('Export');
  const zip = await waitDownload(page, 'cnt-librelane.zip', 30000);
  await page.waitConsole(/Exported cnt-librelane\.zip: LibreLane project of cnt \(\d+ KB\)\.\s+LibreLane ends with an error \(setup violations\) when the design does not meet the 25 ns period: give CLOCK_PERIOD a longer one in config\.json\./);
  const entries = await readZip(new Uint8Array(await fs.readFile(zip)), { inflate: d => zlib.inflateRawSync(d) });
  assert.deepEqual(entries.map(e => e.path), ['cnt.v', 'config.json', 'cnt.sdc', 'README.md']);
  assert.deepEqual((({ DESIGN_NAME, CLOCK_PORT, CLOCK_PERIOD }) => [DESIGN_NAME, CLOCK_PORT, CLOCK_PERIOD])(JSON.parse(textOf(entries[1]))), ['cnt', 'clk', 25]);

  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await open(page, true);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .chip-fields label')].map((l) => l.textContent)), ['Módulo de topo:', 'Período do relógio (ns):', 'Processo:']);
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .chip-fields + .hint').textContent), /^Um projeto para o LibreLane, que faz o layout de um chip/);
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 90000 });

uiTest('#11128 Export Project in a project with no HDL module: LibreLane (chip) disabled, its reason its tip', E, async (page) => {
  await makeProject(env, { name: 'ChipNone', start: 'circuit', files: {} });
  await page.openProject('ChipNone');
  await open(page);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .software-row label')].map((l) => [l.textContent, l.querySelector('input').disabled, l.title])),
    [['Silinx', false, ''], ['LibreLane (chip)', true, 'The project has no HDL module to make a chip of.']]);
  await page.dialogButton('Cancel');
}, { timeout: 60000 });
