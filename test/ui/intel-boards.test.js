// UI: the Intel (Altera) boards (#5376): Terasic's DE boards in Design Properties, marked experimental, their families too;
// choosing the DE0-CV writes its pins as constraints/top.qsf, its synthesis tool Quartus (the Silinx toolchain its other choice, #5377); the process tree Intel
// Quartus Prime's on the local server (#5378: its synthesis, Place & Route, the programming file; Emulate), a run with no Quartus
// says so; I/O Pin Planning's Auto-assign writes the board's pins with their I/O standards (#5877), reads the QSF back, its I/O standards Quartus's; Check Constraints of the QSF, its warnings exact; Configure Target
// Device loads the .rbf with openFPGALoader through the board's USB-Blaster (#5379); the Silinx toolchain on the DE0-CV, its
// synthesis tool's other choice (#5377: Yosys, nextpnr-mistral, the .rbf); in Portuguese.
// Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'module top(input clk, input [1:0] sw, output reg [1:0] led);\n  always @(posedge clk) led <= sw;\nendmodule\n';
const BASYS2 = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };
const DE1SOC = { family: 'cyclone5', part: '5csema5', package: 'f31', speed: 'c6' };
const BOARDS = ['Terasic DE10-Lite (experimental)', 'Terasic DE0-CV (experimental)', 'Terasic DE1-SoC (experimental)', 'Terasic DE10-Nano (experimental)', 'Terasic DE0-Nano (experimental)', 'Terasic DE2-115 (experimental)'];

// the Design Properties dialog's lists
const fields = page => page.eval(() => {
  const sel = l => [...document.querySelectorAll('.dlg-overlay label')].find(x => x.textContent === l)?.nextElementSibling;
  const opts = s => [...s.options].map(o => o.textContent);
  return { boards: opts(sel('Evaluation Development Board:') || sel('Placa de Desenvolvimento:')), families: opts(sel('Family:') || sel('Família:')) };
});
const procLabels = page => page.eval(() => [...document.querySelectorAll('#procs .row')].map(x => x.textContent.trim().replace(/^▾/, '')));

