// UI: New Source ▸ Clock Manager (DCM / PLL) ▸ Wizard, the Clocking Wizard (#793, #958). On a Basys2 project (Spartan-3E): the board's oscillator as the input,
// the outputs with the frequency each gets and the reachable ones near it (a click asks for one), the errors; the
// module written (the generator's own output, compiling and elaborating with no warning), shown in the Design pane
// with the wizard as its base, reopened by its badge, by a double-click and by its process with its settings, and
// written again; a module changed by hand said so. On a Nexys3 project (Spartan-6): a PLL module in Verilog. On a Tang Primer
// 25K project (#7041): a PLLA module (seven outputs, no IBUFG, no phase); on a DE10-Nano project (#9219): an altera_pll
// module (nine outputs, no IBUFG, no phase, fractional-N). Another
// family refused. Every page in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { compile, elaborate } from '../../core/compile.js';
import { primitiveSources } from '../../core/unisim.js';
import { clockModule, clockPlanner, readWizardSpec } from '../../core/clocking.js';

await clockPlanner({ family: 'gowin' });   // (the GW5A's planner, loaded on first use: for clockModule here, #7041)
import { newSourceWizardOf, pickSourceType, waitNewSourcePage } from './new-source-helpers.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// New Source ▸ Clock Manager (DCM / PLL), the file name, Wizard (#958)
const openClockWizard = (page, name = 'clkgen') => newSourceWizardOf(page, 'Clock Manager (DCM / PLL)', name, 'Clocking Wizard');
const pageTitle = (page) => page.eval(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent);
const next = async (page, title) => {
  await page.dialogButton(title === null ? 'Finish' : 'Next >');
  if (title) await page.waitFor((t) => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === t, [title], { what: `wizard page ${title}` });
};
const errText = (page) => page.eval(() => document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent);
const cell = (page, cls, pin) => page.eval((c, p) => document.querySelector(`.dlg-overlay .${c}[data-pin="${p}"]`)?.textContent ?? null, cls, pin);
const hierRows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => r.querySelector('.badge'))
  .map((r) => `${r.querySelector('.lbl').textContent} ${[...r.querySelectorAll('.badge')].map((b) => `[${b.textContent}${b.classList.contains('base') ? '*' : ''}]`).join(' ')}`));
// a module compiled and elaborated with the UNISIM models: its errors and warnings
const diagnostics = (path, text, top) => {
  const src = [{ path, lang: path.endsWith('.v') ? 'verilog' : 'vhdl', text }];
  const lib = compile([...primitiveSources(src), ...src]);
  const d = elaborate(lib, top);
  return [...lib.errors, ...d.diags].filter((x) => x.file === path).map((x) => `${x.severity}: ${x.message}`);
};

