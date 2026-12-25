// UI: the toolchain mode "Silinx toolchain (no ISE)": chosen in Toolchain Settings (with
// the status of the project's device; no ISE setting nor Build Device Description, #8), Generate
// Programming File of blinky for real (the device description and the bit database of the XC3S250E
// ship with Silinx: no ISE), the Processes icons and the Design Summary, the FPGA view of the routed
// design, the processes that need ISE disabled with a tooltip, the clear failure for a device the
// Silinx toolchain does not support, and the Portuguese texts.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { DB_DIR } from '../../packages/silinx-fpga/src/fpga/bitdb-node.js';
import { fileURLToPath } from 'node:url';

let env;
// the server's bit database: the shipped one, plus the (empty) pads of the XC3S250E in the TQ144
// package, whose device description does not ship (the case where Silinx offers to build it)
const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-ui-bitdb-'));
before(async () => {
  // (with its folders: the Spartan-6's databases, bitdb/s6, #732)
  fs.cpSync(DB_DIR, dbDir, { recursive: true });
  fs.writeFileSync(path.join(dbDir, 'xc3s250e-tq144-pads.json'), '{"padFeatures":{}}');
  process.env.SILINX_BIT_DB_DIR = dbDir;
  env = await setupUi();
});
after(async () => { await env?.teardown?.(); delete process.env.SILINX_BIT_DB_DIR; fs.rmSync(dbDir, { recursive: true, force: true }); });
const E = () => env;

const procLabels = (page) => page.eval(() => [...document.querySelectorAll('#procs .row')].map((r) => ({ label: r.querySelector('.lbl').textContent, disabled: r.classList.contains('disabled'), title: r.title })));
// the page's toolchain after a change through the API
const reloadToolchain = (page) => page.eval(async () => { window.SilinxApp.S.toolchain = await (await import('/js/api.js')).api.toolchain(); window.SilinxApp.renderProcesses(); });
const DONE = (name) => new RegExp(`Process "${name.replace(/[()]/g, '\\$&')}" (completed successfully|failed)`);

uiTest('a new installation starts in the Silinx toolchain: Implement Design and Generate Programming File need no ISE (#27)', E, async (page) => {
  await fs.promises.rm(path.join(env.server.configDir, 'config.json'));
  const tc = await env.server.api('GET', '/api/toolchain');
  assert.deepEqual([tc.config.mode, tc.config.legacy.toolchain], ['docker', 'silinx']);   // (the projects' with none of their own, #6800)
  assert.equal(tc.ise.available, true);
  await makeProject(env, { name: 'OpenDefault', template: 'blinky-fpga' });
  await page.openProject('OpenDefault');
  await reloadToolchain(page);
  const procs = await procLabels(page);
  assert.ok(procs.some((p) => p.label === 'Synthesize - Yosys' && !p.disabled));
  for (const l of ['Implement Design', 'Generate Programming File']) assert.ok(!procs.find((x) => x.label === l).disabled, l);
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
});

uiTest('Toolchain Settings: the project\'s device\'s toolchain, the Silinx toolchain\'s status of its device; Portuguese (#6800)', E, async (page) => {
  // a project from before #6800 (no toolchain of its own) under the old mode local: ISE's then, the Silinx toolchain's since #6940
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
  await makeProject(env, { name: 'OpenSet', template: 'blinky-fpga' });
  await page.openProject('OpenSet');
  await reloadToolchain(page);
  await page.menu('Tools', 'Toolchain Settings…');
  await page.waitDialog('Toolchain Settings');
  await page.waitFor(() => !document.querySelector('.dlg-overlay .tc-detecting'), [], { what: 'toolchain detected' });
  assert.deepEqual(await page.eval(() => { const s = [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === 'Toolchain:').nextElementSibling; return [[...s.options].map((o) => o.textContent), s.value, s.disabled]; }),
    [['Silinx (VHDL/Verilog)'], 'silinx', true]);
  const status = await page.eval(() => document.querySelector('.dlg-overlay .msg').innerText);
  assert.match(status, /Silinx toolchain for xc3s250ecp132-4: available/);
  assert.match(status, /xc3s250ecp132-4: device description \(shipped with Silinx\) and bit database/);
  assert.doesNotMatch(status, /Build Device Description|xdl -report/);
  // Portuguese: no untranslated text (server data apart)
  await page.eval(TEXTS);
  const tc = await env.server.api('GET', '/api/toolchain?project=OpenSet');
  const data = new Set([tc.ise.help, tc.ise.reason, tc.iseRun.help, tc.iseRun.reason, 'impact', 'djtgcfg', 'adepttool', 'xc3sprog', 'openFPGALoader']);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('en'); const en = await page.eval(() => window.__uiTexts(document.querySelector('.dlg-overlay')));
  await setLang('pt'); const pt = await page.eval(() => window.__uiTexts(document.querySelector('.dlg-overlay')));
  assert.deepEqual(untranslated(en, pt, [/^\(.*\)$/, /^(Xilinx ISE 14\.7|AMD Vivado|Intel Quartus Prime):$/, { test: (x) => data.has(x) || /^Settings file:|^Ficheiro de definições:|^\/|not found$|^: OpenSet, | \.$|^ [A-Z].*\.$/.test(x) }]), []);
  assert.ok(pt.includes('Toolchain Silinx para xc3s250ecp132-4: disponível'), pt.join(' | '));
  await setLang('en');
  await page.dialogButton('Save');
  await page.waitNoDialog();
  await page.waitConsole(/Toolchain of OpenSet: Silinx toolchain; programmer: the board's default\./);
  // the project's, this computer's settings as they were (how ISE runs, the old projects' toolchain)
  assert.equal(JSON.parse(await readWs(env, 'OpenSet', 'silinx.json')).synthTool, 'silinx');
  const cfg = (await env.server.api('GET', '/api/toolchain')).config;
  assert.deepEqual([cfg.mode, cfg.legacy.toolchain], ['local', 'ise']);
  // the Processes follow at once: Synthesize is the open synthesis; no process needs ISE (the simulation models:
  // the Silinx toolchain's own, Post-Synthesis since #120, Post-Translate and Post-Map since #121, Post-Place &
  // Route since #122)
  const procs = await procLabels(page);
  assert.ok(procs.some((p) => p.label === 'Synthesize - Yosys' && !p.disabled));
  assert.ok(!procs.some((p) => p.label === 'Synthesize - Yosys (open)' || p.label === 'Synthesize - XST'));
  assert.deepEqual(procs.filter((p) => p.disabled || /Needs Xilinx ISE/.test(p.title)).map((p) => p.label), []);
  // (no simulation models' processes: the Silinx interface's Implement has none, Simulate generates them, #1265)
  for (const l of ['Implement Design', 'Generate Programming File', 'View Implemented Design (FPGA)', 'Back-annotate Pin Locations', 'View Technology Schematic', 'Configure Target Device', 'Generate Text Power Report']) assert.ok(procs.find((x) => x.label === l), l);
  assert.ok(!procs.some((x) => /^Generate Post-.+ Simulation Model$/.test(x.label)), 'no simulation models in the Silinx interface\'s Implement');
  await setLang('pt');
  const ptProcs = await procLabels(page);
  assert.ok(ptProcs.some((p) => p.label === 'Sintetizar - Yosys'));
  assert.ok(ptProcs.some((p) => p.label === 'Gerar Relatório de Consumo (Texto)' && !p.disabled));
  await setLang('en');
});

uiTest('open mode: Generate Programming File of blinky without ISE; the Design Summary, the FPGA view', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OpenImpl', template: 'blinky-fpga' });
  await page.openProject('OpenImpl');
  await reloadToolchain(page);
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(DONE('Generate Programming File'), { timeout: 120000 });
  const text = await page.consoleText();
  assert.match(text, /Process "Generate Programming File" completed successfully(?! with)/, text.slice(-3000));
  assert.match(text, /Silinx implementation with the Silinx toolchain \(no ISE\)/);
  assert.match(text, /All signals are completely routed\./);
  assert.match(text, /Bitstream: build\/top\.bit \(\d+ bytes, every feature in the bit database\)/);
  const st = await page.eval(() => window.SilinxApp.S.status);
  for (const id of ['synth', 'translate', 'map', 'par', 'impl', 'bitgen']) assert.equal(st[id], 'ok', id);   // (no warnings, #6289)
  // the Design Summary (its cards' titles in capitals: matched in any case)
  await page.eval(() => window.SilinxApp.openSummary());
  await page.waitFor(() => [...document.querySelectorAll('.page')].some((p) => /Silinx toolchain, no ISE/.test(p.innerText)), [], { what: 'summary of the open run' });
  const sum = await page.eval(() => [...document.querySelectorAll('.page')].find((p) => /Silinx toolchain, no ISE/.test(p.innerText)).innerText);
  assert.match(sum, /Implementation State:\s*Programming File Generated/);
  assert.match(sum, /Device Utilization Summary \(Silinx toolchain\)/i);
  assert.match(sum, /Number of occupied Slices\s+\d+\s+2448\s+\d+%/);
  assert.match(sum, /Number of bonded IOBs\s+27\s+92\s+29%/);
  assert.match(sum, /Timing \(post Place & Route, Silinx toolchain estimate\)/i);
  assert.match(sum, /All constraints met/);
  assert.match(sum, /PERIOD 20 ns on clk/);
  assert.match(sum, /Bitstream\s+build\/top\.bit/);
  assert.match(sum, /Routed Design \(XDL\)\s+Current/);
  // the timing report as opened: the least period with this placement and with this logic at its end (#10235)
  await page.eval(() => window.SilinxApp.openFile('build/open/timing.txt'));
  await page.waitFor(() => window.SilinxApp.findDoc('file:build/open/timing.txt')?.editor, [], { what: 'the timing report' });
  assert.match(await page.eval(() => window.SilinxApp.findDoc('file:build/open/timing.txt').editor.getValue()),
    /\nclock clk: \d+\.\d{3} ns\n {2}with this placement, [^\n]*: never under \d+\.\d{3} ns\n {2}with this logic as packed, [^\n]*: never under \d+\.\d{3} ns\n$/);
  // what Program (iMPACT) uses
  const bi = await env.server.api('GET', '/api/projects/OpenImpl/bitinfo');
  assert.equal(bi.available, true);
  // View Implemented Design (FPGA): the routed design, no ISE
  await page.treeRow('#procs', 'View Implemented Design (FPGA)', { dbl: true, exact: true });
  await page.waitFor(() => window.SilinxApp.findDoc('fpgaview'), [], { what: 'FPGA view', timeout: 60000 });
  assert.equal(await page.eval(() => window.SilinxApp.S.active.title), 'FPGA (top)');
});