uiTest('#5376 Design Properties: the DE boards, experimental; the DE0-CV\'s pins as a QSF, no implementation flow, Check Constraints of the QSF', E, async (page) => {
  await makeProject(env, { name: 'IntelPick', board: 'basys2', device: BASYS2, files: { 'basys2/src/top.v': TOP }, top: 'top' });
  await page.openProject('IntelPick');
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  const f = await fields(page);
  for (const b of BOARDS) assert.ok(f.boards.includes(b), `${b}: ${f.boards}`);
  for (const fam of ['MAX 10 (experimental)', 'Cyclone IV E (experimental)', 'Cyclone V (experimental)']) assert.ok(f.families.includes(fam), `${fam}: ${f.families}`);
  const chosen = await page.eval(() => {
    const sel = l => [...document.querySelectorAll('.dlg-overlay label')].find(x => x.textContent === l).nextElementSibling;
    const b = sel('Evaluation Development Board:'); b.value = 'de0-cv'; b.dispatchEvent(new Event('change'));
    const s = sel('Toolchain:');
    return { part: sel('Device:').value, pkg: sel('Package:').value, speed: sel('Speed:').value, synth: s.value, synthOff: s.disabled, tools: [...s.options].map(o => o.textContent) };
  });
  // (Intel Quartus Prime, #5378, the default; the 5CEBA4 a part of nextpnr-mistral's, the Silinx toolchain the other, #5377)
  assert.deepEqual(chosen, { part: '5ceba4', pkg: 'f23', speed: 'c7', synth: 'quartus', synthOff: false,
    tools: ['Quartus (VHDL/Verilog; Intel Quartus Prime Lite)', 'Silinx (VHDL/Verilog; no Quartus needed; on trial)'] });
  // (the Cyclone IV E: Quartus's alone, locked)
  const ep4 = await page.eval(() => {
    const sel = l => [...document.querySelectorAll('.dlg-overlay label')].find(x => x.textContent === l).nextElementSibling;
    const b = sel('Evaluation Development Board:'); b.value = 'de0-nano'; b.dispatchEvent(new Event('change'));
    const s = sel('Toolchain:'), tools = [...s.options].map(o => o.textContent), off = s.disabled;
    b.value = 'de0-cv'; b.dispatchEvent(new Event('change'));
    return { tools, off };
  });
  assert.deepEqual(ep4, { tools: ['Quartus (VHDL/Verilog; Intel Quartus Prime Lite)'], off: true });
  await page.dialogButton('OK');
  await page.waitDialog('Update Constraints');
  await page.dialogButton('Yes');
  await page.waitNoDialog();
  // (its device's folder renamed with its board, #7410: basys2/ to de0_cv/)
  await page.waitFor(() => window.Silinx.project.constraints === 'de0_cv/constraints/top.qsf', [], { what: 'the QSF the project\'s' });
  await page.waitConsole(/top\.qsf regenerated for Terasic DE0-CV/);
  const lines = (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR|Device set|regenerated/.test(l));
  // (no "no flow" warning: the local server's Quartus implements it, #5378)
  assert.deepEqual(lines, ['Device set to 5CEBA4F23C7 (board de0-cv).', 'de0_cv/constraints/top.qsf regenerated for Terasic DE0-CV: clk, sw, led']);
  const qsf = await readWs(env, 'IntelPick', 'de0_cv/constraints/top.qsf');
  assert.match(qsf, /^# QSF for top 'top' on Terasic DE0-CV \(5CEBA4F23C7\), generated by Silinx\n\nset_location_assignment PIN_M9 -to clk\nset_instance_assignment -name IO_STANDARD "3\.3-V LVTTL" -to clk\n/);
  assert.match(qsf, /\nset_location_assignment PIN_AA1 -to led\[1\]\nset_instance_assignment -name IO_STANDARD "3\.3-V LVTTL" -to led\[1\]\n\n# Timing constraints \(Quartus reads them from the SDC Silinx writes\)\n# create_clock -name \{clk\} -period 20\.000 \[get_ports \{clk\}\]\n$/);

  // the processes: Intel Quartus Prime's (#5378): its synthesis, Place & Route (the Fitter) and its timing, the programming file;
  // no Translate nor Map, no simulation model, no technology view, no FPGA view; Configure Target Device (#5379); no Try it
  // row (the device's menu's, #8444; Emulate before #8051)
  await page.setView('impl');
  await page.treeRow('#hier', 'top');
  const labels = await procLabels(page);
  for (const present of ['I/O Pin Planning', 'Synthesize - Quartus', 'View RTL Schematic', 'Check Syntax', 'Implement Design', 'Place & Route', 'Generate Post-Place & Route Static Timing', 'Generate Programming File', 'Configure Target Device'])
    assert.ok(labels.includes(present), `${present}: ${labels}`);
  for (const absent of ['Try it', 'Synthesize - Yosys', 'Synthesize - XST', 'Translate', 'Map', 'View Technology Schematic', 'Generate Post-Synthesis Simulation Model'])
    assert.ok(!labels.some(l => l.startsWith(absent)), `${absent}: ${labels}`);
  // Synthesize with no Quartus here: said so, the Quartus project generated all the same
  await page.eval(async () => (await import('/js/implement.js')).runImpl('top', ['synth']));
  await page.waitConsole(/Intel Quartus Prime not available \(local mode\): Intel Quartus Prime not found/);
  await page.waitFor(() => !window.Silinx.busy, [], { what: 'the run\'s end' });
  assert.match(await readWs(env, 'IntelPick', 'build/top.qsf'), /\nset_global_assignment -name DEVICE 5CEBA4F23C7\n/);
  // (the scripts' line names the toolchain that did not run, #9339; its warning in the Warnings tab; in Portuguese)
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /Scripts generated in|ISE not run/.test(l)), ['Scripts generated in IntelPick/build (Intel Quartus Prime not run).']);
  assert.deepEqual(await page.eval(() => window.Silinx.diags.filter((d) => /Scripts generated in|ISE not run/.test(d.message)).map((d) => [d.severity, d.message.trim()])), [['warning', 'Scripts generated in IntelPick/build (Intel Quartus Prime not run).']]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.ok((await page.consoleText()).split('\n').includes('Scripts gerados em IntelPick/build (o Intel Quartus Prime não correu).'), await page.consoleText());
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }

  // Check Constraints of the QSF: the project's clean; a port the top has not and a pin of no resource, their warnings; a line Quartus stops at
  const ports = [{ name: 'clk', width: 1 }, { name: 'sw', width: 2, msb: 1, lsb: 0 }, { name: 'led', width: 2, msb: 1, lsb: 0 }];
  const r = await page.eval(async (p) => {
    const { qsfDiagnostics, readPins, writePins, constraintsExt } = await import('/js/constraints-format.js');
    const device = { part: '5ceba4', package: 'f23', speed: 'c7' }, board = window.SilinxApp.projectBoard(window.Silinx.project);
    const read = readPins(device, 'set_location_assignment PIN_M9 -to clk\nset_instance_assignment -name IO_STANDARD "3.3-V LVTTL" -to clk\nset_location_assignment PIN_AA2 -to led[0]\n# create_clock -period 20 [get_ports clk]\n');
    return {
      ext: [constraintsExt(device), constraintsExt({ part: 'ep4ce22' }), constraintsExt({ part: '10m50da' }), constraintsExt({ part: 'xc3s250e' })],
      read: read.assignments,
      written: writePins(device, { assignments: read.assignments, clocks: read.clocks, header: 'H' }),
      good: qsfDiagnostics(await (await import('/js/api.js')).api.readFile('IntelPick', 'de0_cv/constraints/top.qsf'), p, { top: 'top', device, board }),
      unknown: qsfDiagnostics('set_location_assignment PIN_M9 -to clk\nset_location_assignment PIN_U7 -to key[0]\nset_location_assignment PIN_A1 -to sw[0]\n', p, { device, board }),
      bad: qsfDiagnostics('set_location_assignment PIN_M9 -to clk\nset_instance_assignment -name WEAK_PULL_UP_RESISTOR maybe -to clk\n', p, { device, board }),
    };
  }, ports);
  assert.deepEqual(r.ext, ['.qsf', '.qsf', '.qsf', '.ucf']);
  assert.deepEqual(r.read, { clk: { loc: 'PIN_M9', iostandard: '3.3-V LVTTL' }, 'led<0>': { loc: 'PIN_AA2' } });
  assert.equal(r.written, '# H\nset_location_assignment PIN_M9 -to clk\nset_instance_assignment -name IO_STANDARD "3.3-V LVTTL" -to clk\nset_location_assignment PIN_AA2 -to led[0]\n\n# Timing constraints (Quartus reads them from the SDC Silinx writes)\n# create_clock -name {clk} -period 20.000 [get_ports {clk}]\n');
  assert.deepEqual(r.good, []);
  assert.deepEqual(r.unknown, [{ severity: 'warning', line: 2, message: 'set_location_assignment key[0]: the top has no such port' },
    { severity: 'warning', line: 3, message: 'set_location_assignment sw[0]: the pin PIN_A1 is on no resource of the Terasic DE0-CV' }]);
  assert.deepEqual(r.bad, [{ severity: 'error', line: 2, message: 'WEAK_PULL_UP_RESISTOR maybe: ON or OFF' }]);
  await page.eval(async () => (await import('/js/implement.js')).checkUcfFile());
  await page.waitConsole(/Process "Check Constraints" completed successfully(?! with)/);
  assert.deepEqual((await page.consoleText()).split('\n').filter(l => /ConstraintSystem/.test(l)), []);
});