uiTest('Clocking Wizard on the Basys2: a DCM_SP module, the nearest frequencies, the module in the Design pane, reopened and written again', E, async (page) => {
  await makeProject(env, { name: 'CwPj', board: 'basys2' });
  await page.openProject('CwPj');
  await openClockWizard(page);
  // its first page, the input clock (#2082: the name, the location and the language typed on New Source; the file in
  // the summary)
  assert.equal(await pageTitle(page), 'Input Clock');
  // the XC3S250E's DCMs (packages/silinx-fpga/src/resources.js)
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-count').textContent), 'DCMs on this device: 4');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-fin').value), '50');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .cw-in-note').textContent), /^The Digilent Basys2.*'s oscillator: 50 MHz\.$/);
  await page.fill('.dlg-overlay .cw-fin', '0');
  await page.dialogButton('Next >');
  await page.waitFor(() => /Enter the input/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  assert.equal(await errText(page), 'Enter the input clock frequency.');
  await page.fill('.dlg-overlay .cw-fin', '300');
  await page.dialogButton('Next >');
  await page.waitFor(() => /DLL/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  assert.equal(await errText(page), 'The DCM\'s input (300.000 MHz) is out of the DLL\'s range, 5 to 240 MHz: divide the input by 2.');
  await page.fill('.dlg-overlay .cw-fin', '50');
  await page.fill('.dlg-overlay .cw-input', 'clk');
  await next(page, 'Output Clocks');
  // the DCM's nine outputs, CLK0 on
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .cw-on')].map((c) => `${c.dataset.pin}${c.checked ? '*' : ''}`)),
    ['CLK0*', 'CLK90', 'CLK180', 'CLK270', 'CLK2X', 'CLK2X180', 'CLKDV', 'CLKFX', 'CLKFX180']);
  assert.equal(await cell(page, 'cw-actual', 'CLK0'), '50 MHz (20 ns)');
  // CLKFX at 65 MHz: x 13 / 10, the nearest ones shown; a click on one asks for it
  await page.fill('.dlg-overlay .cw-on[data-pin=CLKFX]', true);
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKFX]', '65');
  await page.waitFor(() => document.querySelector('.dlg-overlay .cw-note[data-pin=CLKFX]').textContent === 'CLKIN x 13 / 10');
  assert.equal(await cell(page, 'cw-actual', 'CLKFX'), '65 MHz (15.385 ns)');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .cw-near[data-pin=CLKFX] button')].map((b) => b.textContent)),
    ['65 MHz', '65.217 MHz', '64.706 MHz', '65.385 MHz', '64.583 MHz']);
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKFX]', '66');
  await page.waitFor(() => document.querySelector('.dlg-overlay .cw-note[data-pin=CLKFX]').textContent !== 'CLKIN x 13 / 10');
  // (66 is 50 x 33 / 25, out of CLKFX_MULTIPLY's range: 50 x 29 / 22 the nearest)
  assert.equal(await cell(page, 'cw-actual', 'CLKFX'), '65.909 MHz (15.172 ns)');
  await page.click('.dlg-overlay .cw-near[data-pin=CLKFX] button', { index: 4 });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-mhz[data-pin=CLKFX]').value), '66.666667');
  await page.waitFor(() => document.querySelector('.dlg-overlay .cw-note[data-pin=CLKFX]').textContent === 'CLKIN x 4 / 3');
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKFX]', '65');
  // CLKDV: 12 MHz asked, 12.5 (/ 4) made
  await page.fill('.dlg-overlay .cw-on[data-pin=CLKDV]', true);
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKDV]', '12');
  await page.waitFor(() => document.querySelector('.dlg-overlay .cw-note[data-pin=CLKDV]').textContent === 'CLKIN / 4');
  assert.equal(await cell(page, 'cw-actual', 'CLKDV'), '12.5 MHz (80 ns)');
  // an empty frequency: refused, said under the table
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKDV]', '');
  await page.dialogButton('Next >');
  await page.waitFor(() => /CLKDV/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  assert.equal(await errText(page), 'Enter the frequency of CLKDV.');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-errors').textContent), 'Enter the frequency of CLKDV.');
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKDV]', '12.5');
  // two ports of one name
  await page.fill('.dlg-overlay .cw-port[data-pin=CLKDV]', 'clk0');
  await page.dialogButton('Next >');
  await page.waitFor(() => /same name/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  await page.fill('.dlg-overlay .cw-port[data-pin=CLKDV]', 'clkdv');
  await next(page, 'Summary');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-summary').textContent), [
    'The wizard will create basys2/src/clkgen.vhd (VHDL): the module clkgen, a DCM_SP and 3 global buffer(s).', '',
    'Input: clk, 50 MHz, from a pin (IBUFG)', 'Output clk0: 50 MHz (CLK0: CLKIN)', 'Output clkdv: 12.5 MHz (CLKDV: CLKIN / 4)', 'Output clkfx: 65 MHz (CLKFX: CLKIN x 13 / 10)',
    'Reset: rst', 'LOCKED: locked'].join('\n'));
  await next(page, null);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.modules.some((m) => m.name === 'clkgen'), [], { what: 'clkgen in the project' });
  const text = await readWs(env, 'CwPj', 'basys2/src/clkgen.vhd');
  const spec = readWizardSpec(text);
  assert.deepEqual(spec, { wizard: 'clock', version: 1, name: 'clkgen', lang: 'vhdl', family: 'spartan3e', speed: '-4', inMHz: 50, input: 'clk', ibufg: true, reset: 'rst', locked: 'locked',
    div2: false, phaseShift: 0, outputs: [{ pin: 'CLK0', port: 'clk0' }, { pin: 'CLKDV', port: 'clkdv', mhz: 12.5 }, { pin: 'CLKFX', port: 'clkfx', mhz: 65 }] });
  assert.equal(text, clockModule(spec).code);
  assert.deepEqual(diagnostics('basys2/src/clkgen.vhd', text, 'clkgen'), []);
  await page.waitConsole(/Clocking Wizard: created basys2\/src\/clkgen\.vhd, the module clkgen: clk0 50 MHz, clkdv 12\.5 MHz, clkfx 65 MHz\./);
  // the Design pane: the project's row first (its bench, #6834); the wizard first (the base), the HDL generated from it; its process
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'Clocking Wizard'), [], { what: 'the wizard badge' });
  assert.deepEqual(await hierRows(page), ['CwPj [Circuit*]', 'Basys2 [VHDL-93]', 'clkgen [Clocking Wizard*] [VHDL-93]']);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row .badge')].map((b) => b.title)), ['Open', 'Its language: change it in its Properties, on the bench', 'Base: its HDL is generated by the wizard', 'Generated by the Clocking Wizard']);
  await page.treeRow('#hier', 'clkgen');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'View/Edit Clocking Wizard'), [], { what: 'the process' });
  // reopened by a double-click: its settings, the name and the file fixed
  await page.treeRow('#hier', 'clkgen', { dbl: true });
  await page.waitDialog('Clocking Wizard');
  assert.deepEqual(await page.eval(() => ['.cw-name', '.cw-loc'].map((s) => document.querySelector(`.dlg-overlay ${s}`).disabled)), [true, true]);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-edited')), null);
  await next(page, 'Input Clock');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-input').value), 'clk');
  await page.fill('.dlg-overlay .cw-rst-on', false);
  await next(page, 'Output Clocks');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .cw-on')].filter((c) => c.checked).map((c) => c.dataset.pin)), ['CLK0', 'CLKDV', 'CLKFX']);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-mhz[data-pin=CLKFX]').value), '65');
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKFX]', '25');
  await next(page, 'Summary');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .cw-summary').textContent), /^The wizard will write again basys2\/src\/clkgen\.vhd \(VHDL\)/);
  await next(page, null);
  await page.waitNoDialog();
  await page.waitFor(async () => /CLKFX_MULTIPLY +=> 2,/.test(window.Silinx.sources.find((s) => s.path === 'basys2/src/clkgen.vhd')?.text || ''), [], { what: 'clkgen written again' });
  const again = await readWs(env, 'CwPj', 'basys2/src/clkgen.vhd');
  assert.match(again, /CLKFX_DIVIDE +=> 4,/);
  assert.match(again, /RST +=> '0',/);
  assert.doesNotMatch(again, /rst +: in/);
  assert.deepEqual(diagnostics('basys2/src/clkgen.vhd', again, 'clkgen'), []);
  // changed by hand: reopened (from its process) it says so
  await env.server.api('PUT', `/api/projects/CwPj/file?path=${encodeURIComponent('basys2/src/clkgen.vhd')}`, again.replace('end xilinx;', '  -- mine\nend xilinx;'));
  await page.eval(() => window.SilinxApp.reloadProject());
  await page.waitFor(() => /-- mine/.test(window.Silinx.sources.find((s) => s.path === 'basys2/src/clkgen.vhd')?.text || ''));
  await page.treeRow('#hier', 'clkgen');
  await page.treeRow('#procs', 'View/Edit Clocking Wizard', { dbl: true });
  await page.waitDialog('Clocking Wizard');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .cw-edited')?.textContent || ''), /^This module was changed by hand since the wizard wrote it/);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
});