uiTest('open mode: a device without a bit database or without a shipped description fails clearly (no offer to build it, #8)', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  // (in its device's folder, its chip's part: #7013, #7200)
  const V = (dir) => ({ [`${dir}/src/top.v`]: 'module top(input a, output y);\n  assign y = ~a;\nendmodule\n' });
  await makeProject(env, { name: 'Open1600', template: 'empty', device: { family: 'spartan3e', part: 'xc3s1600e', package: 'fg320', speed: '-4' }, files: V('xc3s1600e'), top: 'top' });
  await page.openProject('Open1600');
  await reloadToolchain(page);
  await page.treeRow('#procs', 'Implement Design', { dbl: true, exact: true });
  await page.waitConsole(DONE('Implement Design'), { timeout: 30000 });
  const text = await page.consoleText();
  // (the TQ144 is listed: this test's copy of the bit database has its (empty) pads, see above)
  assert.match(text, /ERROR: the Silinx toolchain cannot implement this design: nextpnr has no chip database for the xc3s1600e yet \(only for the XC3S100E \(CP132\), XC3S250E \(CP132, TQ144\), XC3S500E \(FG320\), XC3S1200E \(FG320\)\)\./);
  assert.equal(await page.eval(() => window.SilinxApp.S.status.impl), 'err');
  // the same chip in another package (its pads in this test's bit database): no description ships; no dialog
  await makeProject(env, { name: 'OpenTq', template: 'empty', device: { family: 'spartan3e', part: 'xc3s250e', package: 'tq144', speed: '-4' },
    files: V('xc3s250e'), top: 'top' });
  await page.openProject('OpenTq');
  await page.treeRow('#procs', 'Implement Design', { dbl: true, exact: true });
  await page.waitConsole(/no device description of xc3s250etq144-4 ships with Silinx/, { timeout: 30000 });
  await page.waitConsole(DONE('Implement Design'));
  assert.match(await page.consoleText(), /ERROR: the Silinx toolchain cannot implement this design: no device description of xc3s250etq144-4 ships with Silinx \(the Silinx toolchain supports the XC3S100E \(CP132\), XC3S250E \(CP132, TQ144\), XC3S500E \(FG320\), XC3S1200E \(FG320\)\)\./);
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false);
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
});

// Generate Text Power Report in the Silinx toolchain (#123): its estimate, as XPower's text report
uiTest('open mode: Generate Text Power Report of blinky without ISE: the estimate in build/top.pwr, opened; its line in the console; Portuguese label', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OpenPower', template: 'blinky-fpga' });
  await page.openProject('OpenPower');
  await reloadToolchain(page);
  await page.setView('impl');
  assert.deepEqual((await procLabels(page)).find((p) => p.label === 'Generate Text Power Report'), { label: 'Generate Text Power Report', disabled: false, title: '' });
  await page.treeRow('#procs', 'Generate Text Power Report', { dbl: true, exact: true });
  await page.waitConsole(DONE('Generate Text Power Report'), { timeout: 120000 });
  const text = await page.consoleText();
  const run = text.slice(text.lastIndexOf('Started : "Generate Text Power Report"'));
  assert.match(run, /Process "Generate Text Power Report" completed successfully$/, run.slice(-2000));
  assert.match(run, /=== SILINX STEP xpwr ===\nEstimated power: [\d.]+ mW \(dynamic [\d.]+ mW, static [\d.]+ mW\), junction [\d.]+ C: build\/top\.pwr \(an estimate, not Xilinx XPower\)\n/);
  // no warning of the estimate (the UCF gives the clock's PERIOD)
  assert.deepEqual(run.split('\n').filter((l) => /^WARNING:Power/.test(l)), []);
  // the report opened, as ISE's XPower report is
  await page.waitFor(() => window.SilinxApp.findDoc('text:top.pwr'), [], { what: 'the power report', timeout: 30000 });
  const pwr = await page.eval(() => document.querySelector('.doc:not([hidden]) .report-text').textContent);
  // (its status line, its last line, #10568)
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .report-text').parentElement.lastElementChild.matches('.doc-status') && document.querySelector('.doc:not([hidden]) .doc-status').textContent), `${pwr.replace(/\n$/, '').split('\n').length} line(s)`);
  assert.match(pwr, /^Silinx toolchain - estimated power \(not Xilinx XPower\)\n/);
  assert.match(pwr, /\| Supply Power \(mW\) \|/);
  assert.equal(await readWs(env, 'OpenPower', 'build/top.pwr'), pwr);
  // its process in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  assert.ok((await procLabels(page)).some((p) => p.label === 'Gerar Relatório de Consumo (Texto)' && !p.disabled));
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
});

// Back-annotate Pin Locations in the Silinx toolchain (#118): blinky without a board, its UCF without the
// LOCs of four LEDs and a switch; the pads the placer chose are added to the UCF (after the preview);
// built again, nothing more to add (the pads of the two placements at Normal, #651; #938). The pads are the ones the
// placer chose in this run, read from its build/top_pins.ucf: a change of the placer moves them (#1771)
const BA_UCF = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../examples/blinky-fpga/constraints/top.ucf'), 'utf8')
  .split('\n').map((l) => (/"(led<[4-7]>|sw<3>)"/.test(l) ? l.replace(/LOC = "\w+" \| /, '') : l)).join('\n');
