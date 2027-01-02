// UI: Export Project (.zip)…'s LibreLane (chip) (#11128, web/js/chip-export.js): its fields shown for it alone, a wrong period said
// beside them; a design with an error makes no file, its message in the console; corrected, its .zip downloaded, the period kept
// for the next; a project with no HDL module; a reset not checked to the end, asked about each time (#11192); Portuguese. No warnings.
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
  assert.match(await page.consoleText(), /Register <t> has a known value at the start of the simulation, and an unknown one on a chip: the reset rst does not set it in 40 clock cycles\./);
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

uiTest('#12265 Export Project\'s Tiny Tapeout (chip), a reset whose level its name does not suggest: its pin asked for, each time; the .zip', E, async (page) => {
  await makeProject(env, { name: 'TinyLow', top: 'cnt', files: { [FILE]: 'module cnt (input clk, input reset, input d, output reg q);\n  always @(posedge clk) if (!reset) q <= 0; else q <= d;\nendmodule\n' } });
  await page.openProject('TinyLow');
  const go = async () => { await open(page); await page.click('.dlg-overlay input[data-field=software-tinytapeout]'); await page.dialogButton('Export'); await page.waitDialog('Tiny Tapeout Project', { timeout: 30000 }); };
  const set = (name, v) => page.eval((n, x) => { const i = document.querySelector(`.dlg-overlay [data-field="tt-${n}"]`); i.value = x; i.dispatchEvent(new Event(i.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }, name, v);
  const pin = () => page.eval(() => { const s = document.querySelector('.dlg-overlay [data-field="tt-pin-reset"]'); return [s.value, s.selectedOptions[0].textContent]; });
  for (const times of [1, 2]) {
    await go();
    assert.deepEqual(await pin(), ['', 'Choose…'], `asked, time ${times}`);
    for (const [k, v] of [['title', 'A register'], ['author', 'A Student'], ['description', 'It follows']]) await set(k, v);
    await page.dialogButton('Export');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .verify-error').textContent), /^Choose the pin of reset: in the design it looks like a reset active low, and its name suggests active high\./);
    if (times === 2) break;
    await set('pin-reset', 'rst_n');
    await page.dialogButton('Export');
    const zip = await waitDownload(page, 'cnt-tinytapeout.zip', 30000);
    const entries = await readZip(new Uint8Array(await fs.readFile(zip)), { inflate: d => zlib.inflateRawSync(d) });
    assert.match(textOf(entries.find(e => e.path === 'src/project.v')), /\.reset\(reset_n\)/);
    await page.waitConsole(/Port <reset> looks like a reset active low: at that level it sets registers that it does not set at the other\. Look in the source\./);
  }
  await page.dialogButton('Cancel');
  // (a level the design does not show: the pin proposed says so, and the export goes on, with its warning)
  await makeProject(env, { name: 'TinyTimer', top: 'cnt', files: { [FILE]: 'module cnt (input clk, input rst, output reg [1:0] q);\n  always @(posedge clk) if (rst) q <= 0; else if (q != 3) q <= q + 1;\nendmodule\n' } });
  await page.openProject('TinyTimer');
  await go();
  assert.deepEqual(await page.eval(() => { const s = document.querySelector('.dlg-overlay [data-field="tt-pin-rst"]'); return [s.value, s.selectedOptions[0].textContent]; }), ['!rst_n', 'rst_n, inverted (level not shown)']);
  for (const [k, v] of [['title', 'A timer'], ['author', 'A Student'], ['description', 'It stops']]) await set(k, v);
  await page.dialogButton('Export');
  await waitDownload(page, 'cnt-tinytapeout.zip', 30000);
  await page.waitConsole(/Port <rst> is taken as a reset active high, which the design does not show\./);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 90000 });

uiTest('#11128 Export Project in a project with no HDL module: LibreLane (chip) disabled, its reason its tip', E, async (page) => {
  await makeProject(env, { name: 'ChipNone', start: 'circuit', files: {} });
  await page.openProject('ChipNone');
  await open(page);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .software-row label')].map((l) => [l.textContent, l.querySelector('input').disabled, l.title])),
    [['Silinx', false, ''], ['LibreLane (chip)', true, 'The project has no HDL module to make a chip of.'], ['Tiny Tapeout (chip)', true, 'The project has no HDL module to make a chip of.']]);
  await page.dialogButton('Cancel');
}, { timeout: 60000 });

// an index out of its range at nearly every power-up: the simulation that checks the reset stops
const UNRUN = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity cnt is port (clk, rst : in std_logic; q : out std_logic); end cnt;\narchitecture a of cnt is\n  type t is array (0 to 1) of std_logic;\n  constant k : t := (0 => '1', others => '0');\n  signal c : unsigned(7 downto 0) := x"00";\nbegin\n  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= x"00"; else c <= c; end if; end if; end process;\n  q <= k(to_integer(c));\nend a;\n`;
uiTest('#11192 Export Project, a reset not checked to the end: asked about each time, Cancel first; exported, its project and the console say so; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ChipUnrun', top: 'cnt', files: { 'xc3s250e/src/cnt.vhd': UNRUN } });
  await page.openProject('ChipUnrun');
  const go = async (pt = false) => { await open(page, pt); await page.click('.dlg-overlay input[data-field=software-librelane]'); await page.dialogButton(pt ? 'Exportar' : 'Export'); await page.waitDialog(pt ? 'Reset não verificado' : 'Reset Not Checked', { timeout: 30000 }); };
  await go();
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .chip-unchecked').textContent), /Check for a Chip did not check the reset of cnt to the end: .*\.\s+Export the project all the same\? It is marked "reset not checked"\./);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .chip-unchecked .btn.primary').textContent), 'Cancel');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.ok(!/Exported/.test(await page.consoleText()), 'no file');
  // asked again: the answer is never kept
  await go();
  await page.dialogButton('Export, Not Checked');
  const zip = await waitDownload(page, 'cnt-librelane.zip', 30000);
  await page.waitConsole(/Exported cnt-librelane\.zip: LibreLane project of cnt \(\d+ KB\), reset not checked\.\s+The project is marked "reset not checked": /);
  const entries = await readZip(new Uint8Array(await fs.readFile(zip)), { inflate: d => zlib.inflateRawSync(d) });
  assert.match(textOf(entries.find(e => e.path === 'README.md')), /^# cnt \(reset not checked\)\n[^]*\n## Reset not checked\n/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await go(true);
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .chip-unchecked').textContent), /Verificar para um Chip não verificou o reset de cnt até ao fim: .*Exportar o projeto mesmo assim\?/s);
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 90000 });

uiTest('#11129 Export Project\'s Tiny Tapeout (chip): checked first, then its window; a field missing, a pin twice; the .zip; what is kept, the author never in the project; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TinyBad', top: 'cnt', files: { [FILE]: CNT('t <= ~t;') } });
  await makeProject(env, { name: 'Tiny', top: 'cnt', files: { [FILE]: CNT('if (rst) t <= 0; else t <= ~t;') } });
  const set = (name, v) => page.eval((n, x) => { const i = document.querySelector(`.dlg-overlay [data-field="tt-${n}"]`); i.value = x; i.dispatchEvent(new Event(i.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }, name, v);
  const value = name => page.eval(n => document.querySelector(`.dlg-overlay [data-field="tt-${n}"]`)?.value, name);
  const wrong = () => page.eval(() => document.querySelector('.dlg-overlay .verify-error').textContent);
  const go = async (pt = false) => { await open(page, pt); await page.click('.dlg-overlay input[data-field=software-tinytapeout]'); await page.dialogButton(pt ? 'Exportar' : 'Export'); await page.waitDialog(pt ? 'Projeto Tiny Tapeout' : 'Tiny Tapeout Project', { timeout: 30000 }); };
  // a design refused by the check: its message in the console, no window
  await page.openProject('TinyBad');
  await open(page);
  await page.click('.dlg-overlay input[data-field=software-tinytapeout]');
  assert.equal(await fields(page), true);
  await page.dialogButton('Export');
  await page.waitConsole(/Process "Check for a Chip" failed \(1 error\(s\), 0 warning\(s\)\)/, { timeout: 30000 });
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false);

  await page.openProject('Tiny');
  await go();
  assert.deepEqual([await value('name'), await value('tiles'), await value('licence'), await value('pin-rst'), await value('pin-q[0]'), await value('pin-t'), await value('author')], ['tt_um_cnt', '1x1', 'apache-2.0', '!rst_n', 'uo[0]', 'uo[4]', '']);
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .tt-project .hint').textContent), /is published, and the licence given to Tiny Tapeout cannot be withdrawn\./);
  await page.dialogButton('Export');
  assert.equal(await wrong(), 'Give the project\'s title.');
  for (const [k, v] of [['title', 'A counter'], ['author', 'A Student'], ['description', 'It counts'], ['pin-t', 'uo[0]']]) await set(k, v);
  await page.dialogButton('Export');
  assert.equal(await wrong(), 'q[0] and t are both on uo[0].');
  await set('pin-t', 'uio[7]');
  await page.dialogButton('Export');
  const zip = await waitDownload(page, 'cnt-tinytapeout.zip', 30000);
  await page.waitConsole(/Exported cnt-tinytapeout\.zip: Tiny Tapeout project of cnt \(\d+ KB\)\.\s+A design submitted to Tiny Tapeout is published/);
  const entries = await readZip(new Uint8Array(await fs.readFile(zip)), { inflate: d => zlib.inflateRawSync(d) });
  assert.match(textOf(entries.find(e => e.path === 'info.yaml')), /^ {2}author: {7}"A Student"[^]*^ {2}uio\[7\]: "t"$/m);
  assert.ok(entries.some(e => e.path === 'LICENSE'));

  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await go(true);
  assert.deepEqual([await value('title'), await value('author'), await value('pin-t')], ['A counter', 'A Student', 'uio[7]'], 'kept for the next');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .tt-project .form-grid')[0].querySelectorAll('label')].map(l => l.textContent)), ['Título:', 'Autor:', 'Descrição:', 'Módulo de topo:', 'Blocos (tiles):', 'Licença:']);
  await set('title', '');
  await page.dialogButton('Exportar');
  assert.equal(await wrong(), 'Dê o título do projeto.');
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.ok(!JSON.stringify(await page.eval(async () => (await import('/js/app.js')).S.project)).includes('A Student'), 'the author is not in the project');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 120000 });