uiTest('Clocking Wizard on the Nexys3 (Spartan-6): a PLL_BASE module in Verilog, its outputs from one VCO', E, async (page) => {
  await makeProject(env, { name: 'CwS6', board: 'nexys3', preferredLanguage: 'verilog' });
  await page.openProject('CwS6');
  await openClockWizard(page);
  assert.equal(await pageTitle(page), 'Input Clock');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-count').textContent), 'PLLs on this device: 2');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-fin').value), '100');
  // (no divide by 2 nor PHASE_SHIFT: the DCM's)
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-div2')?.isConnected ?? false), false);
  await next(page, 'Output Clocks');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .cw-on')].map((c) => `${c.dataset.pin}${c.checked ? '*' : ''}`)),
    ['CLKOUT0*', 'CLKOUT1', 'CLKOUT2', 'CLKOUT3', 'CLKOUT4', 'CLKOUT5']);
  await page.fill('.dlg-overlay .cw-on[data-pin=CLKOUT1]', true);
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKOUT1]', '25');
  await page.fill('.dlg-overlay .cw-ph[data-pin=CLKOUT1]', '90');
  await page.waitFor(() => document.querySelector('.dlg-overlay .cw-note[data-pin=CLKOUT1]').textContent === 'VCO / 40, 90.0°');
  assert.equal(await cell(page, 'cw-actual', 'CLKOUT1'), '25 MHz (40 ns)');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-vco').textContent), 'VCO: 100.000 MHz x 10 / 1 = 1000.000 MHz (its range 400 to 1080 MHz).');
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKOUT1]', '500');
  await page.dialogButton('Next >');
  await page.waitFor(() => /output range/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  assert.equal(await errText(page), 'clk_out1 (500.000 MHz) is out of the PLL\'s output range, 3.125 to 400 MHz.');
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKOUT1]', '25');
  await next(page, 'Summary');
  await next(page, null);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.modules.some((m) => m.name === 'clkgen'), [], { what: 'clkgen in the project' });
  const text = await readWs(env, 'CwS6', 'nexys3/src/clkgen.v');
  assert.equal(text, clockModule(readWizardSpec(text)).code);
  assert.match(text, /PLL_BASE #\(/);
  assert.match(text, /\.CLKOUT1_DIVIDE +\(40\),/);
  assert.match(text, /\.CLKOUT1_PHASE +\(90\.000\),/);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'Clocking Wizard'), [], { what: 'the wizard badge' });
  assert.deepEqual(await hierRows(page), ['CwS6 [Circuit*]', 'Nexys3 [Verilog]', 'clkgen [Clocking Wizard*] [Verilog]']);
});