const BA_NETS = ['led<4>', 'led<5>', 'led<6>', 'led<7>', 'sw<3>'];
const BA_TAKEN = new Set([...BA_UCF.matchAll(/LOC = "(\w+)"/g)].map((m) => m[1]));
// the placer's pads of the five (packages/silinx-fpga/src/ucf.js pinsUcf: the names padded to a column), in the dialog's order: five
// different pads, none of them one the UCF gives
const baPins = (pinsUcf) => {
  const pads = BA_NETS.map((n) => pinsUcf.match(new RegExp(`NET "${n.replace(/[<>]/g, '\\$&')}"\\s+LOC = "(\\w+)"`))?.[1]);
  assert.ok(pads.every(Boolean), `the five in build/top_pins.ucf: ${pads}`);
  assert.equal(new Set(pads).size, 5);
  assert.deepEqual(pads.filter((p) => BA_TAKEN.has(p)), []);
  return BA_NETS.map((n, k) => `NET "${n}" LOC = "${pads[k]}";`);
};
uiTest('open mode: Back-annotate Pin Locations writes the pins the placer chose into the UCF; Portuguese', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OpenPins', template: 'blinky-fpga', board: null, files: { 'xc3s250e/constraints/top.ucf': BA_UCF } });
  await page.openProject('OpenPins');
  await reloadToolchain(page);
  await page.setView('impl');
  const proc = (await procLabels(page)).find((p) => p.label === 'Back-annotate Pin Locations');
  assert.deepEqual(proc, { label: 'Back-annotate Pin Locations', disabled: false, title: '' });
  await page.treeRow('#procs', 'Back-annotate Pin Locations', { dbl: true, exact: true });
  await page.waitDialog('Back-annotate Pin Locations', { timeout: 120000 });
  const msg = () => page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent);
  const pinsUcf = await readWs(env, 'OpenPins', 'build/top_pins.ucf');
  const BA_PINS = baPins(pinsUcf);
  const text = await page.consoleText();
  // (a dialog that disagrees with the run's pin file: both and the run's log in the failure, #1822)
  const dialog = await msg();
  assert.equal(dialog, `Add the 5 pin location(s) chosen by the tools to xc3s250e/constraints/top.ucf?\n\n${BA_PINS.join('\n')}`,
    `the dialog:\n${dialog}\nbuild/top_pins.ucf:\n${pinsUcf}\nthe run:\n${text.slice(text.lastIndexOf('Started : "Back-annotate Pin Locations"'))}`);
  assert.match(text, /=== SILINX STEP pin2ucf ===/);
  assert.match(text, /Pin locations of 27 port bit\(s\), 5 of them chosen by the placer \(no LOC in the constraints\): build\/top_pins\.ucf/);
  assert.deepEqual(text.split('\n').filter((l) => /warning/i.test(l)),
    ['WARNING:ConstraintSystem - "xc3s250e/constraints/top.ucf" Line 34: 5 port bit(s) of \'top\' have no LOC: sw<3>, led<4>, led<5>, led<6>, led<7>',
      'WARNING: 5 port bit(s) have no LOC constraint (sw<3>, led<4>, led<5>, led<6>, led<7>): Silinx assigns free I/O pins automatically - do NOT program real hardware with this bitstream',
      'Process "Back-annotate Pin Locations" completed successfully with 2 warning(s)']);
  // the constraints' warning: the process's own (after its Started line), counted with the others,
  // in the Warnings tab once; the process's icon a warning (#129)
  const run = text.slice(text.lastIndexOf('Started : "Back-annotate Pin Locations"'));
  assert.match(run, /^Started : "Back-annotate Pin Locations"\.\n+WARNING:ConstraintSystem - "xc3s250e\/constraints\/top\.ucf" Line 34: 5 port bit\(s\) of 'top' have no LOC/);
  assert.equal(await page.eval(() => document.querySelectorAll('#console-warnings .diag').length), 2);
  assert.equal(await page.eval(() => document.getElementById('warn-count').textContent), '(2)');
  assert.equal(await page.eval(() => window.SilinxApp.S.status.pin2ucf), 'warn');
  // Portuguese
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.eval(TEXTS);
  await setLang('en'); const en = await page.eval(() => window.__uiTexts(document.querySelector('.dlg-overlay')));
  await setLang('pt'); const pt = await page.eval(() => window.__uiTexts(document.querySelector('.dlg-overlay')));
  assert.deepEqual(untranslated(en, pt), []);
  assert.equal(await msg(), `Adicionar a xc3s250e/constraints/top.ucf as 5 localizações de pinos escolhidas pelas ferramentas?\n\n${BA_PINS.join('\n')}`);
  await setLang('en');
  await page.dialogButton('Yes');
  await page.waitConsole(/Back-annotated 5 pin location\(s\) into xc3s250e\/constraints\/top\.ucf\./);
  const ucf = await env.server.api('GET', '/api/projects/OpenPins/file?path=xc3s250e%2Fconstraints%2Ftop.ucf');
  assert.equal(ucf, `${BA_UCF.replace(/\s*$/, '\n')}\n# Back-annotated pin locations (Silinx toolchain, ${new Date().toISOString().slice(0, 10)})\n${BA_PINS.join('\n')}\n`);
  // again: built from the back-annotated UCF (no warning about pins), nothing more to add
  await page.treeRow('#procs', 'Back-annotate Pin Locations', { dbl: true, exact: true });
  await page.waitConsole(/every port already has a LOC in the UCF \(nothing to add\)\./, { timeout: 120000 });
  const again = (await page.consoleText()).split('Back-annotated 5 pin location(s)').pop();
  assert.match(again, /Process "Back-annotate Pin Locations" completed successfully\n/);
  assert.deepEqual(again.split('\n').filter((l) => /warning/i.test(l)), []);
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false);
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
}, { timeout: 240000 });

// the constraints' warnings found before a run (Check Constraints): the process's own, counted in its
// "completed successfully with N warning(s)", its icon a warning; a run without Translate: on
// Synthesize's icon (#129)
uiTest('open mode: Synthesize counts the constraints\' warnings printed before it runs (#129)', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OpenUcfWarn', template: 'blinky-fpga', board: null, files: { 'xc3s250e/constraints/top.ucf': BA_UCF } });
  await page.openProject('OpenUcfWarn');
  await reloadToolchain(page);
  await page.setView('impl');
  await page.treeRow('#procs', 'Synthesize - Yosys', { dbl: true, exact: true });
  await page.waitConsole(DONE('Synthesize - Yosys'), { timeout: 120000 });
  const text = await page.consoleText();
  const run = text.slice(text.lastIndexOf('Started : "Synthesize - Yosys"'));
  assert.deepEqual(run.split('\n').filter((l) => /warning/i.test(l)),
    ['WARNING:ConstraintSystem - "xc3s250e/constraints/top.ucf" Line 34: 5 port bit(s) of \'top\' have no LOC: sw<3>, led<4>, led<5>, led<6>, led<7>',
      'WARNING: 5 port bit(s) have no LOC constraint (sw<3>, led<4>, led<5>, led<6>, led<7>): Silinx assigns free I/O pins automatically - do NOT program real hardware with this bitstream',
      'Process "Synthesize - Yosys" completed successfully with 2 warning(s)']);
  assert.equal(text.split('\n').filter((l) => /warning/i.test(l)).length, 3, 'printed once');
  assert.equal(await page.eval(() => window.SilinxApp.S.status.synth), 'warn');
  assert.equal(await page.eval(() => document.querySelectorAll('#console-warnings .diag').length), 2);
  assert.equal(await page.eval(() => document.getElementById('warn-count').textContent), '(2)');
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
}, { timeout: 180000 });