// #5377: a DE0-CV project whose synthesis tool is Silinx: the Silinx toolchain's processes (Yosys, nextpnr-mistral), Generate
// Programming File to its .rbf in the server's real flow, the Design Summary; in Portuguese
const BLINKY = 'module top(input clk, output [1:0] led);\n  reg [24:0] c = 0;\n  always @(posedge clk) c <= c + 1;\n  assign led = c[24:23];\nendmodule\n';
const BLINKY_QSF = 'set_location_assignment PIN_M9 -to clk\nset_instance_assignment -name IO_STANDARD "3.3-V LVTTL" -to clk\nset_location_assignment PIN_AA2 -to led[0]\n'
  + 'set_instance_assignment -name IO_STANDARD "3.3-V LVTTL" -to led[0]\nset_location_assignment PIN_AA1 -to led[1]\nset_instance_assignment -name IO_STANDARD "3.3-V LVTTL" -to led[1]\n'
  + '# create_clock -name {clk} -period 20.000 [get_ports {clk}]\n';
uiTest('#5377 the Silinx toolchain on the DE0-CV: its processes, Generate Programming File to its .rbf by nextpnr-mistral, the Design Summary; Portuguese', E, async (page) => {
  const pj = await makeProject(env, { name: 'CvOpen', board: 'de0-cv', files: { 'de0_cv/src/top.v': BLINKY, 'de0_cv/constraints/top.qsf': BLINKY_QSF }, top: 'top', constraints: 'de0_cv/constraints/top.qsf' });
  await env.server.api('PUT', '/api/projects/CvOpen', { ...pj, synthTool: 'silinx' });
  await page.openProject('CvOpen');
  await page.setView('impl');
  await page.treeRow('#hier', 'top');
  const labels = await procLabels(page);
  for (const present of ['Synthesize - Yosys', 'Implement Design', 'Generate Post-Place & Route Static Timing', 'Generate Programming File', 'Configure Target Device'])
    assert.ok(labels.includes(present), `${present}: ${labels}`);
  for (const absent of ['Try it', 'Synthesize - Quartus', 'Synthesize - XST', 'Map', 'Generate Post-Synthesis Simulation Model', 'Generate Post-Place & Route Simulation Model'])
    assert.ok(!labels.includes(absent), `${absent}: ${labels}`);
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/Process "Generate Programming File" (completed successfully|failed)/, { timeout: 300000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await page.consoleText()).slice(-2500)}`); });
  const text = await page.consoleText();
  assert.deepEqual(text.split('\n').filter(l => /WARNING|ERROR/.test(l)), []);
  const bytes = +/Bitstream: build\/top\.rbf \((\d+) bytes, nextpnr-mistral's\)/.exec(text)?.[1];
  assert.ok(bytes > 100000, text.slice(-2000));
  await page.eval(() => window.SilinxApp.openSummary());
  const summary = caption => page.waitFor(c => {
    const t = [...document.querySelectorAll('.summary-table')].find(x => x.querySelector('caption')?.textContent === c);
    return t ? [...t.querySelectorAll('tr')].map(tr => [...tr.children].map(x => x.textContent)) : null;
  }, [caption], { what: caption });
  assert.deepEqual(await summary('Detailed Reports'), [['Report Name', 'Status'], ['Synthesis Report (Yosys)', 'Current'], ['Static Timing Report', 'Current']]);
  assert.deepEqual(await summary('Programming File'), [['Bitstream', `build/top.rbf (${Math.round(bytes / 1024)} KB)`]]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual((await summary('Relatórios Detalhados')).slice(1).map(x => x[0]), ['Relatório de Síntese (Yosys)', 'Relatório de Temporização Estática']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});

// #5379: Configure Target Device of a DE0-CV project, Quartus's .rbf there: the Program FPGA page (the board's USB-Blaster), the
// file loaded into the FPGA's SRAM by openFPGALoader -c usb-blaster (a fake one); in Portuguese, the page translated
uiTest('#5379 Configure Target Device on the DE0-CV: its .rbf loaded by openFPGALoader through the on-board USB-Blaster', E, async (page) => {
  const conf = path.join(env.tmp, 'config', 'config.json'), saved = await fs.readFile(conf, 'utf8');
  const fake = path.join(env.tmp, 'fake-openFPGALoader-intel'), called = path.join(env.tmp, 'openFPGALoader-intel.args');
  await fs.writeFile(fake, `#!/bin/sh\necho "$@" > '${called}'\necho "Done"\n`, { mode: 0o755 });
  await fs.writeFile(conf, JSON.stringify({ ...JSON.parse(saved), paths: { openFPGALoader: fake } }));
  try {
    await makeProject(env, { name: 'IntelProg', board: 'de0-cv', files: { 'de0_cv/src/top.v': TOP }, top: 'top' });
    await writeWs(env, 'IntelProg', 'build/top.rbf', 'RBF!');
    await page.openProject('IntelProg');
    await page.setView('impl');
    await page.treeRow('#hier', 'top');
    await page.treeRow('#procs', 'Configure Target Device', { dbl: true, exact: true });
    await page.waitFor(() => /Configuration file: build\/top\.rbf \(4 bytes\)/.test(document.querySelector('.doc:not([hidden]) .imp-file')?.textContent || ''), [], { what: 'the Program FPGA page' });
    const shown = () => page.eval(() => ((d) => [[...d.querySelectorAll('.doc-status .ds-f')].map((f) => f.textContent).join(' · '), ...[...d.querySelectorAll('.imp-settings > *, .imp-file, .open-program, .note-box')].map((e) => e.textContent)])(document.querySelector('.open-program').closest('.page-doc')));
    assert.deepEqual(await shown(), ['Cyclone V · SRAM · Terasic DE0-CV', 'Board:', 'Terasic DE0-CV', 'Programmer:', 'openFPGALoader, through the board\'s USB (USB-Blaster)',
      'Configuration file (.rbf):', 'build/top.rbf', 'Configuration file: build/top.rbf (4 bytes)', 'Program FPGA',
      'The on-board USB-Blaster (JTAG): the .rbf loaded into the FPGA\'s SRAM, until the board is powered off.\nNot yet tested on a real board.']);
    await page.click('.doc:not([hidden]) .open-program');
    await page.waitConsole(/FPGA programmed: the design runs until the board is powered off\./, { timeout: 60000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await page.consoleText()).slice(-2500)}`); });
    const log = await page.consoleText();
    assert.match(log, /Configuration file \S+top\.rbf \(4 bytes, an Intel FPGA's \.rbf\)/);
    assert.match(log, /Programming \(SRAM, volatile\) with openFPGALoader cable=usb-blaster/);
    assert.ok(!/WARNING|ERROR/.test(log.slice(log.lastIndexOf('Programming the FPGA (SRAM)'))), log.slice(-1500));
    assert.match(await fs.readFile(called, 'utf8'), /^-c usb-blaster \S+build\/top\.rbf\n$/);
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    try {
      const pt = await shown();
      assert.deepEqual([pt[0], pt[pt.length - 1].split('\n')[0]], ['Cyclone V · SRAM · Terasic DE0-CV', 'O USB-Blaster da placa (JTAG): o .rbf carregado na SRAM da FPGA, até a placa ser desligada.']);
    } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  } finally { await fs.writeFile(conf, saved); }
});

uiTest('#5376 #5877 I/O Pin Planning on the DE1-SoC: Auto-assign from Board writes the QSF, the board\'s pins and their I/O standards; read back', E, async (page) => {
  await makeProject(env, { name: 'IntelWiz', board: 'de1-soc', device: DE1SOC, top: 'top', constraints: 'de1_soc/constraints/top.qsf', files: { 'de1_soc/src/top.v': TOP } });
  await page.openProject('IntelWiz');
  await page.eval(() => window.SilinxApp.openPinPlanner());
  await page.waitFor(() => document.querySelectorAll('.pp-table tr').length > 1, [], { what: 'I/O Pin Planning' });
  await page.click('.pp-bar .asm-btn', { text: 'Auto-assign from Board' });
  await page.waitFor(() => document.querySelector('.pp-status').textContent === '5/5 I/Os assigned', [], { what: 'every port assigned' });
  await page.waitFor(() => !window.Silinx.active.tab.classList.contains('dirty'), [], { what: 'pin planning saved' });
  await page.waitFor(async () => /PIN_AF14 -to clk/.test(await (await fetch('/api/projects/IntelWiz/file?path=de1_soc/constraints/top.qsf')).text()), [], { what: 'the QSF written' });
  const qsf = await readWs(env, 'IntelWiz', 'de1_soc/constraints/top.qsf');
  assert.equal(qsf.split('\n')[0], "# QSF generated by Silinx I/O Pin Planning for top 'top' (5CSEMA5F31C6, Terasic DE1-SoC)");
  assert.match(qsf, /\nset_location_assignment PIN_AF14 -to clk\nset_instance_assignment -name IO_STANDARD "3\.3-V LVTTL" -to clk\n/);
  assert.match(qsf, /\nset_location_assignment PIN_AB12 -to sw\[0\]\n[\s\S]*\nset_location_assignment PIN_V16 -to led\[0\]\n/);
    // opened again: the pins read back from the QSF, the I/O standards offered the Cyclone V's (Quartus's names), a pull-up its only pull
  await page.eval(() => window.SilinxApp.openFile('de1_soc/constraints/top.qsf'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:de1_soc/constraints/top.qsf');
  await page.eval(() => window.SilinxApp.openPinPlanner());
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.querySelector('.pp-status')?.textContent === '5/5 I/Os assigned', [], { what: 'I/O Pin Planning again' });
  const pp = await page.eval(() => {
    const rows = [...document.querySelectorAll('.pp-table tr')].slice(1);
    const sel = (r, i) => r.cells[i].querySelector('select');
    return { rows: rows.map(r => `${r.cells[0].textContent} ${sel(r, 4).value} ${sel(r, 7).value}`), stds: [...sel(rows[0], 4).options].map(o => o.value).slice(0, 4),
      pulls: [...sel(rows[0], 7).options].map(o => o.value), drive: sel(rows[0], 5).disabled, slew: sel(rows[0], 6).disabled };
  });
  assert.deepEqual(pp.rows, ['clk 3.3-V LVTTL ', 'sw<0> 3.3-V LVTTL ', 'sw<1> 3.3-V LVTTL ', 'led<0> 3.3-V LVTTL ', 'led<1> 3.3-V LVTTL ']);
  assert.deepEqual(pp.stds, ['', '3.3-V LVTTL', '3.3-V LVCMOS', '3.0-V LVTTL']);
  assert.deepEqual([pp.pulls, pp.drive, pp.slew], [['', 'up'], true, true]);
});

uiTest('#5376 in Portuguese: the DE boards and the Intel families marked experimental', E, async (page) => {
  await makeProject(env, { name: 'IntelPt', board: 'de10-lite', device: { family: 'max10', part: '10m50da', package: 'f484', speed: 'c7g' }, top: 'top', constraints: 'de10_lite/constraints/top.qsf', files: { 'de10_lite/src/top.v': TOP } });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.openProject('IntelPt');
    await page.menu('Projeto', 'Propriedades do Desenho…');
    await page.waitDialog('Propriedades do Desenho');
    const f = await fields(page);
    const r = await page.eval(() => {
      const sel = l => [...document.querySelectorAll('.dlg-overlay label')].find(x => x.textContent === l)?.nextElementSibling;
      return { board: sel('Placa de Desenvolvimento:')?.selectedOptions[0]?.textContent, family: sel('Família:')?.selectedOptions[0]?.textContent, synthOff: sel('Cadeia de ferramentas:')?.disabled };
    });
    assert.deepEqual([r.board, r.family, r.synthOff], ['Terasic DE10-Lite (experimental)', 'MAX 10 (experimental)', true]);
    assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg-overlay label')].find(x => x.textContent === 'Cadeia de ferramentas:').nextElementSibling.selectedOptions[0].textContent), 'Quartus (VHDL/Verilog; Intel Quartus Prime Lite)');
    for (const b of BOARDS) assert.ok(f.boards.includes(b), `${b}: ${f.boards}`);
    await page.dialogButton('Cancelar');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});