uiTest('#7041 Clocking Wizard on the Tang Primer 25K (Gowin GW5A-25A): a PLLA module, seven outputs from one VCO, no IBUFG, no phase; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CwGw', board: 'tangprimer25k' });
  await page.openProject('CwGw');
  await openClockWizard(page);
  assert.equal(await pageTitle(page), 'Input Clock');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-count').textContent), 'PLLs on this device: 6');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-fin').value), '50');
  // (no IBUFG, no divide by 2 nor PHASE_SHIFT: the Xilinx devices'; the timing's note the GW5A's)
  assert.deepEqual(await page.eval(() => ['.cw-ibufg', '.cw-div2', '.cw-phase'].map((c) => document.querySelector(`.dlg-overlay ${c}`)?.isConnected ?? false)), [false, false, false]);
  assert.ok(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main').textContent.includes('The timing checks each output at its own frequency.')));
  await next(page, 'Output Clocks');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .cw-on')].map((c) => `${c.dataset.pin}${c.checked ? '*' : ''}`)),
    ['CLKOUT0*', 'CLKOUT1', 'CLKOUT2', 'CLKOUT3', 'CLKOUT4', 'CLKOUT5', 'CLKOUT6']);
  assert.equal(await page.eval(() => document.querySelectorAll('.dlg-overlay .cw-ph').length), 0);
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKOUT0]', '100');
  await page.fill('.dlg-overlay .cw-on[data-pin=CLKOUT1]', true);
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKOUT1]', '25');
  await page.waitFor(() => document.querySelector('.dlg-overlay .cw-note[data-pin=CLKOUT1]').textContent === 'VCO / 64');
  assert.equal(await cell(page, 'cw-actual', 'CLKOUT0'), '100 MHz (10 ns)');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-vco').textContent), 'VCO: 50.000 MHz / 1 x 32 = 1600.000 MHz (its range 800 to 1600 MHz).');
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKOUT1]', '2');
  await page.dialogButton('Next >');
  await page.waitFor(() => /output range/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  assert.equal(await errText(page), 'clk_out1 (2.000 MHz) is out of the PLL\'s output range, 6.25 to 1600 MHz.');
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKOUT1]', '25');
  await next(page, 'Summary');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .cw-summary').textContent), /^The wizard will create tangprimer25k\/src\/clkgen\.vhd \(VHDL\): the module clkgen, a PLLA\.\n/);
  await next(page, null);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.modules.some((m) => m.name === 'clkgen'), [], { what: 'clkgen in the project' });
  const text = await readWs(env, 'CwGw', 'tangprimer25k/src/clkgen.vhd');
  assert.equal(text, clockModule(readWizardSpec(text)).code);
  assert.match(text, /^  u_pll : PLLA$/m);
  assert.match(text, /^      MDIV_SEL\s+=> 32,$/m);
  // (compiled and elaborated with Gowin's models, no warning)
  const srcs = [{ path: 'clkgen.vhd', lang: 'vhdl', text }];
  const lib = compile([...primitiveSources(srcs), ...srcs]);
  assert.deepEqual(lib.errors.map((e) => e.message), []);
  const d = elaborate(lib, 'clkgen');
  assert.deepEqual(d.diags.map((x) => x.message), []);
  // (its new texts in Portuguese: the first page's and the input's)
  await page.eval(TEXTS);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.treeRow('#hier', 'clkgen');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'View/Edit Clocking Wizard'));
  await page.treeRow('#procs', 'View/Edit Clocking Wizard', { dbl: true, exact: true });
  await page.waitDialog('Clocking Wizard');
  const missing = [];
  for (const what of ['Name and Language', 'Input Clock']) {
    if (what === 'Input Clock') await next(page, 'Input Clock');
    await setLang('en');
    const en = await page.eval(() => window.__uiTexts(document.querySelector('.dlg-overlay')));
    await setLang('pt');
    const pt = await page.eval(() => window.__uiTexts(document.querySelector('.dlg-overlay')));
    for (const x of untranslated(en, pt, [/^(CLK|clk|rst|locked|src)/])) missing.push(`${what}: ${x}`);
    await setLang('en');
  }
  assert.deepEqual(missing, []);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
}, { timeout: 120000 });