// View Technology Schematic in the Silinx toolchain (#119): the netlist of its synthesis (Synthesize runs
// first), drawn by Silinx's schematic engine: blocks by instance, primitives inside, a LUT's function;
// the names as the netlist writes them, like ISE's (IBUF, LUT4, dbL; #131)
const TECH = '.doc:not([hidden])';
const techView = (page) => page.eval(() => {
  const ed = window.Silinx.active?.viewer;
  // (the hierarchy's buttons in the schematic's toolbar, no bar above it: #2667)
  return ed ? { id: window.Silinx.active.id, title: window.Silinx.active.title, bar: !!document.querySelector('.doc:not([hidden]) .rtl-crumbs'),
    nav: [...document.querySelectorAll('.doc:not([hidden]) .se-toolbar .rtl-nav')].filter((b) => !b.hidden).map((b) => `${b.textContent}${b.disabled ? ' (off)' : ''}`),
    syms: ed.getDoc().symbols.map((x) => ({ id: x.id, type: x.type, name: x.name, module: x.params?.module || null, generics: x.params?.generics || null })) } : null;
});
// the Technology Schematic of `top` open (Synthesize runs first: seconds, minutes on a slow machine);
// a timeout says what the app was doing (#238): its dialogs, the process running, the console's end
async function waitTech(page, top) {
  try {
    await page.waitFor((t) => window.Silinx.active?.id === `tech:${t}` && window.Silinx.active.viewer?.getDoc().symbols.length > 10, [top], { what: 'technology schematic', timeout: 180000 });
  } catch (e) {
    const st = await page.eval(() => {
      const S = window.SilinxApp.S;
      return { active: S.active?.id || null, busy: !!S.busy, job: S.currentJob || null, status: S.status, top: S.project?.top, selected: S.sel || null,
        dialogs: [...document.querySelectorAll('.dlg-overlay')].map((d) => d.innerText.replace(/\s+/g, ' ').slice(0, 300)) };
    }).catch((x) => `(${x.message})`);
    throw new Error(`${e.message}\n--- the app: ${JSON.stringify(st)}\n--- console:\n${(await page.consoleText().catch(() => '')).split('\n').slice(-25).join('\n')}`);
  }
}
// push into the instance `inside` (its block, symbol `id`, double-clicked): Up is on once its drawing is shown, not
// before (#346: a click meanwhile went to the drawing left, its properties then replaced; #2667: in the toolbar)
async function pushInto(page, id, inside) {
  await page.eval(() => {
    const up = document.querySelector('.doc:not([hidden]) .se-toolbar .rtl-nav[data-nav="up"]'), ed = window.Silinx.active.viewer;
    window.__ups = [];
    window.__upObs?.disconnect();
    window.__upObs = new MutationObserver(() => window.__ups.push({ up: !up.disabled, modules: ed.getDoc().symbols.map((x) => x.params?.module) }));
    window.__upObs.observe(up, { attributes: true, attributeFilter: ['disabled'] });
  });
  await page.dblclick(`.doc:not([hidden]) .se-svg [data-kind=sym][data-id="${id}"]`);
  await page.waitFor(() => !document.querySelector('.doc:not([hidden]) .se-toolbar .rtl-nav[data-nav="up"]').disabled, [], { what: `inside ${inside}`, timeout: 60000 });
  const seen = await page.eval(() => { window.__upObs.disconnect(); return window.__ups; });
  // Up turned on: the drawing then shown is the instance's (no block of that name in it, its primitives)
  assert.ok(seen.length > 0);
  for (const c of seen) assert.ok(!c.up || (!c.modules.includes(inside) && c.modules.length > 5), `Up on over the drawing of ${c.modules.join(' ')}`);
}
async function checkTechSchematic(page, { top, blocks, message, inside }) {
  await page.treeRow('#procs', 'View Technology Schematic', { dbl: true, exact: true });
  await waitTech(page, top);
  const log = await page.consoleText();
  assert.match(log, /Process "Synthesize - Yosys" completed successfully(?! with)/);
  assert.ok(log.includes(message), log.slice(-1500));
  let v = await techView(page);
  assert.equal(v.title, `${top} (Technology)`);
  assert.deepEqual([v.bar, v.nav], [false, ['⬆ Up (off)', '⬇ Push into (off)']]);
  assert.equal(await page.eval(() => window.Silinx.status.tech), 'ok');
  const onTop = v;
  const mods = new Set(v.syms.map((x) => x.module));
  for (const m of ['IBUF', 'OBUF', 'BUFG', ...blocks]) assert.ok(mods.has(m), `${m} on the top level: ${[...mods].join(' ')}`);
  // the instances by their names (block of an instance: the instance's name and module)
  for (const b of blocks) assert.ok(v.syms.some((x) => x.name === b && x.module === b), `instance ${b}: ${v.syms.map((x) => x.name).join(' ')}`);
  // push into an instance: its LUTs, flip-flops, carry chain
  const blk = v.syms.find((x) => x.module === inside);
  await pushInto(page, blk.id, inside);
  v = await techView(page);
  assert.equal(v.nav[0], '⬆ Up', 'Up on inside the instance');
  const types = new Set(v.syms.map((x) => x.module));
  for (const t of ['FDRE', 'MUXCY', 'XORCY']) assert.ok(types.has(t), `${t} in ${inside}: ${[...types].join(' ')}`);
  // a LUT: its function from its INIT (a plain section of its properties, #4764)
  const lut = v.syms.find((x) => x.module === 'LUT4');
  assert.match(lut.name, /^LUT4_\d+$/);
  await page.click(`${TECH} .se-svg [data-kind=sym][data-id="${lut.id}"]`);
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .se-lutfn'), [], { what: 'LUT function' });
  assert.deepEqual(await page.eval(() => { const s = document.querySelector('.doc:not([hidden]) .se-lutfn'); return [s.tagName, s.querySelector('.se-sec-title').textContent]; }), ['DIV', 'LUT function (INIT)']);
  const fn = await page.eval(async (init) => (await import('/core/fpga/techview.js')).lutFunction(init, 4), lut.generics.INIT);
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .se-lut-eq').textContent), fn.equation);
  assert.match(fn.equation, /^O = /);
  assert.equal(await page.eval(() => document.querySelectorAll('.doc:not([hidden]) .se-lut-tt tr').length), 17);
  return { top: onTop, inside: v };
}

uiTest('open mode: View Technology Schematic of blinky and pong without ISE: the Silinx toolchain\'s netlist by instance, a LUT\'s function; Portuguese', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OpenTech', template: 'blinky-fpga' });
  await page.openProject('OpenTech');
  await reloadToolchain(page);
  await page.setView('impl');
  assert.deepEqual((await procLabels(page)).find((p) => p.label === 'View Technology Schematic'), { label: 'View Technology Schematic', disabled: false, title: '' });
  await checkTechSchematic(page, { top: 'top', blocks: ['u_pre', 'u_speed', 'u_knight', 'u_count', 'u_display'], inside: 'u_pre',
    message: "Technology Schematic of 'top': the netlist of the Silinx toolchain's synthesis (build/open/top.json), 382 cells in 5 block(s): u_display (61), u_knight (52), u_speed (86), u_count (84), u_pre (68)." });
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /warning|error/i.test(l)), []);
  // Portuguese: the view's bar, its tab and the LUT's function have no untranslated text (the netlist's names apart)
  await page.eval(TEXTS);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const texts = () => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .se-toolbar .rtl-nav, .doc:not([hidden]) .se-lutfn, #doc-tabs .tab.active')].flatMap((e) => window.__uiTexts(e)));
  await setLang('en'); const en = await texts();
  await setLang('pt'); const pt = await texts();
  assert.deepEqual(untranslated(en, pt, [/^\w+ : \w+$/, /^\w+$/]), []);
  assert.ok(pt.includes('⬆ Subir') && pt.includes('⬇ Entrar'), pt.join(' | '));
  assert.ok(pt.includes('Função do LUT (INIT)'), pt.join(' | '));
  await setLang('en');
  // pong: the instances of the design, and the logic of its top module by signal (blocks *_logic)
  await makeProject(env, { name: 'OpenTechPong', template: 'pong-fpga' });
  await page.openProject('OpenTechPong');
  await page.setView('impl');
  const pong = await checkTechSchematic(page, { top: 'pong', blocks: ['display', 'dbL', 'dbR', 'db1', 'db2', 'timer_logic'], inside: 'dbL',
    message: "Technology Schematic of 'pong': the netlist of the Silinx toolchain's synthesis (build/open/pong.json), 1068 cells in 21 block(s): " });
  // the cells and nets as the netlist writes them (#131): pong's lockL and pressL (Verilog names), not lockl, pressl
  assert.ok(pong.top.syms.some((x) => x.name === 'lockL_logic' && x.module === 'lockL_logic'), pong.top.syms.map((x) => x.name).join(' '));
  // (with Yosys 0.71 pressL's flip-flop is a cell pressL_FDRE of the top module, as pressR's; with 0.70 in its block pressL_logic, #5634)
  assert.ok(pong.top.syms.some((x) => x.name === 'pressL_FDRE'), pong.top.syms.map((x) => x.name).join(' '));
  assert.deepEqual(pong.top.syms.filter((x) => /^(ibuf|obuf|bufg|fdre|lut\d)$/.test(x.module || '')), [], 'the primitives in upper case');
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
}, { timeout: 400000 });