uiTest('#9219 Clocking Wizard on the DE10-Nano (Cyclone V 5CSEBA6): an altera_pll module, nine outputs from one VCO, no IBUFG, no phase, fractional-N; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CwCv', board: 'de10-nano' });
  await page.openProject('CwCv');
  await openClockWizard(page);
  assert.equal(await pageTitle(page), 'Input Clock');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-count').textContent), 'PLLs on this device: 6');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-fin').value), '50');
  assert.deepEqual(await page.eval(() => ['.cw-ibufg', '.cw-div2', '.cw-phase'].map((c) => document.querySelector(`.dlg-overlay ${c}`)?.isConnected ?? false)), [false, false, false]);
  await next(page, 'Output Clocks');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .cw-on')].map((c) => `${c.dataset.pin}${c.checked ? '*' : ''}`)),
    ['outclk[0]*', ...Array.from({ length: 8 }, (_, i) => `outclk[${i + 1}]`)]);
  assert.equal(await page.eval(() => document.querySelectorAll('.dlg-overlay .cw-ph').length), 0);
  await page.fill('.dlg-overlay .cw-mhz[data-pin="outclk[0]"]', '100');
  await page.fill('.dlg-overlay .cw-on[data-pin="outclk[1]"]', true);
  await page.fill('.dlg-overlay .cw-mhz[data-pin="outclk[1]"]', '25');
  await page.waitFor(() => document.querySelector('.dlg-overlay .cw-note[data-pin="outclk[1]"]').textContent === 'VCO / 12');
  assert.equal(await cell(page, 'cw-actual', 'outclk[0]'), '100 MHz (10 ns)');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-vco').textContent), 'VCO: 50.000 MHz / 2 x 12 = 300.000 MHz (its range 300 to 1600 MHz).');
  await page.fill('.dlg-overlay .cw-mhz[data-pin="outclk[1]"]', '600');
  await page.dialogButton('Next >');
  await page.waitFor(() => /output range/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  assert.equal(await errText(page), 'clk_out1 (600.000 MHz) is out of the PLL\'s output range, 0.586 to 550 MHz.');
  // (VGA's pixel clock with 100 MHz: no VCO makes both within Quartus's tolerance; with twice it, fractional-N)
  await page.fill('.dlg-overlay .cw-mhz[data-pin="outclk[1]"]', '25.175');
  await page.dialogButton('Next >');
  await page.waitFor(() => /No VCO frequency/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  assert.equal(await errText(page), 'No VCO frequency (300 to 1600 MHz) makes every output within Quartus Prime\'s tolerance of the one asked: choose others near them.');
  await page.fill('.dlg-overlay .cw-mhz[data-pin="outclk[0]"]', '50.35');
  await page.waitFor(() => document.querySelector('.dlg-overlay .cw-note[data-pin="outclk[1]"]').textContent === 'VCO / 16');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-vco').textContent), 'VCO: 50.000 MHz / 1 x 8.056000 = 402.800 MHz (its range 300 to 1600 MHz). Fractional-N: no whole multiplier makes these frequencies, a fractional one does.');
  await next(page, 'Summary');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .cw-summary').textContent), /^The wizard will create de10_nano\/src\/clkgen\.vhd \(VHDL\): the module clkgen, an altera_pll\.\n/);
  await next(page, null);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.modules.some((m) => m.name === 'clkgen'), [], { what: 'clkgen in the project' });
  const text = await readWs(env, 'CwCv', 'de10_nano/src/clkgen.vhd');
  await clockPlanner({ family: 'cyclone5' });   // (the Cyclone V's planner, here too)
  assert.equal(text, clockModule(readWizardSpec(text)).code);
  assert.match(text, /^  u_pll : altera_pll$/m);
  assert.match(text, /^      fractional_vco_multiplier => "true",$/m);
  // (compiled and elaborated with Silinx's altera_pll model, no warning)
  const srcs = [{ path: 'clkgen.vhd', lang: 'vhdl', text }];
  const lib = compile([...primitiveSources(srcs), ...srcs]);
  assert.deepEqual(lib.errors.map((e) => e.message), []);
  const d = elaborate(lib, 'clkgen');
  assert.deepEqual(d.diags.map((x) => x.message), []);
  // (its new texts in Portuguese: the input's page and the outputs')
  await page.eval(TEXTS);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.treeRow('#hier', 'clkgen');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'View/Edit Clocking Wizard'));
  await page.treeRow('#procs', 'View/Edit Clocking Wizard', { dbl: true, exact: true });
  await page.waitDialog('Clocking Wizard');
  const missing = [];
  for (const what of ['Input Clock', 'Output Clocks']) {
    await next(page, what);
    await setLang('en');
    const en = await page.eval(() => window.__uiTexts(document.querySelector('.dlg-overlay')));
    await setLang('pt');
    const pt = await page.eval(() => window.__uiTexts(document.querySelector('.dlg-overlay')));
    for (const x of untranslated(en, pt, [/^(CLK|clk|rst|locked|src|outclk|VCO \/)/])) missing.push(`${what}: ${x}`);
    await setLang('en');
  }
  assert.deepEqual(missing, []);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
}, { timeout: 120000 });

uiTest('#9614 Clocking Wizard on the DE10-Nano with the Silinx toolchain: five outputs with the clock to connect said, nine refused; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CwCvS', board: 'de10-nano' });
  await page.openProject('CwCvS');
  await page.eval(() => { window.Silinx.project.synthTool = 'silinx'; });
  await openClockWizard(page);
  await next(page, 'Output Clocks');
  const vco = () => page.eval(() => document.querySelector('.dlg-overlay .cw-vco').textContent);
  const turnOn = async (from, to) => { for (let i = from; i <= to; i++) { await page.fill(`.dlg-overlay .cw-on[data-pin="outclk[${i}]"]`, true); await page.fill(`.dlg-overlay .cw-mhz[data-pin="outclk[${i}]"]`, '25'); } };
  await page.fill('.dlg-overlay .cw-mhz[data-pin="outclk[0]"]', '100');
  await turnOn(1, 3);
  await page.waitFor(() => document.querySelector('.dlg-overlay .cw-note[data-pin="outclk[3]"]').textContent === 'VCO / 12');
  assert.equal(await vco(), 'VCO: 50.000 MHz / 2 x 12 = 300.000 MHz (its range 300 to 1600 MHz).');
  await turnOn(4, 4);
  await page.waitFor(() => /connect its input/.test(document.querySelector('.dlg-overlay .cw-vco').textContent));
  assert.equal(await vco(), 'VCO: 50.000 MHz / 2 x 12 = 300.000 MHz (its range 300 to 1600 MHz). 5 outputs: connect its input to fpga_clk2_50 (PIN_Y13); from clk (PIN_V11) the Silinx toolchain routes 4.');
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('pt');
  assert.equal(await vco(), 'VCO: 50.000 MHz / 2 x 12 = 300.000 MHz (a sua gama é de 300 a 1600 MHz). 5 saídas: ligue a sua entrada a fpga_clk2_50 (PIN_Y13); a partir de clk (PIN_V11) o toolchain do Silinx encaminha 4.');
  await setLang('en');
  await turnOn(5, 8);
  await page.dialogButton('Next >');
  await page.waitFor(() => /routes 8/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  assert.equal(await errText(page), 'clkgen: 9 outputs, and the Silinx toolchain routes 8 of a PLL at most: share them between two modules, or implement the design with Intel Quartus Prime.');
  await setLang('pt');
  assert.equal(await errText(page), 'clkgen: 9 saídas, e o toolchain do Silinx encaminha no máximo 8 de uma PLL: reparta-as por dois módulos, ou implemente o desenho com o Intel Quartus Prime.');
  await setLang('en');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
}, { timeout: 120000 });