// The read-only schematic views in Portuguese (#130): the RTL and Technology Schematics' bar, symbol
// palette (hidden in these views: its category options and symbol tooltips), the properties of one
// object of each kind (nothing selected, every symbol type, an I/O marker, a wire, a net name), all
// objects selected, the status bar and the Check panel: no English text left (names apart)
async function viewerTexts(page) {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const both = async () => {
    await setLang('en'); const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden])')));
    await setLang('pt'); const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden])')));
    await setLang('en');
    return { en, pt };
  };
  // where to click one object of each kind (a wire: the middle of its line)
  const targets = await page.eval(() => {
    const d = window.Silinx.active.viewer.getDoc();
    const out = [], seen = new Set();
    for (const g of document.querySelectorAll('.doc:not([hidden]) .se-svg [data-kind]')) {
      const kind = g.dataset.kind === 'sym' ? `sym:${d.symbols.find((s) => s.id === g.dataset.id)?.type}` : g.dataset.kind;
      if (seen.has(kind)) continue;
      const pl = g.querySelector('polyline');
      let x, y;
      if (pl) { const q = pl.getPointAtLength(pl.getTotalLength() / 2), m = pl.getScreenCTM(); x = q.x * m.a + q.y * m.c + m.e; y = q.x * m.b + q.y * m.d + m.f; } else { const b = g.getBoundingClientRect(); x = b.left + b.width / 2; y = b.top + b.height / 2; }
      if (document.elementFromPoint(x, y)?.closest('[data-kind]') !== g) continue;
      seen.add(kind); out.push({ kind, x, y });
    }
    return out;
  });
  const runs = [await both()];
  const kinds = [];
  for (const t of targets) {
    await page.click({ x: t.x, y: t.y });
    kinds.push(t.kind);
    runs.push(await both());
  }
  // all objects selected (Ctrl+A)
  await page.click('.doc:not([hidden]) .se-toolbar [data-act=fit]');
  await page.key('a', { modifiers: 2 });
  await page.waitFor(() => / objects selected$/.test(document.querySelector('.doc:not([hidden]) .se-ptitle')?.textContent || ''), [], { what: 'all selected' });
  runs.push(await both());
  return { kinds, untranslated: [...new Set(runs.flatMap((r) => untranslated(r.en, r.pt, [/^\w+ : \w+$/, /^Flip-Flops$/, /^@Buffer$/])))], pt: new Set(runs.flatMap((r) => r.pt)), en: new Set(runs.flatMap((r) => r.en)) };
}

uiTest('RTL and Technology Schematic in Portuguese: the palette, its tooltips, the properties, the status bar are translated (#130)', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'ViewPt', template: 'blinky-fpga' });
  await page.openProject('ViewPt');
  await reloadToolchain(page);
  await page.eval(TEXTS);
  // RTL Schematic of blinky's top
  await page.treeRow('#hier', 'top');
  await page.treeRow('#procs', 'View RTL Schematic', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.id === 'rtl:top' && document.querySelectorAll('.doc:not([hidden]) .se-svg [data-kind=sym]').length >= 5, [], { what: 'RTL schematic' });
  const rtl = await viewerTexts(page);
  // (the constant: the display's decimal points, #983; the HDL block first: the inputs read through btnOn / swOn, #3710) (a junction dot an object of its own, #3806: clicked, its properties translated too, #3818)
  assert.deepEqual(rtl.kinds, ['wire', 'junction', 'sym:hdlblock', 'sym:module', 'sym:slice', 'sym:constant', 'sym:and2b1', 'port', 'label']);
  assert.deepEqual(rtl.untranslated, []);
  for (const s of ['Propriedades', '<--Todos os Símbolos-->', '@Inversor', '@Porta AND de 2, 3 ou 4 entradas, as entradas e as entradas invertidas nas suas propriedades (bit a bit quando Largura > 1)', 'Fio · rede clk', "Rede 'clk', 1 bit",
    'Módulo prescaler', 'Parâmetros', 'vazio = valor por omissão do módulo', 'Pinos (3)', 'Índice do MSB', 'Marcador de E/S', 'Bidirecional', 'Nome de Rede',
    'um por linha: nome[largura] (acrescente "clock" para um pino de relógio)', 'nome[largura]'])
    assert.ok(rtl.pt.has(s), `${s}: ${[...rtl.pt].join(' | ')}`);
  // texts starting with a number (which the language check takes for numbers) are translated too
  assert.ok([...rtl.pt].some((s) => /^\d+ objetos selecionados$/.test(s)), [...rtl.pt].join(' | '));
  // Technology Schematic of the same design (the Silinx toolchain's synthesis)
  await page.setView('impl');
  await page.treeRow('#procs', 'View Technology Schematic', { dbl: true, exact: true });
  await waitTech(page, 'top');
  const tech = await viewerTexts(page);
  assert.deepEqual(tech.kinds, ['wire', 'junction', 'sym:module', 'sym:constant', 'sym:slice', 'sym:busjoin', 'port', 'label']);
  assert.deepEqual(tech.untranslated, []);
  for (const s of ['Propriedades', '⬆ Subir', 'Larguras das entradas (MSB primeiro)', 'Função do LUT (INIT)'])
    assert.ok(tech.pt.has(s), `${s}: ${[...tech.pt].join(' | ')}`);
  // (the first LUT clicked, its kind as the synthesis makes it: a LUT3, then a LUT2 with blinky's 22-bit debouncers, #3922)
  for (const re of [/^Módulo LUT[1-6]$/, /^Pinos \(\d+\)$/]) assert.ok([...tech.pt].some((s) => re.test(s)), `${re}: ${[...tech.pt].join(' | ')}`);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /warning|error/i.test(l)), []);
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
}, { timeout: 300000 });