uiTest('#9219 Clocking Wizard on the DE1-SoC and the DE0-CV with the Silinx toolchain: an altera_pll, five outputs, the clock to connect said where the main one routes four; Portuguese', E, async (page) => {
  const vco = () => page.eval(() => document.querySelector('.dlg-overlay .cw-vco').textContent);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const RANGE = 'VCO: 50.000 MHz / 2 x 12 = 300.000 MHz (its range 300 to 1600 MHz).', GAMA = 'VCO: 50.000 MHz / 2 x 12 = 300.000 MHz (a sua gama é de 300 a 1600 MHz).';
  for (const [name, board, en, pt] of [
    ['CwSoc', 'de1-soc', ' 5 outputs: connect its input to clock2_50 (PIN_AA16); from clk (PIN_AF14) the Silinx toolchain routes 4.', ' 5 saídas: ligue a sua entrada a clock2_50 (PIN_AA16); a partir de clk (PIN_AF14) o toolchain do Silinx encaminha 4.'],
    ['CwCv0', 'de0-cv', '', '']]) {
    await makeProject(env, { name, board });
    await page.openProject(name);
    await page.eval(() => { window.Silinx.project.synthTool = 'silinx'; });
    await openClockWizard(page);
    await next(page, 'Output Clocks');
    await page.fill('.dlg-overlay .cw-mhz[data-pin="outclk[0]"]', '100');
    for (let i = 1; i <= 4; i++) { await page.fill(`.dlg-overlay .cw-on[data-pin="outclk[${i}]"]`, true); await page.fill(`.dlg-overlay .cw-mhz[data-pin="outclk[${i}]"]`, '25'); }
    await page.waitFor(() => document.querySelector('.dlg-overlay .cw-note[data-pin="outclk[4]"]').textContent === 'VCO / 12');
    assert.equal(await vco(), RANGE + en);
    await setLang('pt');
    assert.equal(await vco(), GAMA + pt);
    await setLang('en');
    await page.dialogButton('Cancel');
    await page.waitNoDialog();
  }
}, { timeout: 120000 });