// a Simulate Post-… Model of the test bench with no model yet: its offer accepted ("Generate and Simulate", #490), the
// model generated, then ISim ready on it
const simulateNewModel = async (page, proc, title) => {
  await page.treeRow('#procs', proc, { dbl: true, exact: true });
  await page.waitDialog(proc);
  await page.dialogButton('Generate and Simulate');
  await page.waitNoDialog();
  await page.waitFor((t) => window.Silinx.active?.title === t && window.Silinx.active.view && !window.Silinx.active.view.state.running, [title], { timeout: 300000, what: `ISim ready on ${title}` });
};
// #121: the Post-Translate and Post-Map Simulation Models in the Silinx toolchain: the Simulate processes enabled (in
// Portuguese too), each offers to generate its model (#490; Implement has no Generate … Simulation Model, #1265), which
// it does (the console's lines, no warning), and the test bench passes on the post-map netlist
uiTest('#121 open mode: Simulate Post-Translate / Post-Map Model of blinky generate their models: the test bench passes on the packed design', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OpenPostMap', template: 'blinky-fpga' });
  await page.openProject('OpenPostMap');
  await reloadToolchain(page);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  // the processes, enabled, in both languages
  const enabled = async (labels) => { const procs = await procLabels(page); for (const l of labels) { const p = procs.find((x) => x.label === l); assert.ok(p && !p.disabled && !p.title, `${l}: ${JSON.stringify(p)}`); } };
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_top');
  await enabled(['Simulate Post-Translate Model', 'Simulate Post-Map Model']);
  await setLang('pt');
  await enabled(['Simular Modelo Pós-Translate', 'Simular Modelo Pós-Map']);
  await setLang('en');
  const before = (await page.consoleText()).length;
  await simulateNewModel(page, 'Simulate Post-Translate Model', 'SSim (tb_top, Post-Translate)');
  await page.waitConsole(/Post-Translate simulation model: /, { timeout: 30000 });
  await simulateNewModel(page, 'Simulate Post-Map Model', 'SSim (tb_top, Post-Map)');
  await page.waitConsole(/Post-Map simulation model: /, { timeout: 30000 });
  const text = (await page.consoleText()).slice(before);
  assert.match(text, /Process "Generate Post-Translate Simulation Model" completed successfully(?! with)/, text.slice(-3000));
  assert.match(text, /Process "Generate Post-Map Simulation Model" completed successfully(?! with)/, text.slice(-3000));
  assert.match(text, /^Post-Translate Simulation Model: build\/netgen\/translate\/top_translate\.vhd \(VHDL, SIMPRIM primitives\) and build\/netgen\/translate\/top_translate\.v \(Verilog\), \d+ primitives$/m);
  assert.match(text, /^Post-Map Simulation Model: build\/netgen\/map\/top_map\.vhd \(VHDL, SIMPRIM primitives\) and build\/netgen\/map\/top_map\.v \(Verilog\), \d+ primitives$/m);
  assert.match(text, /Post-Map simulation model: build\/netgen\/map\/top_map\.vhd \(simulate it in the Simulation view\)\./);
  // (nextpnr's packing, #2530: the design placed and routed for it, the test bench's design and the board's)
  assert.deepEqual(text.split('\n').filter((l) => /^Placing and routing/.test(l)), ['Placing and routing the design synthesized with the test bench\'s generics (nextpnr packs at Place & Route), for its Post-Map model.',
    'Placing and routing the design with its own generics (nextpnr packs at Place & Route), for its Post-Map model.']);
  assert.deepEqual(text.split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
  // the test bench on the Post-Map model
  for (let k = 0; ; k++) {
    await page.fill('.doc:not([hidden]) .isim-cmdline input', 'run all');
    await page.key('Enter');
    try { await page.waitFor(() => window.Silinx.active.view.state.running || /Simulation finished OK/.test(Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n')), [], { what: 'run all started', timeout: 5000 }); break; } catch (e) { if (k >= 3) throw e; }
  }
  const out = await page.waitFor(() => { const t = Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n'); return /^isim:/.test(window.Silinx.active?.id || '') && /Simulation finished OK|ERROR/.test(t) ? t : null; }, [], { timeout: 120000, what: 'the simulation of the model' });
  assert.match(out, /Simulation finished OK/);
  assert.doesNotMatch(out, /ERROR/);
  assert.equal(await page.eval(() => window.Silinx.active.title), 'SSim (tb_top, Post-Map)');
  assert.match(await page.consoleText(), /with the post-map netlist of 'top'/);
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
}, { timeout: 420000 });

// #122: the Post-Place & Route Simulation Model in the Silinx toolchain: Simulate Post-Place & Route Model enabled (in
// Portuguese too) offers to generate it (#490; Implement has no Generate … Simulation Model, #1265), which writes the
// model and its SDF; it runs with the SDF's delays (the console says so) and the test bench passes, with no timing
// violation
uiTest('#122 open mode: Simulate Post-Place & Route Model of blinky generates its model, then runs it with its SDF', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OpenPostPar', template: 'blinky-fpga' });
  await page.openProject('OpenPostPar');
  await reloadToolchain(page);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const enabled = async (label) => { const p = (await procLabels(page)).find((x) => x.label === label); assert.ok(p && !p.disabled && !p.title, `${label}: ${JSON.stringify(p)}`); };
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_top');
  await enabled('Simulate Post-Place & Route Model');
  await setLang('pt');
  await enabled('Simular Modelo Pós-Place & Route');
  await setLang('en');
  const before = (await page.consoleText()).length;
  await simulateNewModel(page, 'Simulate Post-Place & Route Model', 'SSim (tb_top, Post-Place & Route)');
  await page.waitConsole(/Post-Place & Route simulation model: /, { timeout: 30000 });
  const text = (await page.consoleText()).slice(before);
  assert.match(text, /Process "Generate Post-Place & Route Simulation Model" completed successfully(?! with)/, text.slice(-3000));
  assert.match(text, /^Post-Place & Route Simulation Model: build\/netgen\/par\/top_timesim\.vhd \(VHDL, SIMPRIM primitives\), build\/netgen\/par\/top_timesim\.v \(Verilog\) and build\/netgen\/par\/top_timesim\.sdf \(SDF, the static timing's delays\), \d+ primitives, minimum period [\d.]+ ns$/m);
  assert.deepEqual(text.split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
  assert.match(await readWs(env, 'OpenPostPar', 'build/netgen/par/top_timesim.sdf'), /^\(DELAYFILE\n\(SDFVERSION "3\.0"\)\n\(DESIGN "top"\)/);
  // the test bench on the model, with the SDF
  assert.match(await page.consoleText(), /^Timing: build\/netgen\/par\/top_timesim\.sdf \(\d+ instances with their delays\)\.$/m);
  for (let k = 0; ; k++) {
    await page.fill('.doc:not([hidden]) .isim-cmdline input', 'run all');
    await page.key('Enter');
    try { await page.waitFor(() => window.Silinx.active.view.state.running || /Simulation finished OK/.test(Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n')), [], { what: 'run all started', timeout: 5000 }); break; } catch (e) { if (k >= 3) throw e; }
  }
  const out = await page.waitFor(() => { const t = Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n'); return /^isim:/.test(window.Silinx.active?.id || '') && /Simulation finished OK|ERROR|Error/.test(t) ? t : null; }, [], { timeout: 180000, what: 'the simulation of the model' });
  assert.match(out, /Simulation finished OK/);
  assert.doesNotMatch(out, /ERROR|Error|Timing violation/);
  assert.equal(await page.eval(() => window.Silinx.active.title), 'SSim (tb_top, Post-Place & Route)');
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
}, { timeout: 480000 });

// #490: Simulate Post-Synthesis Model with no model yet: a dialog offers to generate it ("Generate and
// Simulate"); Cancel (or Escape) runs nothing; in Portuguese; Enter generates it and the simulation starts
const modelDialog = (page) => page.eval(() => {
  const d = [...document.querySelectorAll('.dlg-overlay')].pop();
  return { title: d.querySelector('.dlg-title span').textContent, text: [...d.querySelectorAll('.msg-text > div')].map((x) => x.textContent), buttons: [...d.querySelectorAll('.dlg-buttons .btn')].map((b) => b.textContent) };
});
uiTest('#490 open mode: Simulate Post-Synthesis Model with no model offers "Generate and Simulate": Cancel runs nothing, the button generates it and the simulation starts', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'GenAndSim', template: 'blinky-fpga' });
  await page.openProject('GenAndSim');
  await reloadToolchain(page);
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_top');
  const ask = async () => {
    await page.treeRow('#procs', 'Simulate Post-Synthesis Model', { dbl: true, exact: true });
    await page.waitDialog('Simulate Post-Synthesis Model');
    return modelDialog(page);
  };
  const before = await page.consoleText();
  assert.deepEqual(await ask(), { title: 'Simulate Post-Synthesis Model', buttons: ['Generate and Simulate', 'Cancel'], text: [
    "There is no post-synthesis simulation model of 'top' yet.",
    'Generate it now with "Generate Post-Synthesis Simulation Model"? When it ends without errors, the simulation starts.'] });
  // Cancel, then Escape: nothing runs (no process, no ISim)
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await ask();
  await page.key('Escape');
  await page.waitNoDialog();
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await page.eval(() => !!window.Silinx.docs.find((d) => /^isim:/.test(d.id)) || !!window.SilinxApp.S.busy), false);
  const after = (await page.consoleText()).slice(before.length);
  assert.doesNotMatch(after, /Started : "(?!(Behavioral )?Check Syntax")|Generate Post-Synthesis|WARNING|ERROR/, after);
  // in Portuguese
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('pt');
  await page.treeRow('#procs', 'Simular Modelo Pós-Síntese', { dbl: true, exact: true });
  await page.waitDialog('Simular Modelo Pós-Síntese');
  assert.deepEqual(await modelDialog(page), { title: 'Simular Modelo Pós-Síntese', buttons: ['Gerar e Simular', 'Cancelar'], text: [
    "Ainda não há modelo de simulação pós-síntese de 'top'.",
    'Gerá-lo agora com "Gerar Modelo de Simulação Pós-Síntese"? Quando terminar sem erros, a simulação começa.'] });
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
  await setLang('en');
  // Enter: the primary button, Generate and Simulate: the model is generated, then the simulation starts
  const start = (await page.consoleText()).length;
  await ask();
  await page.key('Enter');
  await page.waitNoDialog();
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { timeout: 180000, what: 'ISim ready' });
  const log = (await page.consoleText()).slice(start);
  const lines = log.split('\n').map((l) => l.trim()).filter(Boolean);
  // the process ran once, ended without errors, then the simulation of the model started
  const at = (re) => { const i = lines.findIndex((l) => re.test(l)); assert.ok(i >= 0, `${re}\n${log.slice(-3000)}`); return i; };
  const order = [/^Started : "Generate Post-Synthesis Simulation Model"\.$/, /^Process "Generate Post-Synthesis Simulation Model" completed successfully$/,
    /^Post-Synthesis simulation model: build\/netgen\/synthesis\/top_synthesis\.vhd \(simulate it in the Simulation view\)\.$/,
    /^Started : "Simulate Post-Synthesis Model"\.$/, /^Building simulation model for top 'tb_top' with the post-synthesis netlist of 'top'\.\.\.$/].map(at);
  assert.deepEqual([...order].sort((a, b) => a - b), order, log);
  assert.equal(lines.filter((l) => /^Started : "Generate Post-Synthesis Simulation Model"/.test(l)).length, 1);
  // (#120: synthesized with the test bench's generics)
  assert.match(log, /Synthesizing 'top' with the generics the test bench 'tb_top' gives: div = 2, debounce = 2/);
  // no warning (the netlist's library cells are not the model's: #493)
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/i.test(l)), []);
  assert.equal(await page.eval(() => window.Silinx.active.title), 'SSim (tb_top, Post-Synthesis)');
  // the test bench passes on the generated netlist
  for (let k = 0; ; k++) {
    await page.fill('.doc:not([hidden]) .isim-cmdline input', 'run all');
    await page.key('Enter');
    try { await page.waitFor(() => window.Silinx.active.view.state.running || /Simulation finished OK/.test(Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n')), [], { what: 'run all started', timeout: 5000 }); break; } catch (e) { if (k >= 3) throw e; }
  }
  const out = await page.waitFor(() => { const t = Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n'); return /Simulation finished OK|ERROR/.test(t) ? t : null; }, [], { timeout: 120000, what: 'the simulation of the model' });
  assert.match(out, /Simulation finished OK/);
  assert.doesNotMatch(out, /ERROR/);
  // the model now exists: no dialog the next time
  await page.treeRow('#procs', 'Simulate Post-Synthesis Model', { dbl: true, exact: true });
  await page.waitConsole(/Started : "Simulate Post-Synthesis Model"\.[\s\S]*Started : "Simulate Post-Synthesis Model"\./, { timeout: 30000 });
  assert.equal(await page.dialogCount(), 0);
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
}, { timeout: 300000 });

// #878: the Board Emulator's Model menu (a model not generated asked "Generate and Emulate"; cancelled, the RTL stayed):
// Try it has no model menu, its models are its Processes' Try it rows and Try it Properties' (#8051 phase 6:
// test/ui/system-emu-models.test.js "#5612 an FPGA node emulated on its models …", its model made first with no question)

// #490, #561, #695 #698: the Board Emulator on a single device's netlist models (Post-Synthesis made once and run, the
// vga example's picture from its Post-Synthesis model, Post-Map on the event-driven engine): a single
// device's in Try it now (#8118): test/ui/try-own-models.test.js; a bench FPGA's test/ui/system-emu-models.test.js

// #280: Implement Design does not synthesize again while the synthesis is up to date (the design sources,
// the top, the device the same): a change of the pins only starts at Translate, from the saved netlist, the
// Design Summary still says what the synthesis made; reopened, the same; a change of an HDL file, the
// synthesis runs; Synthesize itself always runs
uiTest('#280 open mode: Generate Programming File after a change of the pins only does not synthesize again; after a change of the HDL it does', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OpenAgain', template: 'blinky-fpga' });
  await page.openProject('OpenAgain');
  await reloadToolchain(page);
  // a process run: its part of the console (from where the console was before); a timeout says what the app was doing
  const run = async (proc) => {
    const before = (await page.consoleText()).length;
    await page.treeRow('#procs', proc, { dbl: true, exact: true });
    await page.waitFor((b, re) => new RegExp(re).test(window.__console().slice(b)), [before, DONE(proc).source], { what: proc, timeout: 120000 }).catch(async (e) => {
      const st = await page.eval(() => { const S = window.SilinxApp.S; return { busy: !!S.busy, job: S.currentJob || null, status: S.status, sel: S.sel, dialogs: [...document.querySelectorAll('.dlg-overlay')].map((d) => d.innerText.slice(0, 300)) }; });
      throw new Error(`${e.message}\n--- the app: ${JSON.stringify(st)}\n--- console:\n${(await page.consoleText()).split('\n').slice(-30).join('\n')}`);
    });
    return (await page.consoleText()).slice(before);
  };
  const file = (p) => env.server.api('GET', `/api/projects/OpenAgain/file?path=${encodeURIComponent(p)}`);
  const synthRuns = (log) => /=== SILINX STEP synth ===|Writing <top> as one flat module for Yosys/.test(log);
  const UPTODATE = 'Process "Synthesize - Yosys" is up to date: its netlist build/open/top.json is used.';
  let log = await run('Generate Programming File');
  assert.match(log, /Process "Generate Programming File" completed successfully(?! with)/, log.slice(-3000));
  assert.ok(synthRuns(log), 'the first run synthesizes');
  const synth1 = (await env.server.api('GET', '/api/projects/OpenAgain/reports')).synthesis;
  assert.ok(synth1?.utilization?.length, JSON.stringify(synth1));
  // the pins of two LEDs swapped: from Translate on
  const ucf = await file('basys2/constraints/top.ucf');
  assert.match(ucf, /NET "led<7>" LOC = "G1"/);
  await env.server.api('PUT', `/api/projects/OpenAgain/file?path=${encodeURIComponent('basys2/constraints/top.ucf')}`, ucf.replace('"P4"', '"XX"').replace('"G1"', '"P4"').replace('"XX"', '"G1"'));
  log = await run('Generate Programming File');
  assert.match(log, /Process "Generate Programming File" completed successfully(?! with)/, log.slice(-3000));
  assert.ok(!synthRuns(log), log.slice(0, 3000));
  assert.ok(log.includes(UPTODATE), log.slice(0, 3000));
  const st = await page.eval(() => window.SilinxApp.S.status);
  for (const id of ['synth', 'translate', 'map', 'par', 'impl', 'bitgen']) assert.equal(st[id], 'ok', id);   // (no warnings, #6289)
  assert.deepEqual((await env.server.api('GET', '/api/projects/OpenAgain/reports')).synthesis, synth1);
  // reopened: still up to date, the processes' status restored once the project is open (#346: restored
  // after it, the Processes panel was drawn again under the double-click on Implement Design, which never started)
  const reopened = await page.eval(async () => { await window.SilinxApp.openProject('OpenAgain'); const S = window.SilinxApp.S; return { synthDone: S.synthDone, status: { ...S.status } }; });
  assert.ok(reopened.synthDone?.fingerprint, JSON.stringify(reopened));
  for (const id of ['synth', 'translate', 'map', 'par', 'impl', 'bitgen']) assert.equal(reopened.status[id], 'ok', `${id}: ${JSON.stringify(reopened.status)}`);
  log = await run('Implement Design');
  assert.ok(!synthRuns(log) && log.includes(UPTODATE), log.slice(0, 3000));
  // Synthesize itself runs it
  log = await run('Synthesize - Yosys');
  assert.ok(synthRuns(log), log.slice(0, 3000));
  // an HDL file changed (a comment): the synthesis runs
  const v = await file('basys2/src/counter.v');
  await env.server.api('PUT', `/api/projects/OpenAgain/file?path=${encodeURIComponent('basys2/src/counter.v')}`, `${v}// changed\n`);
  log = await run('Implement Design');
  assert.ok(synthRuns(log) && !log.includes(UPTODATE), log.slice(0, 3000));
  assert.match(log, /Process "Implement Design" completed successfully(?! with)/);
}, { timeout: 300000 });

// #282, #2470: the Optimization with the Silinx toolchain: Fast (every project before it: Speed, Normal) synthesizes once,
// Speed (Speed, High) tries the mappings for speed; Process Properties (Implement's) says so, in English and in Portuguese
uiTest('#282 #2470 open mode: Optimization Fast (an example\'s) synthesizes once, Speed tries the mappings for speed; Process Properties says so; Portuguese', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  // (vga: over 100 slices, eight placements at High, about blinky's size before its debouncers counted ticks in 2 bits
  // (#4377): blinky, 91 slices now, is a small design's 32, NEXTPNR_TRIES.highSmall; pong's eight took CI over 2 minutes)
  await makeProject(env, { name: 'OpenEffort', template: 'vga-fpga' });
  await page.openProject('OpenEffort');
  await reloadToolchain(page);
  const run = async (proc) => {
    const before = (await page.consoleText()).length;
    await page.treeRow('#procs', proc, { dbl: true, exact: true });
    await page.waitFor((b, re) => new RegExp(re).test(window.__console().slice(b)), [before, DONE(proc).source], { what: proc, timeout: 120000 });
    return (await page.consoleText()).slice(before);
  };
  const FAST = 'Optimization Fast: one mapping, none of the mappings for speed but for a design limited by its logic depth; one placement, no register replication.';
  const HIGH = 'Optimization Effort High: the mappings for speed tried too, the fastest kept.';
  let log = await run('Synthesize - Yosys');
  assert.match(log, /Process "Synthesize - Yosys" completed successfully(?! with)/, log.slice(-2000));
  assert.ok(log.includes(FAST) && !log.includes(HIGH), log.slice(0, 2000));
  // (Fast: not even a small design's mappings for speed, #652)
  assert.doesNotMatch(log, /a small design \(\d+ LUTs\)/);
  // Process Properties: what each Optimization does
  const props = async (proc = 'Synthesize - Yosys', item = 'Process Properties…') => {
    await page.implementation();
    await page.treeRow('#procs', proc, { right: true, exact: true });
    await page.click('body > .menu-popup .mi', { text: item });
    await page.waitForSelector('.dlg-overlay .effort-hint');
    return page.eval(() => document.querySelector('.dlg-overlay .effort-hint').textContent);
  };
  assert.equal(await props(), 'Fast: one mapping and one placement, the quickest build. Area: the smallest circuit, the mappings for speed tried too. Speed: the fastest circuit, every mapping for speed and several placements tried. ISE gets Speed / Normal, Area / High and Speed / High.');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('pt');
  try {
    assert.equal(await props('Sintetizar - Yosys', 'Propriedades do Processo…'), 'Rápido: um mapeamento e uma colocação, a compilação mais rápida. Área: o circuito mais pequeno, experimentando também os mapeamentos para velocidade. Velocidade: o circuito mais rápido, experimentando todos os mapeamentos para velocidade e várias colocações. O ISE recebe Speed / Normal, Area / High e Speed / High.');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await setLang('en'); }
  // Speed: the mappings for speed
  await props();
  await page.eval(() => { const s = document.querySelectorAll('.dlg-overlay select')[0]; s.value = 'speed'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(async () => { const i = (await (await fetch('/api/projects/OpenEffort')).json()).impl; return i.optLevel === 2 && i.optMode === 'Speed'; }, [], { what: 'Speed saved' });
  log = await run('Synthesize - Yosys');
  assert.ok(log.includes(HIGH) && !log.includes(FAST), log.slice(0, 2000));
  // the effort is an input of the synthesis (#280): Implement Design with it the same, up to date; back to
  // Normal, it synthesizes again
  log = await run('Implement Design');
  assert.ok(/Process "Synthesize - Yosys" is up to date/.test(log), log.slice(0, 2000));
  // Place & Route at High by nextpnr, the default engine (#2136, #2196): eight placements, the fastest kept, said
  // (the Silinx engine's three at High, #651: test/fpga-place-route.test.js)
  assert.match(log, /Placement 8 of 8 \(seed 8\): \d+\.\d{3} ns, \d+ slices/);
  assert.match(log, /Kept the fastest of 8 placements: seed [1-8], \d+\.\d{3} ns\./);
  await props();
  await page.eval(() => { const s = document.querySelectorAll('.dlg-overlay select')[0]; s.value = 'fast'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(async () => (await (await fetch('/api/projects/OpenEffort')).json()).impl.optLevel === 1, [], { what: 'Fast saved' });
  log = await run('Implement Design');
  assert.ok(!/is up to date/.test(log) && log.includes(FAST), log.slice(0, 2000));
}, { timeout: 300000 });

// #2137: nextpnr, the one place and route engine of the Silinx toolchain: Process Properties has no choice of it (in
// Portuguese neither); a project saved with the Silinx engine (#2136's choice) implements with nextpnr, its choice dropped on OK
uiTest('#2137 open mode: no place and route engine to choose; a project saved with the Silinx engine implements with nextpnr; Portuguese', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OpenEngine', template: 'blinky-fpga' });
  const pj = await env.server.api('GET', '/api/projects/OpenEngine');
  await env.server.api('PUT', '/api/projects/OpenEngine', { ...pj, impl: { ...pj.impl, engine: 'silinx' } });
  await page.openProject('OpenEngine');
  await reloadToolchain(page);
  // (the Silinx interface: Implement's task, its Processes panel there)
  if (await page.eval(() => !!document.querySelector('#task-procs-tab:not([hidden])'))) await page.implementation();
  else await page.setView('impl');
  const props = async (proc = 'Implement Design', item = 'Process Properties…') => {
    await page.treeRow('#procs', proc, { right: true, exact: true });
    await page.click('body > .menu-popup .mi', { text: item });
    await page.waitForSelector('.dlg-overlay select');
    return page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > *')].map((e) => e.tagName === 'SELECT' ? [...e.options].map((o) => o.text).join('|') : e.textContent.trim()).filter(Boolean));
  };
  const fields = await props();
  assert.deepEqual(fields.slice(0, 4), ['Optimization:', 'Fast|Area|Speed', 'FPGA Start-Up Clock:', 'JTAG Clock|CCLK|User Clock']);
  assert.ok(!fields.some((f) => /Engine|nextpnr/.test(f)), fields.join('\n'));
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('pt');
  try {
    const pt = await props('Implementar Projeto', 'Propriedades do Processo…');
    assert.deepEqual(pt.slice(0, 2), ['Otimização:', 'Rápido|Área|Velocidade']);
    assert.ok(!pt.some((f) => /Motor|nextpnr/.test(f)), pt.join('\n'));
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await setLang('en'); }
  // the project saved with the Silinx engine: nextpnr places and routes it, with no warning
  const before = (await page.consoleText()).length;
  await page.treeRow('#procs', 'Implement Design', { dbl: true, exact: true });
  await page.waitFor((b) => /Process "Implement Design" (completed successfully|failed)/.test(window.__console().slice(b)), [before], { what: 'Implement Design', timeout: 240000 });
  const log = (await page.consoleText()).slice(before);
  assert.match(log, /Process "Implement Design" completed successfully(?! with)/, log.slice(-3000));
  assert.doesNotMatch(log, /WARNING|ERROR/, log.slice(-3000));
  assert.ok(log.includes('Map: nextpnr packs the design itself, at Place & Route (the nextpnr engine).'), log.slice(0, 3000));
  assert.match(log, /Placed and routed by nextpnr in \d/);
  // OK in Process Properties: the old choice dropped from the project
  await props();
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(async () => !('engine' in (await (await fetch('/api/projects/OpenEngine')).json()).impl), [], { what: 'the engine dropped' });
}, { timeout: 400000 });

// #3138: a Spartan-6 project's Map in Process Properties, nextpnr's by default since its parity (#3139, #3140) or Silinx's:
// with nextpnr's, nextpnr packs and places the design (no warning); Silinx's saved, in Portuguese too; a Spartan-3E
// project has no such field (the #2137 test above)
uiTest('#3138 #3140 open mode: a Spartan-6 project\'s Map (nextpnr, the default, or Silinx) in Process Properties; nextpnr packs and places it; Portuguese', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'OpenS6Map', template: 'blinky-fpga', board: 'nexys3' });
  await page.openProject('OpenS6Map');
  await reloadToolchain(page);
  if (await page.eval(() => !!document.querySelector('#task-procs-tab:not([hidden])'))) await page.implementation();
  else await page.setView('impl');
  const props = async (proc = 'Implement Design', item = 'Process Properties…') => {
    await page.treeRow('#procs', proc, { right: true, exact: true });
    await page.click('body > .menu-popup .mi', { text: item });
    await page.waitForSelector('.dlg-overlay select');
    return page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > *')].map((e) => e.tagName === 'SELECT' ? `${[...e.options].map((o) => o.text).join('|')} = ${e.value}` : e.textContent.trim()).filter(Boolean));
  };
  const fields = await props();
  assert.deepEqual(fields.slice(4, 6), ['Map (Spartan-6):', 'nextpnr|Silinx = nextpnr'], fields.join('\n'));
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('pt');
  try {
    const pt = await props('Implementar Projeto', 'Propriedades do Processo…');
    assert.deepEqual(pt.slice(4, 6), ['Mapear (Spartan-6):', 'nextpnr|Silinx = nextpnr'], pt.join('\n'));
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await setLang('en'); }
  // Silinx's Map chosen and saved, then nextpnr's again: the default, not saved
  const choose = async (map) => {
    await props();
    await page.eval((m) => { const s = document.querySelectorAll('.dlg-overlay select')[2]; s.value = m; s.dispatchEvent(new Event('change', { bubbles: true })); }, map);
    await page.dialogButton('OK');
    await page.waitNoDialog();
  };
  await choose('silinx');
  await page.waitFor(async () => (await (await fetch('/api/projects/OpenS6Map')).json()).impl.s6Map === 'silinx', [], { what: 'the Map saved' });
  assert.deepEqual((await props()).slice(5, 6), ['nextpnr|Silinx = silinx']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await choose('nextpnr');
  await page.waitFor(async () => !('s6Map' in (await (await fetch('/api/projects/OpenS6Map')).json()).impl), [], { what: 'the default Map saved' });
  const before = (await page.consoleText()).length;
  await page.treeRow('#procs', 'Implement Design', { dbl: true, exact: true });
  await page.waitFor((b) => /Process "Implement Design" (completed successfully|failed)/.test(window.__console().slice(b)), [before], { what: 'Implement Design', timeout: 240000 });
  const log = (await page.consoleText()).slice(before);
  assert.match(log, /Process "Implement Design" completed successfully(?! with)/, log.slice(-3000));
  assert.doesNotMatch(log, /WARNING|ERROR/, log.slice(-3000));
  assert.match(log, /Packed and placed \d+ sites by nextpnr in \d/, log.slice(-3000));
  assert.ok(log.includes('All signals are completely routed.'), log.slice(-3000));
}, { timeout: 400000 });