uiTest('Clocking Wizard: another family than the Spartan-3E or the Spartan-6 refused', E, async (page) => {
  await makeProject(env, { name: 'CwS3', device: { family: 'spartan3', part: 'xc3s200', package: 'ft256', speed: '-4' } });
  await page.openProject('CwS3');
  // New Source's Wizard >: no Clocking Wizard, its refusal in the console, no dialog (#4747)
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'Clock Manager (DCM / PLL)');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'clkgen');
  await page.dialogButton('Wizard >');
  await page.waitNoDialog();
  await page.waitConsole(/^ERROR: Clocking Wizard: The Clocking Wizard makes a DCM for the Spartan-3E/m);
  assert.equal(await page.dialogCount(), 0);
});

uiTest('Portuguese: the Clocking Wizard\'s pages, its messages, the Design pane\'s badge and the process are translated', E, async (page) => {
  await makeProject(env, { name: 'CwPt', board: 'basys2' });
  await page.openProject('CwPt');
  await page.eval(TEXTS);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const missing = [];
  const both = async (what, root = '.dlg-overlay') => {
    await setLang('en');
    const en = await page.eval((r) => window.__uiTexts(document.querySelector(r)), root);
    await setLang('pt');
    const pt = await page.eval((r) => window.__uiTexts(document.querySelector(r)), root);
    for (const s of untranslated(en, pt, [/^(CLK|clk|rst|locked)/])) missing.push(`${what}: ${s}`);
    await setLang('en');
  };
  await openClockWizard(page);
  assert.equal(await pageTitle(page), 'Input Clock');
  await page.fill('.dlg-overlay .cw-phase', '32');
  await both('Input Clock');
  await page.fill('.dlg-overlay .cw-fin', '300');
  await page.dialogButton('Next >');
  await page.waitFor(() => /DLL/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  await both('Input Clock (error)');
  await page.fill('.dlg-overlay .cw-fin', '50');
  await page.fill('.dlg-overlay .cw-input', 'signal');
  await page.dialogButton('Next >');
  await page.waitFor(() => /reserved/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  await both('Input Clock (a reserved word)');
  await page.fill('.dlg-overlay .cw-input', 'clk');
  await next(page, 'Output Clocks');
  await page.fill('.dlg-overlay .cw-on[data-pin=CLKFX]', true);
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKFX]', '');
  await page.dialogButton('Next >');
  await page.waitFor(() => /CLKFX/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent));
  await both('Output Clocks');
  await page.fill('.dlg-overlay .cw-mhz[data-pin=CLKFX]', '65');
  await next(page, 'Summary');
  await both('Summary');
  await setLang('pt');   // (its outputs too, #9540)
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .cw-summary').textContent),
    /^Saída clkfx: 65 MHz \(CLKFX: CLKIN x 13 \/ 10\)$/m);
  await setLang('en');
  await next(page, null);
  await page.waitNoDialog();
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'Clocking Wizard'), [], { what: 'the wizard badge' });
  await page.treeRow('#hier', 'clkgen');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'View/Edit Clocking Wizard'));
  await both('Processes', '#procs');
  await setLang('pt');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row .badge')].map((b) => `${b.textContent} (${b.title})`)),
    ['Circuito (Abrir)', 'VHDL-93 (A sua linguagem: mude-a nas suas Propriedades, na bancada)', 'Assistente de Relógio (Base: o HDL é gerado pelo assistente)', 'VHDL-93 (Gerado pelo Assistente de Relógio)']);
  await setLang('en');
  assert.deepEqual(missing, []);
});
