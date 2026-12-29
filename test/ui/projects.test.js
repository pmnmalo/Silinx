// UI: projects — New Project wizard (every board, every device family), open / switch / close,
// Import Source (overwrite confirmation), files view rename / remove, Silinx and Xilinx zip
// export + import, a failing import keeps the project it would replace.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs, waitDownload, ROOT } from './harness.js';
import { FILE, exportZip, openImport } from './zip-helpers.js';
import zlib from 'node:zlib';
import { createZip, readZip } from '../../core/zip.js';
import { boardShortName } from '../../core/devices.js';
import { projectFromBench } from '../../core/device-settings.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// a field of the wizard's page by its label: its select's index among the page's
const wizSelect = (page, label) => page.eval((l) => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .wiz-main label')].find((x) => x.textContent === l)?.nextElementSibling), label);
const wizFill = async (page, label, value) => page.fill('.dlg-overlay .wiz-main select', value, { index: await wizSelect(page, label) });
// New Project wizard: page 1 its kind, page 2 name (+ template) and board / device / language (#6143), page 3 summary
async function newProject(page, { name, template = 'empty', board = '', family, part, lang }) {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  if (template !== 'empty') await page.fill('.dlg-overlay .wiz-main select', template, { index: 0 });
  if (board) await wizFill(page, 'Evaluation Development Board:', board);
  if (family) await wizFill(page, 'Family:', family);
  if (part) await wizFill(page, 'Device:', part);
  if (lang) await wizFill(page, 'Preferred Language:', lang);
  const settings = await page.eval(() => {
    const f = (l) => [...document.querySelectorAll('.dlg-overlay .wiz-main label')].find((x) => x.textContent === l).nextElementSibling;
    return { board: f('Evaluation Development Board:').value, family: f('Family:').value, part: f('Device:').value, pkg: f('Package:').value, speed: f('Speed:').value, disabled: f('Family:').disabled, parts: [...f('Device:').options].map((o) => o.value) };
  });
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  const summary = await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n, [name], { what: `project ${name} open` });
  return { settings, summary, project: await page.eval(() => window.Silinx.project) };
}

uiTest('New Project wizard: one project per evaluation board (board fixes the device)', E, async (page) => {
  const db = await env.server.api('GET', '/api/devices');
  assert.ok(db.boards.length >= 3);
  for (const b of db.boards) {
    const name = `B_${b.id.replace(/\W/g, '_')}`;
    const r = await newProject(page, { name, board: b.id, lang: b.id === 'nexys2' ? 'verilog' : undefined });
    assert.equal(r.settings.disabled, true, `${b.id}: device fields follow the board`);
    assert.equal(r.settings.part, b.device.part);
    assert.match(r.summary, new RegExp(`Board:\\s+${b.name.replace(/[()+.]/g, '\\$&')}`));
    assert.equal(r.project.board, b.id);
    assert.deepEqual({ part: r.project.device.part, package: r.project.device.package }, { part: b.device.part, package: b.device.package });
    assert.equal(r.project.preferredLanguage, b.id === 'nexys2' ? 'verilog' : 'vhdl');
    // the hierarchy follows the new project a moment after it opens, its device row too: the board's name, its device beside it (#6895)
    // (its short name, its maker left out: Basys2, #6903)
    await page.waitFor((name, part) => [...document.querySelectorAll('#hier .row[data-key="device"]')].some((e) => e.querySelector('.lbl')?.textContent === name && e.querySelector('.meta')?.textContent.includes(part)), [boardShortName(b), b.device.part], { what: `the Design pane shows ${boardShortName(b)} (${b.device.part})` });
    await page.waitFor((n) => document.querySelector('#hier .row .lbl')?.textContent === n, [name], { what: `hierarchy shows ${name}` });
  }
  const list = await env.server.api('GET', '/api/projects');
  assert.equal(list.filter((p) => p.name.startsWith('B_')).length, db.boards.length);
});

uiTest('New Project wizard: every device family (no board), the device list follows the family; an example template', E, async (page) => {
  const db = await env.server.api('GET', '/api/devices');
  const families = db.families.filter((f) => (f.parts || []).length);
  assert.ok(families.length >= 5);
  for (const f of families) {
    const parts = db.parts.filter((p) => p.family === f.id);
    const last = parts[parts.length - 1];
    const r = await newProject(page, { name: `F_${f.id}`, family: f.id, part: last.part });
    assert.deepEqual(r.settings.parts, parts.map((p) => p.part), `${f.id}: device list`);
    assert.equal(r.settings.disabled, false);
    assert.equal(r.project.board, null);
    assert.equal(r.project.device.part, last.part);
    assert.ok(Object.keys(last.packages).includes(r.project.device.package));
    assert.ok(last.speeds.length ? last.speeds.includes(r.project.device.speed) : r.project.device.speed === '', f.id);   // (the iCE40's: none, #2463)
  }
  // from the blinky example: its sources, hierarchy and constraints
  const r = await newProject(page, { name: 'FromExample', template: 'blinky-fpga', board: 'basys2' });
  assert.equal(r.project.top, 'top');
  await page.waitFor(() => [...document.querySelectorAll('#hier .lbl')].some((e) => e.textContent === 'u_knight : knight'));
  const files = r.project.files.map((x) => x.path).sort();
  assert.ok(files.includes('basys2/src/top.vhd') && files.includes('basys2/sim/tb_top.vhd'), files.join(','));
  assert.equal(await readWs(env, 'FromExample', 'basys2/src/counter.v').then((t) => /module prescaler/.test(t)), true);
});

uiTest('New Project wizard: the synthesis tool, Silinx (no ISE), its summary\'s; Design Properties offers the Silinx toolchain alone (#6940)', E, async (page) => {
  const procs = () => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((e) => e.textContent));
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'SynthTool');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  // (not asked by the wizard, #6143: the device's first, said by the summary)
  assert.ok(!await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main label')].some((x) => x.textContent === 'Toolchain:')));
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  // (nor in the summary since #6176: the device's, Silinx, the project's below)
  assert.doesNotMatch(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Toolchain:|Simulator:/);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'SynthTool', [], { what: 'project open' });
  assert.equal(await page.eval(() => window.Silinx.project.synthTool), 'silinx');
  // (Toolchain Settings here: an ISE mode) the project's processes are the Silinx toolchain's
  await page.treeRow('#hier', 'top');
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Synthesize - Yosys'), [], { what: 'Silinx processes' });
  assert.ok(!(await procs()).includes('Synthesize - XST'));
  // Design Properties: its choice (the wizard's before #6143), the Silinx toolchain alone (XST no more, #6940)
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  const tool = await page.eval(() => {
    const sel = [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === 'Toolchain:').nextElementSibling;
    return { value: sel.value, options: [...sel.options].map((o) => o.textContent), disabled: sel.disabled };
  });
  assert.deepEqual(tool, { value: 'silinx', options: ['Silinx (VHDL/Verilog)'], disabled: true });
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.equal((await env.server.api('GET', '/api/projects/SynthTool')).synthTool, 'silinx');
});

// an example opened from the Start page (#776): New Project…, then its template in "Start from"
async function newFromExample(page, t) {
  // (the Start page is drawn again asynchronously after the project closes: a click on the link it replaces is
  // lost, so click until the wizard opens)
  for (let k = 0; ; k++) {
    await page.click('#start-page .entry a', { text: 'New Project…' });   // (Project Commands' first, #5939: a button before)
    try { await page.waitDialog('New Project Wizard', { timeout: 3000 }); break; } catch (e) { if (k >= 4) throw e; }
  }
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main select', t);
}

uiTest('Start page: no Open Example entries (#776); New Project… lists the seven examples, gates first, traffic second; pong for the Nexys2-1200: the game with the Nexys2\'s pins', E, async (page) => {
  await page.eval(() => window.SilinxApp.closeProject?.());
  await page.waitForSelector('#start-page .start-box');
  // (drawn again asynchronously after the project closes: wait for its Project Commands)
  await page.waitFor(() => [...document.querySelectorAll('#start-page .entry a')].some((a) => a.textContent === 'New Project…'), [], { what: 'the Start page' });
  // the examples are New Project's templates now, not entries of their own (#776)
  const entries = await page.eval(() => [...document.querySelectorAll('#start-page .entry a')].map((a) => a.textContent));
  assert.deepEqual(entries.filter((e) => /^Open Example/.test(e)), []);
  await newFromExample(page, 'pong-fpga');
  // the wizard's list of templates: the empty project, then the examples in their order, nothing else (#5108); the
  // System examples last, hidden for an FPGA project (a multi-device project's, #4702, #5214); the Circuit versions before them,
  // hidden too (a Circuit project's, #5779; the simulation-only one, #9116), and the processor boards' (another Board Type's, #5874)
  assert.deepEqual(await page.eval(() => [...document.querySelector('.dlg-overlay .wiz-main select').options].map((o) => [o.value, o.textContent, o.hidden])),
    [['empty', 'Empty project', false], ...['gates-fpga', 'traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'vga-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga'].map((t) => [t, `Example: ${t}`, false]),
      ...['gates-circuit', 'breadboard-circuit', 'traffic-circuit', 'blinky-circuit', 'stopwatch-circuit', 'lock-circuit', 'rc-circuit', 'oscillator-circuit', 'debounce-circuit', 'pwm-circuit', 'ladder-circuit', 'nightlight-circuit', 'isqrt-sim', 'reaction-chip'].map((t) => [t, `Example: ${t}`, true]),
      ...['blinky-arduino', 'traffic-arduino', 'stopwatch-arduino', 'clock-arduino', 'lock-arduino', 'uart-arduino', ...['nano33ble', 'unor4', 'unor4wifi'].flatMap((b) => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-${b}`)), 'blinky-pic24', 'traffic-pic24', 'stopwatch-pic24', 'clock-pic24', 'lock-pic24', ...['dspic33', 'pic32'].flatMap((b) => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock'].map((n) => `${n}-${b}`)), 'blinky-picdem2plus', 'traffic-picdem2plus', 'stopwatch-picdem2plus', 'clock-picdem2plus', 'lock-picdem2plus', 'blinky-picdem4', 'traffic-picdem4', 'lock-picdem4', 'blinky-pico', 'traffic-pico', 'stopwatch-pico', 'clock-pico', 'lock-pico', 'uart-pico', 'blinky-esp32', 'traffic-esp32', 'stopwatch-esp32', 'clock-esp32', 'lock-esp32', 'uart-esp32', ...['esp32s3', 'esp32c3', 'devkitv1', 'xiaoc3', 'xiaos3', 'supermini', 'nanoesp32', 'd1mini', 'nodemcu'].flatMap((c) => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-${c}`)), 'blinky-microbit', 'traffic-microbit', 'stopwatch-microbit', 'clock-microbit', 'lock-microbit', 'uart-microbit', ...['nucleo', 'nucleof446', 'bluepill', 'blackpill', 'g2et', 'fr2433'].flatMap((b) => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-${b}`))].map((t) => [t, `Example: ${t}`, true]), ['uart-avr', 'Example: uart-avr', true], ['spi-avr', 'Example: spi-avr', true], ['i2c-avr', 'Example: i2c-avr', true], ['regs-avr', 'Example: regs-avr', true], ['uart-fpga-pic24', 'Example: uart-fpga-pic24', true], ['adc-pmod', 'Example: adc-pmod', true], ['adc-xadc', 'Example: adc-xadc', true], ['uart-fpga-pico', 'Example: uart-fpga-pico', true], ['uart-fpga-esp32', 'Example: uart-fpga-esp32', true], ['uart-fpga-microbit', 'Example: uart-fpga-microbit', true], ['uart-zynq', 'Example: uart-zynq', true], ['gpio-zynq', 'Example: gpio-zynq', true], ['regs-zynq', 'Example: regs-zynq', true], ['irq-zynq', 'Example: irq-zynq', true], ['crc-zynq', 'Example: crc-zynq', true], ['uart-two-fpga', 'Example: uart-two-fpga', true]]);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'PongN2');
  await wizFill(page, 'Evaluation Development Board:', 'nexys2');
  await wizFill(page, 'Device:', 'xc3s1200e');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'PongN2', [], { what: 'project PongN2 open' });
  const pj = await page.eval(() => window.Silinx.project);
  assert.equal(pj.top, 'pong');
  assert.deepEqual([pj.device.part, pj.device.package], ['xc3s1200e', 'fg320']);
  assert.ok(pj.files.some((f) => f.path === 'nexys2/sim/tb_pong.v' && f.role === 'sim'));
  // the constraints are the Nexys2's (BTN0 on B18, LD0 on J14), not the Basys2's the example ships
  const ucf = await readWs(env, 'PongN2', 'nexys2/constraints/pong.ucf');
  assert.match(ucf, /NET "btn<0>" +LOC = "B18"/);
  assert.match(ucf, /NET "led<0>" +LOC = "J14"/);
  assert.doesNotMatch(ucf, /"G12"/);
});

uiTest('Example gates (New Project…): the schematic of the gates, synchronized with its VHDL; the test bench checks the 16 inputs: Simulation finished OK', E, async (page) => {
  await page.eval(() => window.SilinxApp.closeProject?.());
  await page.waitForSelector('#start-page .start-box');
  await newFromExample(page, 'gates-fpga');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Gates');
  await wizFill(page, 'Evaluation Development Board:', 'basys2');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Gates' && window.Silinx.hdlToSch?.['basys2/src/gates.vhd'] === 'basys2/src/gates.sch.json', [], { what: 'project Gates open, its schematic linked to gates.vhd' });
  // (its bench opened first, its toast after it, web/js/wizards.js: the schematic opened before it was put behind the
  // bench, #7116)
  await page.waitFor(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Project Gates created')), [], { what: 'made and opened', timeout: 30000 });
  const pj = await page.eval(() => window.Silinx.project);
  assert.deepEqual([pj.top, pj.simTop, pj.board, pj.constraints], ['gates', 'tb_gates', 'basys2', 'basys2/constraints/gates.ucf']);
  const shipped = (f) => fs.readFile(path.join(ROOT, 'examples/gates-fpga', f), 'utf8');
  assert.equal(await readWs(env, 'Gates', 'basys2/constraints/gates.ucf'), await shipped('constraints/gates.ucf'));
  // the schematic: 16 gates (and the bus taps / join), no check message, the HDL left as it is
  await page.eval(() => window.SilinxApp.openSch('basys2/src/gates.sch.json'));
  const ED = '.doc:not([hidden]) .sch-editor';
  await page.waitFor((sel) => window.Silinx.active?.id === 'sch:basys2/src/gates.sch.json' && document.querySelectorAll(`${sel} g.sym[data-kind=sym]`).length === 21, [ED], { what: 'the schematic drawn' });
  const drawn = await page.eval(() => {
    const d = window.Silinx.active.schEditor.getDoc();
    const n = {};
    for (const s of d.symbols) n[s.type] = (n[s.type] || 0) + 1;
    return { n, nc: document.querySelectorAll('.doc:not([hidden]) .sch-editor rect.nc').length, desc: document.querySelector('.doc:not([hidden]) .sch-editor .se-desc')?.textContent || '' };
  });
  assert.deepEqual(drawn.n, { slice: 4, inv: 3, and3: 4, or4: 1, nand2: 3, nand3: 4, nand4: 1, busjoin: 1 });
  assert.equal(drawn.nc, 0, 'no unconnected pin');
  assert.match(drawn.desc, /4-bit prime-number detector/);
  // the VHDL: the banner of the synchronized file, the text the example ships
  await page.eval(() => window.SilinxApp.openFile('basys2/src/gates.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/gates.vhd' && window.Silinx.active.editor);
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) [data-sync-banner]')?.textContent), 'Read-only, generated from gates.sch.json', 'in sync: read-only (#1176)');
  assert.equal(await readWs(env, 'Gates', 'basys2/src/gates.vhd'), await shipped('src/gates.vhd'));
  // Simulate Behavioral Model of tb_gates: all 16 inputs checked, both outputs right
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_gates');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  const out = await page.waitFor(() => { const t = Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n'); return /^isim:/.test(window.Silinx.active?.id || '') && /Simulation finished OK/.test(t) ? t : null; }, [], { timeout: 30000, what: 'Simulation finished OK' });
  assert.doesNotMatch(out, /ERROR|Warning/i);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});

uiTest('Example traffic (New Project…), the third example: the state diagram and the truth table, synchronized with their VHDL; the test bench: Simulation finished OK', E, async (page) => {
  await page.eval(() => window.SilinxApp.closeProject?.());
  await page.waitForSelector('#start-page .start-box');
  await newFromExample(page, 'traffic-fpga');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Traffic');
  await wizFill(page, 'Evaluation Development Board:', 'basys2');
  await wizFill(page, 'Preferred Language:', 'vhdl-2008');   // (the example's own, its HDL as it ships: chosen, #7930)
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Traffic' && window.Silinx.hdlToSch?.['basys2/src/traffic.vhd'] === 'basys2/src/traffic.fsm.json' && window.Silinx.hdlToSch?.['basys2/src/lamps.vhd'] === 'basys2/src/lamps.bool.json', [], { what: 'project Traffic open, its state diagram and truth table linked to their VHDL' });
  const pj = await page.eval(() => window.Silinx.project);
  assert.deepEqual([pj.top, pj.simTop, pj.board, pj.constraints], ['top', 'tb_traffic', 'basys2', 'basys2/constraints/top.ucf']);   // (named after its top, #8302)
  const shipped = (f) => fs.readFile(path.join(ROOT, 'examples/traffic-fpga', f), 'utf8');
  assert.equal(await readWs(env, 'Traffic', 'basys2/constraints/top.ucf'), await shipped('constraints/top.ucf'));
  // (New Project opens it on its bench, #6834: waited for, the diagram then opened over it, #6868)
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json', [], { what: 'its bench open' });
  // the state diagram: its 7 states drawn, CARS the initial one, no problem, synchronized with traffic.vhd
  await page.eval(() => window.SilinxApp.openFsm('basys2/src/traffic.fsm.json'));
  const FSM = '.doc:not([hidden]) .fsm-editor';
  await page.waitFor((ed) => window.Silinx.active?.id === 'fsm:basys2/src/traffic.fsm.json' && document.querySelectorAll(`${ed} .fsm-state`).length === 7, [FSM], { what: 'the state diagram drawn' });
  const states = await page.eval((ed) => [...document.querySelectorAll(`${ed} .fsm-state`)].map((g) => `${g.querySelector('.fsm-name').textContent} ${g.querySelector('.fsm-outs')?.textContent || ''}`.trim()), FSM);
  assert.deepEqual(states, ['CARS phase=0', 'CARS_YELLOW phase=1', 'ALL_RED phase=2', 'WALK phase=3', 'WALK_END phase=4', 'ALL_RED_2 phase=5', 'NIGHT phase=6']);
  assert.ok(await page.eval((ed) => !!document.querySelector(`${ed} [data-state=s1].initial .fsm-circle-in`), FSM), 'CARS is the initial state');
  assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} [data-trans]`).length, FSM), 8);
  // no error, no warning (only the notes that each state waits for its condition)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-errors .diag, #console-warnings .diag')].map((r) => r.textContent).filter((t) => t.includes('traffic.fsm.json'))), []);   // (its problems: the console's, #2737)
  await page.waitFor((ed) => document.querySelector(`${ed} .fsm-link`)?.dataset.hdl === 'traffic.vhd' && !document.querySelector(`${ed} .fsm-link .gen-banner`), [FSM], { what: 'the diagram synchronized with traffic.vhd' });
  // the truth table: 4 inputs, its 5 lamp outputs, synchronized with lamps.vhd
  await page.eval(() => window.SilinxApp.openTt('basys2/src/lamps.bool.json'));
  const TT = '.doc:not([hidden]) .tt-editor';
  await page.waitFor((t) => window.Silinx.active?.id === 'tt:basys2/src/lamps.bool.json' && document.querySelector(t), [TT], { what: 'the truth table editor' });
  assert.deepEqual(await page.eval((t) => [document.querySelector(`${t} .tt-inputs`).value, document.querySelector(`${t} .tt-outputs`).value], TT), ['phase2, phase1, phase0, blink', 'car_r, car_y, car_g, walk_r, walk_g']);
  const cols = await page.eval((t) => Object.fromEntries(['car_r', 'car_y', 'car_g', 'walk_r', 'walk_g'].map((o) => [o, [...document.querySelectorAll(`${t} .tt-cell[data-out=${o}]`)].map((c) => c.textContent).join('')])), TT);
  assert.deepEqual(cols, { car_r: '00001111111100XX', car_y: '00110000000001XX', car_g: '11000000000000XX', walk_r: '11111100001100XX', walk_g: '00000011010000XX' });
  await page.waitFor((t) => document.querySelector(`${t} .tt-link`)?.dataset.hdl === 'lamps.vhd', [TT], { what: 'the table synchronized with lamps.vhd' });
  // their VHDL: the banner of the synchronized file, the text the example ships (not rewritten)
  for (const [f, from] of [['basys2/src/traffic.vhd', 'traffic.fsm.json'], ['basys2/src/lamps.vhd', 'lamps.bool.json']]) {
    await page.eval((p) => window.SilinxApp.openFile(p), f);
    await page.waitFor((p) => window.Silinx.active?.id === `file:${p}` && window.Silinx.active.editor, [f]);
    assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) [data-sync-banner]')?.textContent), `Read-only, generated from ${from}`, `${from}: in sync, read-only (#1176)`);
    assert.equal(await readWs(env, 'Traffic', f), await shipped(f.slice('basys2/'.length)));
  }
  // Simulate Behavioral Model of tb_traffic (longer than ISim's first run: run all): the lamps and the
  // display checked on every clock cycle
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_traffic');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { timeout: 20000, what: 'ISim ready' });
  // (typed once: on a slow machine ISim's first run may only start now, and 'run all' waits for it, #215)
  await page.fill('.doc:not([hidden]) .isim-cmdline input', 'run all');
  await page.key('Enter');
  // (a timeout says what ISim was doing: the end of its console, its time, whether it runs)
  const out = await page.waitFor(() => { const t = Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n'); return /^isim:/.test(window.Silinx.active?.id || '') && /Simulation finished OK/.test(t) ? t : null; }, [], { timeout: 60000, what: 'Simulation finished OK' })
    .catch(async (e) => { throw new Error(`${e.message}\n--- ISim: ${JSON.stringify(await page.eval(() => ({ active: window.Silinx.active?.id, running: window.Silinx.active?.view?.state?.running, time: document.querySelector('.isim-st-time')?.textContent, console: (Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n')).split('\n').slice(-15) })))}`); });
  assert.doesNotMatch(out, /ERROR|Warning/i);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});

// #8874, #8936 (again after #8918 had undone it): the Start tab and page only with no project open: a project opened hides
// them (the Design page in front), Close Project brings them back; the page asked for with a project (a command's, a kept
// view's) is the Design page
uiTest('#8874 #8936 the Start tab only with no project open: hidden once one opens, back after Close Project', E, async (page) => {
  await makeProject(env, { name: 'NoStart', template: 'gates-fpga' });
  await page.eval(() => window.SilinxApp.closeProject?.());
  const tabs = () => page.eval(() => ({ tabs: [...document.querySelectorAll('#left-tabs .tab')].filter((t) => t.getClientRects().length).map((t) => t.dataset.page),
    start: !document.querySelector('.left-page[data-page=start]').hidden, page: document.getElementById('left').dataset.page }));
  await page.waitFor(() => !window.Silinx.project && document.getElementById('left').dataset.page === 'start', [], { what: 'no project: the Start page' });
  assert.deepEqual((await tabs()).start, true);
  assert.ok((await tabs()).tabs.includes('start'));
  // opened from the Start page's Open Project…: no Start tab, the Design page in front
  await page.click('#start-page .entry a', { text: 'Open Project…' });
  await page.waitDialog('Open Project');
  await page.dblclick('.dlg-overlay table.grid tr', { text: 'NoStart' });
  await page.waitFor(() => window.Silinx.project?.name === 'NoStart', [], { what: 'the project open' });
  await page.waitNoDialog();
  await page.waitFor(() => document.getElementById('left').dataset.page === 'design', [], { what: 'the Design page' });
  let t = await tabs();
  assert.equal(t.start, false);
  assert.ok(!t.tabs.includes('start') && t.tabs.includes('design'), t.tabs.join());
  // the Start page asked for with a project: the Design page instead
  await page.eval(() => window.SilinxApp.showLeftPage('start'));
  t = await tabs();
  assert.deepEqual([t.start, t.page], [false, 'design']);
  // Close Project: the Start tab and page back
  await page.menu('File', 'Close Project');
  await page.waitFor(() => !window.Silinx.project && !document.querySelector('.left-page[data-page=start]').hidden, [], { what: 'closed: the Start page' });
  t = await tabs();
  assert.ok(t.tabs.includes('start') && !t.tabs.includes('design'), t.tabs.join());
  assert.equal(t.page, 'start');
  // a project opened by other means (the Recent Projects' list): no Start tab either
  await page.waitFor(() => [...document.querySelectorAll('#start-page .entry[data-recent] a')].some((a) => a.textContent === 'NoStart'), [], { what: 'the recent project listed' });
  await page.click('#start-page a', { text: 'NoStart' });
  await page.waitFor(() => window.Silinx.project?.name === 'NoStart' && document.getElementById('left').dataset.page === 'design', [], { what: 'reopened' });
  assert.ok(!(await tabs()).tabs.includes('start'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

// #1297, #8918: the application's Start page says where its projects are kept (the server's workspace folder), back from
// Open Project; set by SILINX_WORKSPACE (the harness's), no Change Folder… (it: test/ui/workspace-folder-change.test.js)
uiTest('#1297 #8918 the Start page of the application: Where Projects Are Kept, the workspace folder, SILINX_WORKSPACE\'s; Portuguese', E, async (page) => {
  await page.eval(() => window.SilinxApp.closeProject?.());
  await page.leftTab('start');
  const box = () => page.eval(() => { const b = document.querySelector('#start-page .start-storage'); return b && { h3: b.querySelector('h3').textContent, entries: [...b.querySelectorAll('.entry')].map((e) => e.textContent), links: b.querySelectorAll('a').length }; });
  await page.waitFor(() => !!document.querySelector('#start-page .start-storage'), [], { what: 'the box' });
  // (above the recent projects, #2029)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#start-page .start-box h3')].map((e) => e.textContent)), ['Project Commands', 'Where Projects Are Kept', 'Recent Projects']);
  assert.deepEqual(await box(), { h3: 'Where Projects Are Kept', entries: ['In the workspace folder on the disk:', env.server.workspace, 'Set by SILINX_WORKSPACE where Silinx is started.'], links: 0 });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#start-page .start-storage h3')?.textContent === 'Onde Ficam os Projetos', [], { what: 'Portuguese' });
  assert.deepEqual((await box()).entries, ['Na pasta de trabalho no disco:', env.server.workspace, 'Definida por SILINX_WORKSPACE onde o Silinx é iniciado.'], 'the folder not translated');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

uiTest('open, switch and close projects (Open Project dialog, Recent Projects, Start page)', E, async (page) => {
  for (const n of ['Alpha', 'Beta']) {
    await makeProject(env, { name: n, files: { [`xc3s250e/src/${n.toLowerCase()}.vhd`]: `library ieee; use ieee.std_logic_1164.all;\nentity ${n.toLowerCase()} is port (a : in std_logic; y : out std_logic); end;\narchitecture r of ${n.toLowerCase()} is begin y <= not a; end r;\n` }, top: n.toLowerCase() });
  }
  // Open Project dialog (#196): the list of the workspace's projects (name, device, board, where it is kept: no top, #4314), as the server lists them,
  // by when each was last used (its last change, or its last opening here when later), the newest first, that date last (#1156)
  const before0 = await page.eval(() => window.Silinx.project?.name ?? null);
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  const gridRows = () => page.eval(() => [...document.querySelectorAll('.dlg-overlay table.grid tr')].map((r) => [...r.children].map((c) => c.textContent)));
  const rows = await gridRows();
  assert.deepEqual(rows[0], ['Project', 'Device', 'Board', 'Stored In', 'Last Used']);   // (no Top column, #4314)
  const listed = await env.server.api('GET', '/api/projects');
  const openedHere = await page.eval(() => JSON.parse(localStorage.getItem('silinx.opened') || '{}'));
  const z = (n) => String(n).padStart(2, '0'), when = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
  const used = listed.map((p) => ({ ...p, used: Math.max(p.modified, openedHere[p.name] || 0) })).sort((a, b) => b.used - a.used || (a.name < b.name ? -1 : 1));
  assert.ok(listed.every((p) => p.modified > Date.now() - 3600e3 && p.modified <= Date.now()), 'the server says when each changed');
  assert.deepEqual(rows.slice(1), used.map((p) => [p.name, p.device ? `${p.device.part}${p.device.speed}-${p.device.package}` : '', p.board || '', 'Workspace Folder', when(p.used)]));   // (Stored In: the server's workspace folder, #4314)
  // a click selects one row only; Cancel opens nothing
  await page.click('.dlg-overlay table.grid tr', { text: 'Beta' });
  await page.click('.dlg-overlay table.grid tr', { text: 'Alpha' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay table.grid tr.sel td:first-child')].map((e) => e.textContent)), ['Alpha']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.equal(await page.eval(() => window.Silinx.project?.name ?? null), before0);
  // no row chosen: Open disabled (#5785: one project only), nothing opened either (#5843)
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  assert.equal(await page.eval(() => [...[...document.querySelectorAll('.dlg-overlay')].pop().querySelectorAll('.dlg-buttons .btn')].find((b) => b.textContent === 'Open').disabled), true);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.equal(await page.eval(() => window.Silinx.project?.name ?? null), before0);
  // select a row, Open
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  await page.click('.dlg-overlay table.grid tr', { text: 'Alpha' });
  await page.dialogButton('Open');
  await page.waitFor(() => window.Silinx.project?.name === 'Alpha' && document.querySelector('#hier .row .lbl')?.textContent === 'Alpha');
  assert.match(await page.eval(() => document.title), /^Alpha — Silinx/);
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => window.SilinxApp.findDoc('summary'));
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/alpha.vhd'));
  await page.waitFor(() => window.SilinxApp.findDoc('file:xc3s250e/src/alpha.vhd')?.editor);
  // switch: double-click the other project; the documents of the first one are closed
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  await page.dblclick('.dlg-overlay table.grid tr', { text: 'Beta' });
  await page.waitFor(() => window.Silinx.project?.name === 'Beta' && document.querySelector('#hier .row .lbl')?.textContent === 'Beta');
  await page.waitNoDialog();
  assert.equal(await page.eval(() => window.Silinx.docs.some((d) => d.project === 'Alpha')), false);
  assert.ok(await page.eval(() => [...document.querySelectorAll('#hier .lbl')].some((e) => e.textContent === 'beta')));
  // the last ones opened first: Beta, then Alpha (#1156)
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  assert.deepEqual((await gridRows()).slice(1, 3).map((r) => r[0]), ['Beta', 'Alpha']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // Recent Projects lists both, newest first; choosing one switches back
  const items = await page.openMenu('File');
  await page.hover(await page.point('body > .menu-popup > .mi', { index: items.findIndex((i) => i.label === 'Recent Projects') }));
  await page.waitForSelector('.menu-popup.sub .mi');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.menu-popup.sub .mi .lbl')].map((e) => e.textContent)), ['Beta', 'Alpha', 'Clear Recent Projects']);
  await page.click('.menu-popup.sub .mi', { text: 'Alpha' });
  await page.waitFor(() => window.Silinx.project?.name === 'Alpha');
  // Close Project: back to the Start page, project items disabled
  await page.menu('File', 'Close Project');
  await page.waitFor(() => window.Silinx.project === null && !document.querySelector('[data-page=start]').hidden);
  // nothing in the Design pane, its page hidden: New Project and Open Project are the Start page's (#1216, #5284)
  assert.equal(await page.eval(() => document.getElementById('hier').textContent), '');
  assert.equal(await page.eval(() => document.querySelector('[data-page=design]').hidden), true);
  assert.equal(await page.eval(() => window.Silinx.docs.length), 0);
  const file = await page.openMenu('File');
  assert.equal(file.find((i) => i.label === 'Close Project').disabled, true);
  assert.equal(file.find((i) => i.label === 'Export Project (.zip)…').disabled, true);
  await page.closeMenus();
  // the Start page opens a recent project
  await page.waitFor(() => [...document.querySelectorAll('#start-page a')].some((a) => a.textContent === 'Beta'));
  await page.click('#start-page a', { text: 'Beta' });
  await page.waitFor(() => window.Silinx.project?.name === 'Beta' && !document.querySelector('[data-page=design]').hidden);
  // the last project is reopened when the page is loaded again (reloaded: Beta's requests still in flight, cancelled, not
  // page errors, as WebKit on CI said them, #4475, #7866)
  await page.reload();
  await page.waitFor(() => window.Silinx?.project?.name === 'Beta');
  // File ▸ Recent Projects ▸ Clear Recent Projects: the list is empty (the projects stay)
  const recentSub = async () => {
    const it = await page.openMenu('File');
    await page.hover(await page.point('body > .menu-popup > .mi', { index: it.findIndex((i) => i.label === 'Recent Projects') }));
    await page.waitForSelector('.menu-popup.sub .mi');
    return page.eval(() => [...document.querySelectorAll('.menu-popup.sub .mi')].map((r) => [r.querySelector('.lbl').textContent, r.classList.contains('disabled')]));
  };
  await recentSub();
  await page.click('.menu-popup.sub .mi', { text: 'Clear Recent Projects' });
  await page.waitFor(() => !localStorage.getItem('silinx.recent'), [], { what: 'recent list cleared' });
  // the menus closed before File is opened again (a click on an open menu closes it)
  await page.waitFor(() => !document.querySelector('.menu-popup'), [], { what: 'menus closed' });
  assert.deepEqual(await recentSub(), [['Clear Recent Projects', true]]);
  await page.closeMenus();
  assert.deepEqual((await env.server.api('GET', '/api/projects')).map((p) => p.name).filter((n) => ['Alpha', 'Beta'].includes(n)).sort(), ['Alpha', 'Beta'], 'the projects are kept');
  // the Start page: no recent projects; opening one lists it again, and its Clear link empties the list
  await page.menu('File', 'Close Project');
  await page.waitFor(() => !document.querySelector('[data-page=start]').hidden && document.querySelector('#start-page .start-box'));
  // (the Recent Projects box, by its heading; drawn again once the project is closed)
  await page.waitFor(() => [...document.querySelectorAll('#start-page .start-box')].find((b) => b.querySelector('h3')?.textContent === 'Recent Projects')?.querySelectorAll('a').length === 0, [], { what: 'no recent projects' });
  await page.openProject('Alpha');
  await page.menu('File', 'Close Project');
  await page.waitFor(() => [...document.querySelectorAll('#start-page a')].some((a) => a.textContent === 'Alpha'));
  await page.click('#start-page a', { text: 'Clear Recent Projects' });
  await page.waitFor(() => ![...document.querySelectorAll('#start-page a')].some((a) => a.textContent === 'Alpha' || a.textContent === 'Clear Recent Projects'), [], { what: 'Start page list cleared' });
});

uiTest('Close Project while the project is still opening: closed after the opening, the Start page stays shown (#375)', E, async (page) => {
  await makeProject(env, { name: 'Gamma', files: { 'xc3s250e/src/gamma.vhd': 'library ieee; use ieee.std_logic_1164.all;\nentity gamma is port (a : in std_logic; y : out std_logic); end;\narchitecture r of gamma is begin y <= not a; end r;\n' }, top: 'gamma' });
  // opened once with a file: its view (the Design page, the file open) is restored when it is opened again
  await page.openProject('Gamma');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/gamma.vhd'));
  await page.waitFor(() => window.SilinxApp.findDoc('file:xc3s250e/src/gamma.vhd')?.editor);
  await page.menu('File', 'Close Project');
  await page.waitFor(() => window.Silinx.project === null && !document.querySelector('[data-page=start]').hidden);
  const closedState = () => page.eval(() => ({ project: window.Silinx.project?.name ?? null, docs: window.Silinx.docs.length, start: !document.querySelector('[data-page=start]').hidden, design: !document.querySelector('[data-page=design]').hidden }));
  const closed = { project: null, docs: 0, start: true, design: false };
  // Close Project chosen at once after Open: run in that order, the project ends closed
  await page.eval(async () => { await Promise.all([window.SilinxApp.openProject('Gamma'), window.SilinxApp.closeProject()]); });
  assert.deepEqual(await closedState(), closed);
  // Close Project as soon as the project is open (the rest of its opening still running): the opening did not
  // show the Design page over the Start page, nor reopen its documents, after the close
  await page.eval(async () => {
    const opening = window.SilinxApp.openProject('Gamma');
    while (window.Silinx.project?.name !== 'Gamma') await new Promise((r) => setTimeout(r, 0));
    await Promise.all([opening, window.SilinxApp.closeProject()]);
  });
  assert.deepEqual(await closedState(), closed);
  // the Start page's recent project is there to click, even when the page is drawn again (a close's drawing
  // finishing late) between the press and the release: the page was rebuilt and the click lost (#494)
  // (drawn again once the projects are listed: waited for, #1319)
  await page.waitFor(() => [...document.querySelectorAll('#start-page a')].some((e) => e.textContent === 'Gamma' && e.getClientRects().length), [], { what: 'the recent project' });
  const at = await page.point('#start-page a', { text: 'Gamma' });
  await page.mouse('mouseMoved', at.x, at.y);
  await page.mouse('mousePressed', at.x, at.y);
  await page.eval(() => window.SilinxApp.renderStartPage());
  await page.mouse('mouseReleased', at.x, at.y);
  await page.waitFor(() => window.Silinx.project?.name === 'Gamma' && !document.querySelector('[data-page=design]').hidden);
  assert.doesNotMatch(await page.consoleText(), /ERROR/);
});

uiTest('Import Source (Add Copy of Source): new files, association, overwrite confirmation (No keeps, Yes replaces)', E, async (page) => {
  const orig = 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (a : in std_logic; y : out std_logic); end inv;\narchitecture r of inv is begin y <= not a; end r;\n';
  await makeProject(env, { name: 'Copies', files: { 'xc3s250e/src/inv.vhd': orig }, top: 'inv' });
  await page.openProject('Copies');
  const dir = path.join(env.tmp, 'to-add');
  await fs.mkdir(dir, { recursive: true });
  const changed = orig.replace('not a', 'a');
  await fs.writeFile(path.join(dir, 'inv.vhd'), changed);
  await fs.writeFile(path.join(dir, 'buf2.v'), 'module buf2(input a, output y); assign y = a; endmodule\n');
  await fs.writeFile(path.join(dir, 'tb_buf2.v'), 'module tb_buf2; reg a = 0; wire y; buf2 u(.a(a), .y(y)); initial begin #10 a = 1; #10 $finish; end endmodule\n');
  // (no association asked, #1501: Add Source's Import Files is All (#6417), Import Test Bench's Simulation only; the
  // association asked here is the one its command would give: Add Copy to Project's dialog)
  const { importTab } = await import('./new-source-helpers.js');
  const add = async (files, role, answer) => {
    const title = role !== 'design' ? 'Add Copy to Project' : 'Add Source';
    if (role !== 'design') { await page.eval((r) => { import('/js/wizards.js').then((w) => w.addSourceDialog({ role: r })); }, role); await page.waitDialog(title); }
    else { await page.menu('Project', 'Add Source…'); await importTab(page); }
    await page.setFiles('.dlg-overlay input[type=file]', files.map((f) => path.join(dir, f)));
    assert.equal(await page.eval(() => document.querySelectorAll('.dlg-overlay select').length), 0, 'no association asked');
    await page.dialogButton(role !== 'design' ? 'OK' : 'Finish');
    if (answer) {
      await page.waitDialog(title);
      assert.match(await page.eval(() => [...document.querySelectorAll('.dlg-overlay')].pop().innerText), /xc3s250e\/src\/inv\.vhd already exists in the project\. Replace it with the copy of inv\.vhd\?/);
      await page.dialogButton(answer);
    }
    await page.waitNoDialog();
  };
  await add(['inv.vhd', 'buf2.v'], 'design', 'No');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/buf2.v'));
  assert.equal(await readWs(env, 'Copies', 'xc3s250e/src/inv.vhd'), orig, 'No: the project file is kept');
  await page.waitConsole(/Added 1 source file\(s\)\./);
  await page.waitFor(() => [...document.querySelectorAll('#hier .lbl')].some((e) => e.textContent === 'buf2'));
  // a simulation-only copy goes to xc3s250e/sim/ with the Simulation association
  await add(['tb_buf2.v'], 'sim');
  await page.waitFor(() => window.Silinx.project.files.find((f) => f.path === 'xc3s250e/sim/tb_buf2.v')?.role === 'sim');
  assert.equal(await page.eval(() => window.Silinx.project.files.find((f) => f.path === 'xc3s250e/src/buf2.v').role), 'design');
  // an implementation-only copy: in the Design pane; the Files view shows it
  await fs.writeFile(path.join(dir, 'syn_only.v'), 'module syn_only(input a, output y); assign y = ~a; endmodule\n');
  await add(['syn_only.v'], 'impl');
  await page.waitFor(() => window.Silinx.project.files.find((f) => f.path === 'xc3s250e/src/syn_only.v')?.role === 'impl', [], { what: 'syn_only.v implementation only' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .lbl')].some((e) => e.textContent === 'syn_only'), [], { what: 'syn_only in the Design pane' });
  await page.leftTab('files');
  await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].some((r) => r.dataset.file === 'xc3s250e/src/syn_only.v' && r.cells[1]?.textContent === 'Implementation'), [], { what: 'Files view: Implementation' });
  await page.leftTab('design');
  // Yes: replaced, and the open editor of that file shows the new text after reopening
  await add(['inv.vhd'], 'design', 'Yes');
  await page.waitFor(async () => true);
  await page.waitConsole(/(Added 1 source file\(s\)\.[\s\S]*){4}/);   // buf2, tb_buf2, syn_only, then inv replaced
  assert.equal(await readWs(env, 'Copies', 'xc3s250e/src/inv.vhd'), changed);
  // Files view: every file with its association
  await page.leftTab('files');
  const rows = await page.eval(() => [...document.querySelectorAll('#files-page tr')].slice(1).map((r) => [r.dataset.file, ...[...r.cells].slice(1).map((c) => c.textContent)].join('|')));
  assert.ok(rows.includes('xc3s250e/src/inv.vhd|All|vhdl') && rows.includes('xc3s250e/src/buf2.v|All|verilog') && rows.includes('xc3s250e/sim/tb_buf2.v|Simulation|verilog'), rows.join('\n'));
});

uiTest('#2973 Files view: Rename to a name the import gate refuses (CON.vhd): the error, the file as it was', E, async (page) => {
  await makeProject(env, { name: 'GateRen', top: 'a', files: { 'xc3s250e/src/a.vhd': 'entity a is end;\narchitecture r of a is begin end r;\n' } });
  await page.openProject('GateRen');
  await page.leftTab('files');
  const i = await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.dataset.file === 'xc3s250e/src/a.vhd') + 1) - 1;
  await page.rightClick('#files-page tr', { index: i });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Rename…' });
  await page.waitDialog('Rename');
  await page.fill('.dlg-overlay input[type=text]', 'xc3s250e/src/CON.vhd', { index: 1 });
  await page.dialogButton('Rename');
  // (the refusal in the console, no box, #4747)
  await page.waitConsole(/^ERROR: Rename: could not rename xc3s250e\/src\/a\.vhd → xc3s250e\/src\/CON\.vhd: 'xc3s250e\/src\/CON\.vhd': not renamed: reserved name \('CON\.vhd'\)$/m);
  await page.waitNoDialog();
  assert.match(await readWs(env, 'GateRen', 'xc3s250e/src/a.vhd'), /entity a is/);
  assert.deepEqual(await page.eval(() => window.Silinx.project.files.map((f) => f.path)), ['xc3s250e/src/a.vhd']);
});

uiTest('Files view: rename a file into another folder (its device\'s, lib/ as typed), remove a file (right-click)', E, async (page) => {
  await makeProject(env, {
    name: 'FilesPj', top: 'a',
    files: {
      'xc3s250e/src/a.vhd': 'library ieee; use ieee.std_logic_1164.all;\nentity a is port (x : in std_logic; y : out std_logic); end a;\narchitecture r of a is begin y <= x; end r;\n',
      'xc3s250e/src/b.v': 'module b(input x, output y); assign y = ~x; endmodule\n',
    },
  });
  await page.openProject('FilesPj');
  await page.leftTab('files');
  const row = (text) => page.waitFor((t) => { const r = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.dataset.file === t); return r >= 0 ? r + 1 : 0; }, [text]).then((i) => i - 1);
  // rename xc3s250e/src/a.vhd -> rtl/core/a.vhd: in its device's folder, xc3s250e/rtl/core/a.vhd, the console naming it (#7409)
  await page.rightClick('#files-page tr', { index: await row('xc3s250e/src/a.vhd') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Rename…' });
  await page.waitDialog('Rename');
  await page.fill('.dlg-overlay input[type=text]', 'rtl/core/a.vhd', { index: 1 });
  await page.dialogButton('Rename');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/rtl/core/a.vhd'));
  assert.equal(await page.eval(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/a.vhd')), false);
  assert.match(await readWs(env, 'FilesPj', 'xc3s250e/rtl/core/a.vhd'), /entity a is/);
  await assert.rejects(fs.access(path.join(env.server.workspace, 'FilesPj', 'xc3s250e/src/a.vhd')));
  await page.waitConsole(/^Rename: xc3s250e\/src\/a\.vhd → xc3s250e\/rtl\/core\/a\.vhd\.$/m);
  assert.doesNotMatch(await page.consoleText(), /→ rtl\/core\/a\.vhd/, 'not the path as typed');
  // rename xc3s250e/src/b.v -> lib/b.v: lib/, the shared scope, as typed (#7409, #7428)
  await page.rightClick('#files-page tr', { index: await row('xc3s250e/src/b.v') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Rename…' });
  await page.waitDialog('Rename');
  await page.fill('.dlg-overlay input[type=text]', 'lib/b.v', { index: 1 });
  await page.dialogButton('Rename');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'lib/b.v'), [], { what: 'lib/b.v in the project' });
  assert.match(await readWs(env, 'FilesPj', 'lib/b.v'), /module b/);
  await page.waitConsole(/^Rename: xc3s250e\/src\/b\.v → lib\/b\.v\.$/m);
  // (back in its folder, for the steps below)
  await page.rightClick('#files-page tr', { index: await row('lib/b.v') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Rename…' });
  await page.waitDialog('Rename');
  await page.fill('.dlg-overlay input[type=text]', 'xc3s250e/src/b.v', { index: 1 });
  await page.dialogButton('Rename');
  await page.waitNoDialog();
  await page.waitConsole(/^Rename: lib\/b\.v → xc3s250e\/src\/b\.v\.$/m);
  // remove xc3s250e/src/b.v (no question since #7399, the toast's Undo): out of the project, but the file stays in the folder ("Not in project")
  await page.rightClick('#files-page tr', { index: await row('xc3s250e/src/b.v') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitFor(() => !window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'));
  assert.equal(await page.dialogCount(), 0, 'no question (#7399)');
  await page.waitConsole(/^Removed xc3s250e\/src\/b\.v from the project \(the file is kept in the project folder\)\.$/m);
  await fs.access(path.join(env.server.workspace, 'FilesPj', 'xc3s250e/src/b.v'));   // still on disk
  await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].some((r) => r.dataset.file === 'xc3s250e/src/b.v' && r.cells[1]?.textContent === 'Not in project'), [], { what: 'Not in project row' });
  assert.ok(!(await page.eval(() => [...document.querySelectorAll('#hier .lbl')].map((e) => e.textContent))).includes('b'));
  // Undo (the toast button): back in the project
  await page.click('.toast .toast-action', { text: 'Undo' });
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v' && f.role === 'design'), [], { what: 'undo: b.v back' });
  await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].some((r) => r.dataset.file === 'xc3s250e/src/b.v' && r.cells[1]?.textContent === 'All'), [], { what: 'b.v row in the project again' });
  // remove again, then Edit ▸ Undo Remove from Project
  await page.rightClick('#files-page tr', { index: await row('xc3s250e/src/b.v') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitFor(() => !window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'));
  assert.equal(await page.dialogCount(), 0, 'no question (#7399)');
  await page.menu('Edit', 'Undo Remove');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'Edit undo: b.v back' });
  await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].some((r) => r.dataset.file === 'xc3s250e/src/b.v' && r.cells[1]?.textContent === 'All'), [], { what: 'b.v row in the project again' });
  // remove again, then the toolbar's Undo button
  await page.rightClick('#files-page tr', { index: await row('xc3s250e/src/b.v') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitFor(() => !window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'));
  assert.equal(await page.dialogCount(), 0, 'no question (#7399)');
  // each step waits for the last one's files to be written: a Redo clicked while its Undo still writes finds no step to redo
  // on a slow runner (#9205)
  const settled = () => page.waitFor(() => window.SilinxApp.history.settled(), [], { what: 'the history settled' });
  await page.click('#toolbar .tb-btn[title=Undo]');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'toolbar undo: b.v back' });
  await settled();
  // Redo: the toolbar button removes it again (no question), Ctrl+Z / Ctrl+Shift+Z and Ctrl+Y alternate
  const inPj = () => page.eval(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'));
  await page.click('#toolbar .tb-btn[title=Redo]');
  await page.waitFor(() => !window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'toolbar redo: b.v out' });
  await settled();
  assert.equal(await page.dialogCount(), 0);
  await page.eval(() => document.activeElement?.blur?.());
  await page.key('z', { modifiers: 2 });
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'Ctrl+Z: back' });
  await settled();
  await page.key('z', { modifiers: 2 | 8 });
  await page.waitFor(() => !window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'Ctrl+Shift+Z: out' });
  await settled();
  await page.key('z', { modifiers: 2 });
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'Ctrl+Z: back again' });
  await settled();
  const edit = await page.openMenu('Edit');
  assert.ok(edit.some((i) => i.label === 'Redo Remove' && !i.disabled), edit.map((i) => i.label).join(' | '));
  await page.closeMenus();
  await page.key('y', { modifiers: 2 });
  await page.waitFor(() => !window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'Ctrl+Y: out' });
  await settled();
  await page.menu('Edit', 'Undo Remove');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'Edit undo: back' });
  assert.ok(await inPj());
  await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].some((r) => r.dataset.file === 'xc3s250e/src/b.v' && r.cells[1]?.textContent === 'All'), [], { what: 'b.v row in the project again' });
  // remove once more, then right-click the "Not in project" row ▸ Add to Project
  await page.rightClick('#files-page tr', { index: await row('xc3s250e/src/b.v') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitFor(() => !window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'));
  assert.equal(await page.dialogCount(), 0, 'no question (#7399)');
  await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].some((r) => r.cells[1]?.textContent === 'Not in project'));
  await page.rightClick('#files-page tr', { index: await row('xc3s250e/src/b.v') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Add to Project' });
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'Add to Project' });
});

uiTest('Files view: rename a folder (its files and subfolders follow, still registered), delete a folder', E, async (page) => {
  await makeProject(env, {
    name: 'FoldPj', top: 'a',
    files: {
      'xc3s250e/src/a.vhd': 'library ieee; use ieee.std_logic_1164.all;\nentity a is port (x : in std_logic; y : out std_logic); end a;\narchitecture r of a is begin y <= x; end r;\n',
      'xc3s250e/src/sub/b.v': 'module b(input x, output y); assign y = ~x; endmodule\n',
      'xc3s250e/old/c.v': 'module c(input x, output y); assign y = x; endmodule\n',
    },
  });
  await page.openProject('FoldPj');
  await page.leftTab('files');
  const folderRow = (dir) => page.waitFor((d) => { const i = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.dataset.folder === d); return i >= 0 ? i + 1 : 0; }, [dir]).then((i) => i - 1);
  // rename xc3s250e/src -> xc3s250e/rtl: both files (also the one in xc3s250e/src/sub) move and stay registered
  await page.rightClick('#files-page tr', { index: await folderRow('xc3s250e/src') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Rename Folder…' });
  await page.waitDialog('Rename Folder');
  await page.fill('.dlg-overlay input[type=text]', 'xc3s250e/rtl');
  await page.dialogButton('OK');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/rtl/sub/b.v') && window.Silinx.project.files.some((f) => f.path === 'xc3s250e/rtl/a.vhd'));
  assert.equal(await page.eval(() => window.Silinx.project.files.some((f) => f.path.startsWith('xc3s250e/src/'))), false);
  assert.match(await readWs(env, 'FoldPj', 'xc3s250e/rtl/sub/b.v'), /module b/);
  await assert.rejects(fs.access(path.join(env.server.workspace, 'FoldPj', 'xc3s250e/src')));
  // delete the folder xc3s250e/old (confirmation): its file is gone and unregistered
  await page.rightClick('#files-page tr', { index: await folderRow('xc3s250e/old') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Delete Folder…' });
  await page.waitDialog('Delete Folder');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), 'Delete the folder \'xc3s250e/old\' and the 1 file(s) in it from the project?\n(They are moved to the workspace\'s .trash folder, from where you can move them back.)\n\nxc3s250e/old/c.v');
  await page.dialogButton('Yes');
  await page.waitFor(() => !window.Silinx.project.files.some((f) => f.path === 'xc3s250e/old/c.v'));
  await assert.rejects(fs.access(path.join(env.server.workspace, 'FoldPj', 'xc3s250e', 'old')));
  // (#3364: into the workspace's .trash, said in the console)
  const bin = (await fs.readdir(path.join(env.server.workspace, '.trash'))).find((d) => /^FoldPj-\d+(-\d+)?$/.test(d));
  assert.match(await readWs(env, `.trash/${bin}`, 'xc3s250e/old/c.v'), /module/);
  await page.waitConsole(new RegExp(`Folder xc3s250e/old deleted \\(1 file\\(s\\); moved to the workspace's \\.trash folder: \\.trash/${bin}/xc3s250e/old\\)\\.`));
});

// #1216, #5939: the Start page: no buttons; New Project… and Open Project… Project Commands' first entries (buttons at the top
// before #5939), then
// the Silinx and the Xilinx imports and exports, then a line and the sharing and git entries in one group (#3699; the
// exports disabled with no project; with one, they download its zips); in Portuguese
const startPage = (page) => page.eval(() => {
  const p = document.getElementById('start-page');
  const box = p.querySelector('.start-box');
  return {
    buttons: p.querySelectorAll('.btn').length, top: p.querySelector('.page').firstElementChild === box,
    // (the commands shown)
    commands: [...box.children].slice(1).filter((e) => e.getClientRects().length).map((e) => (e.tagName === 'HR' ? '—' : `${e.textContent}${getComputedStyle(e.querySelector('a')).pointerEvents === 'none' ? ' (disabled)' : ''}`)),
  };
});
uiTest('#1216 #3699 #4619 #5939 Start page: New Project and Open Project first in Project Commands, then the Silinx and Xilinx imports and exports, no git group', E, async (page) => {
  await page.eval(() => window.SilinxApp.closeProject?.());
  await page.leftTab('start');
  await page.waitFor(() => document.querySelectorAll('#start-page .start-box .entry').length >= 3, [], { what: 'the Start page' });
  // (Share Project: the main toolbar's and the File menu's, #3716)
  assert.deepEqual(await startPage(page), { buttons: 0, top: true, commands: [
    // (no git group: the Collaboration tab's, shown with no project too, #4619)
    'New Project…', 'Open Project…', 'Import Project…'] });
  // drawn again with a project open (a late drawing while one opens): the same page kept, only its host's attribute
  // changes, so that a click pressed before is not lost (#494, #1222)
  assert.deepEqual(await page.eval(async () => {
    const A = window.SilinxApp, host = document.getElementById('start-page'), before = host.firstElementChild;
    A.S.project = { name: 'Late', files: [] };
    await A.renderStartPage();
    const r = [host.firstElementChild === before, host.hasAttribute('data-project')];
    A.S.project = null;
    await A.renderStartPage();
    return [...r, host.firstElementChild === before, host.hasAttribute('data-project')];
  }), [true, true, true, false]);
  // New Project… and Open Project…: their dialogs
  await page.click('#start-page .entry a', { text: 'Open Project…' });
  await page.waitDialog('Open Project');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.click('#start-page .entry a', { text: 'New Project…' });
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.click('#start-page .entry a', { text: 'Import Project…' });
  await page.waitDialog('Import Project');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#start-page .start-box .entry a')?.textContent === 'Novo Projeto…', [], { what: 'the commands in Portuguese' });
  assert.deepEqual((await startPage(page)).commands, ['Novo Projeto…', 'Abrir Projeto…', 'Importar Projeto…']);
  // (a project open: no Start page, #8874; its exports the File menu's and the toolbar's)
  // the File menu's: Import Project…, a folder, a .zip or a .xise (#3965); the export a .zip only (#4132)
  const fileMenu = () => page.eval(async () => {
    const { t } = await import('/js/i18n.js');
    return window.SilinxApp.S.menus.find((m) => m.label === 'File').items().filter((x) => /^(Import|Export) Project/.test(x?.label || '')).map((x) => t(x.label));
  });
  assert.deepEqual(await fileMenu(), ['Importar Projeto…', 'Exportar Projeto (.zip)…']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await fileMenu(), ['Import Project…', 'Export Project (.zip)…']);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

// #1300, #5878: Close Project in the right-click menu of the project's row in the Design tree (the device's its own since
// #5878: New Source…, Import Source…, I/O Pin Planning, Design Properties…)
uiTest('#1300 #5878 the Design tree: the project\'s row\'s right-click menu closes the project, the device\'s has none', E, async (page) => {
  await makeProject(env, { name: 'CloseRow', template: 'gates-fpga' });
  for (const row of ['project']) {
    await page.openProject('CloseRow');
    await page.leftTab('design');
    await page.eval((k) => { const r = document.querySelector(`#hier .row[data-key="${k}"]`), b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 10, clientY: b.top + 5 })); }, row);
    const items = await page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return m.length ? m : null; }, [], { what: 'the menu' });
    assert.ok(items.some((l) => l.startsWith('Close Project')), `${row}: ${items}`);
    await page.click('body > .menu-popup .mi', { text: 'Close Project' });
    await page.waitFor(() => !window.Silinx.project, [], { what: `closed from the ${row}'s row` });
  }
  await page.openProject('CloseRow');
  await page.leftTab('design');
  await page.eval(() => { const r = document.querySelector('#hier .row[data-key="device"]'), b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 10, clientY: b.top + 5 })); });
  const dev = await page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return m.length ? m : null; }, [], { what: 'the device\'s menu' });
  await page.closeMenus();
  assert.ok(!dev.includes('Close Project'), dev.join(' | '));
});

uiTest('Silinx and Xilinx zip: export, import as a new project, and a failing import keeps the existing project', E, async (page) => {
  await makeProject(env, { name: 'ZipSrc', template: 'blinky-fpga', board: 'basys2' });
  await page.openProject('ZipSrc');
  await exportZip(page, 'silinx');
  const silinxZip = await waitDownload(page, 'ZipSrc-silinx.zip');
  await exportZip(page, 'xilinx');
  const xilinxZip = await waitDownload(page, 'ZipSrc.zip');
  const srcTree = (await env.server.api('GET', '/api/projects/ZipSrc')).fileTree;

  // import the Silinx zip under a new name: every file and the settings come back
  await openImport(page);
  await page.setFiles(FILE, [silinxZip]);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay input[type=text]').value), 'ZipSrc', 'name suggested from the zip');
  await page.fill('.dlg-overlay input[type=text]', 'ZipCopy');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'ZipCopy', [], { timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Silinx project 'ZipCopy'/);
  const copy = await env.server.api('GET', '/api/projects/ZipCopy');
  assert.deepEqual(copy.fileTree, srcTree);
  assert.equal(copy.board, 'basys2');
  assert.equal(copy.top, 'top');
  assert.equal(await readWs(env, 'ZipCopy', 'basys2/src/speed_ctrl.asm.json'), await readWs(env, 'ZipSrc', 'basys2/src/speed_ctrl.asm.json'));

  // the Xilinx zip (a .xise and its sources) imports as an ISE project
  await openImport(page);
  await page.setFiles(FILE, [xilinxZip]);
  await page.fill('.dlg-overlay input[type=text]', 'FromIse');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'FromIse', [], { timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Xilinx ISE project 'FromIse'/);
  const ise = await env.server.api('GET', '/api/projects/FromIse');
  assert.equal(ise.top, 'top');
  for (const f of ['basys2/src/top.vhd', 'basys2/src/knight.vhd', 'basys2/src/counter.v', 'basys2/constraints/top.ucf']) assert.ok(ise.fileTree.includes(f), `${f} imported: ${ise.fileTree}`);
  assert.ok(await page.eval(() => [...document.querySelectorAll('#hier .lbl')].some((e) => e.textContent === 'u_knight : knight')));

  // a file that is no zip: refused when chosen (#8837), Import disabled
  await page.openProject('ZipCopy');
  const junk = path.join(env.tmp, 'junk.zip');
  await fs.writeFile(junk, 'this is not a zip file');
  await openImport(page);
  await page.setFiles(FILE, [junk]);
  await page.waitConsole(/^ERROR: Import Project: junk\.zip: not a zip Silinx reads \(.+\)$/m);
  assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].find((b) => b.textContent === 'Import').disabled), true);
  // a zip whose files cannot be read (its entries listed, their data broken) imported over an existing (open) project:
  // error, and the existing project is still there
  const bad = path.join(env.tmp, 'broken.zip');
  const bytes = await fs.readFile(silinxZip);
  // (the data of its entries after the first, silinx.json, which the window reads (#8849): their local headers, from the
  // second, found by their signature; the directory at the end kept)
  const heads = [];
  for (let i = 0; i + 4 <= bytes.length; i++) if (bytes.readUInt32LE(i) === 0x04034b50) heads.push(i);
  const cd = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  for (const [k, h] of heads.slice(1).entries()) for (let i = h + 30 + bytes.readUInt16LE(h + 26); i < (heads[k + 2] ?? cd); i++) bytes[i] ^= 0x5a;
  await fs.writeFile(bad, bytes);
  await page.setFiles(FILE, [bad]);
  await page.fill('.dlg-overlay input[type=text]', 'ZipCopy');
  await page.dialogButton('Import');
  await page.waitDialog('Replace Project');
  await page.dialogButton('Yes');
  await page.waitConsole(/^ERROR: Import Project: (?!junk)/m);   // (in the console, no box, #4747)
  await page.waitNoDialog();
  const kept = await env.server.api('GET', '/api/projects/ZipCopy');
  assert.deepEqual(kept.fileTree, srcTree, 'the project that the import would have replaced is kept');
  assert.equal(kept.board, 'basys2');
  assert.equal(await readWs(env, 'ZipCopy', 'basys2/src/top.vhd'), await readWs(env, 'ZipSrc', 'basys2/src/top.vhd'));
  // …and it is open again, as it was before the import
  await page.waitFor(() => window.Silinx.project?.name === 'ZipCopy');
});

// #4276 regression: a new project's constraints file, not written yet, is not listed in the exported .xise; the zip
// imported back with no warnings, its constraints file not written either
uiTest('#4276 Export Project (.zip)… to Xilinx ISE of a new project with no constraints file: the .xise lists none, imported back with no warnings', E, async (page) => {
  await makeProject(env, { name: 'NoUcf', board: 'basys2', top: 'top', files: { 'basys2/src/top.vhd': 'entity top is end top;\narchitecture a of top is begin end a;\n' } });
  await page.openProject('NoUcf');
  await exportZip(page, 'xilinx');
  const zip = await waitDownload(page, 'NoUcf.zip');
  const entries = await readZip(new Uint8Array(await fs.readFile(zip)), { inflate: (d) => zlib.inflateRawSync(d) });
  assert.deepEqual(entries.map((e) => e.path).sort(), ['NoUcf.xise', 'basys2/src/top.vhd']);
  assert.doesNotMatch(Buffer.from(entries.find((e) => e.path === 'NoUcf.xise').data).toString('utf8'), /FILE_UCF/);
  await openImport(page);
  await page.setFiles(FILE, [zip]);
  await page.fill('.dlg-overlay input[type=text]', 'NoUcfBack');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'NoUcfBack', [], { timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Xilinx ISE project 'NoUcfBack'/);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'no warnings');
  const back = await env.server.api('GET', '/api/projects/NoUcfBack');
  assert.deepEqual([back.top, back.fileTree], ['top', ['basys2/src/top.vhd']]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

// #4288 regression: a new project's Silinx zip (its constraints file not written yet, its path in silinx.json) imported
// back with no warnings, its constraints file not written either
uiTest('#4288 Export Project (.zip)… to Silinx of a new project with no constraints file: imported back with no warnings', E, async (page) => {
  await makeProject(env, { name: 'NoUcfS', board: 'basys2', top: 'top', files: { 'basys2/src/top.vhd': 'entity top is end top;\narchitecture a of top is begin end a;\n' } });
  await page.openProject('NoUcfS');
  assert.equal(await page.eval(() => window.Silinx.project.constraints), 'basys2/constraints/top.ucf');
  await exportZip(page, 'silinx');
  const zip = await waitDownload(page, 'NoUcfS-silinx.zip');
  const entries = await readZip(new Uint8Array(await fs.readFile(zip)), { inflate: (d) => zlib.inflateRawSync(d) });
  assert.ok(!entries.some((e) => e.path === 'basys2/constraints/top.ucf'));
  await openImport(page);
  await page.setFiles(FILE, [zip]);
  await page.fill('.dlg-overlay input[type=text]', 'NoUcfSBack');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'NoUcfSBack', [], { timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Silinx project 'NoUcfSBack'/);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'no warnings');
  const back = await env.server.api('GET', '/api/projects/NoUcfSBack');
  // (its bench made with it, every project's, #6834)
  assert.deepEqual([back.top, back.constraints, back.fileTree], ['top', 'basys2/constraints/top.ucf', ['basys2/src/top.vhd', 'bench.circ.json']]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

// #4356 regression: a Silinx zip whose silinx.json names a constraints file of its own the zip does not contain: the
// import warns of it (a new project's default path, not written yet, does not: #4288)
uiTest('#4356 Import Project… of a Silinx zip missing its own constraints file: the warning names it', E, async (page) => {
  const pj = { name: 'x', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, top: '', files: [], constraints: 'constraints/board.ucf' };
  const file = path.join(env.tmp, 'own-ucf-silinx.zip');
  await fs.writeFile(file, await createZip([{ path: 'silinx.json', data: JSON.stringify(pj) }], { deflate: (d) => zlib.deflateRawSync(d) }));
  await makeProject(env, { name: 'Holder', board: 'basys2' });
  await page.openProject('Holder');
  await openImport(page);
  await page.setFiles(FILE, [file]);
  await page.fill('.dlg-overlay input[type=text]', 'OwnUcf');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'OwnUcf', [], { timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Silinx project 'OwnUcf'/);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), ['WARNING: files listed in silinx.json but not in the zip: constraints/board.ucf']);
  assert.equal((await env.server.api('GET', '/api/projects/OwnUcf')).constraints, 'constraints/board.ucf');
});

// #3703: Export Project (.zip)…: the software chosen in the window (Silinx, Xilinx ISE; AMD Vivado and Intel Quartus
// disabled, their reason their tip), the choice kept; Import Project… (#8837): no Software row, the zip's format found and
// said, a project Silinx does not read refused; in Portuguese
uiTest('#3703 #8837 Export Project (.zip)…\'s Software row, the choice kept; Import Project… finds the zip\'s format; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SoftSrc', template: 'gates-fpga' });
  await page.openProject('SoftSrc');
  const row = () => page.eval(() => [...document.querySelectorAll('.dlg-overlay .software-row label')].map((l) => {
    const r = l.querySelector('input');
    return `${l.textContent}${r.checked ? ' (checked)' : ''}${r.disabled ? ` (disabled: ${l.title})` : ''}`;
  }));
  const hint = () => page.eval(() => document.querySelector('.dlg-overlay .chip-fields + .hint').textContent);
  const checked = (id) => page.waitFor((i) => document.querySelector(`.dlg-overlay input[data-field=software-${i}]`).checked, [id], { what: `${id} checked` });
  const VIVADO = 'AMD Vivado (not yet) (disabled: Silinx does not read or write an AMD Vivado project (.xpr) yet.)';
  const QUARTUS = 'Intel Quartus (not yet) (disabled: Silinx does not read or write an Intel Quartus project (.qpf, .qsf) yet.)';
  // the export: Silinx by default, its hint following the choice
  await page.menu('File', 'Export Project (.zip)…');
  await page.waitDialog('Export Project');
  assert.deepEqual(await row(), ['Silinx (checked)', 'Xilinx ISE', 'LibreLane (chip)', 'Tiny Tapeout (chip)', VIVADO, QUARTUS]);
  assert.match(await hint(), /^The whole Silinx project: silinx\.json and every project file/);
  await page.click('.dlg-overlay input[data-field=software-xilinx]');
  assert.match(await hint(), /^A Xilinx ISE 14\.7 project: its \.xise and its sources/);
  await page.dialogButton('Export');
  const iseZip = await waitDownload(page, 'SoftSrc.zip');
  await page.waitConsole(/Exported SoftSrc\.zip: Xilinx ISE project SoftSrc\.xise \+ its sources/);
  // …kept: Xilinx ISE checked the next time
  await page.menu('File', 'Export Project (.zip)…');
  await page.waitDialog('Export Project');
  assert.deepEqual(await row(), ['Silinx', 'Xilinx ISE (checked)', 'LibreLane (chip)', 'Tiny Tapeout (chip)', VIVADO, QUARTUS]);
  await page.click('.dlg-overlay input[data-field=software-silinx]');
  await page.dialogButton('Export');
  const silinxZip = await waitDownload(page, 'SoftSrc-silinx.zip');
  await page.waitConsole(/Exported SoftSrc-silinx\.zip: the whole Silinx project/);

  // the import (#8837): no Software: row, the format found in the zip picked and said; a Vivado project's zip, a zip of
  // no project: refused, in the console too, Import disabled
  const { createZip } = await import('../../core/zip.js');
  const zlib = await import('node:zlib');
  const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d, l) => zlib.inflateRawSync(d, { maxOutputLength: l }) };
  const vivado = path.join(env.tmp, 'vivado.zip'), none = path.join(env.tmp, 'notes.zip');
  await fs.writeFile(vivado, await createZip([{ path: 'v/v.xpr', data: '<Project/>' }, { path: 'v/top.v', data: 'module top; endmodule\n' }], codec));
  await fs.writeFile(none, await createZip([{ path: 'notes.txt', data: 'notes\n' }], codec));
  const info = (text) => page.waitFor((t) => [...document.querySelectorAll('.dlg-overlay .dlg-body .hint')].at(-1).textContent === t, [text], { what: `'${text}'` });
  const importOff = () => page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].find((b) => b.textContent === 'Import' || b.textContent === 'Importar').disabled);
  const errors = async () => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
  await page.menu('File', 'Import Project…');
  await page.waitDialog('Import Project');
  assert.deepEqual(await row(), []);
  assert.equal(await importOff(), true);
  await page.setFiles(FILE, [iseZip]);
  await info('Xilinx ISE project: SoftSrc.xise');
  assert.equal(await importOff(), false);
  await page.setFiles(FILE, [silinxZip]);
  await info('Silinx project: silinx.json');
  await page.setFiles(FILE, [vivado]);
  await info('Silinx does not read or write an AMD Vivado project (.xpr) yet.');
  assert.equal(await importOff(), true);
  await page.setFiles(FILE, [none]);
  const NONE = 'No project found: Silinx looks for silinx.json (Silinx), a .xise (Xilinx ISE), a .xpr (AMD Vivado), a .qpf or .qsf (Intel Quartus).';
  await info(NONE);
  assert.equal(await importOff(), true);
  assert.deepEqual(await errors(), ['ERROR: Import Project: Silinx does not read or write an AMD Vivado project (.xpr) yet.', `ERROR: Import Project: ${NONE}`]);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitDialog('Importar Projeto');
    await info('Nenhum projeto encontrado: o Silinx procura um silinx.json (Silinx), um .xise (Xilinx ISE), um .xpr (AMD Vivado), um .qpf ou .qsf (Intel Quartus).');
    await page.setFiles(FILE, [vivado]);
    await info('O Silinx ainda não lê nem escreve um projeto AMD Vivado (.xpr).');
    await page.setFiles(FILE, [iseZip]);
    await info('Projeto Xilinx ISE: SoftSrc.xise');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .dlg-body .hint').textContent), /^Importe um projeto Silinx \(a pasta com o seu silinx\.json/);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// #2830: the import gate on the local server: a zip's refused entries (a hidden folder, a script in a name, an XXE
// schematic, a traversal) are left out and said in the console; the sound files are imported
uiTest('#2830 Import Project…, Silinx: the import gate leaves out what it refuses and says why in the console', E, async (page) => {
  const { createZip } = await import('../../core/zip.js');
  const zlib = await import('node:zlib');
  const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d, l) => zlib.inflateRawSync(d, { maxOutputLength: l }) };
  const top = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end;\narchitecture rtl of top is begin y <= a; end;\n';
  const pj = { name: 'G', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }], device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' } };
  const zip = await createZip([{ path: 'silinx.json', data: JSON.stringify(pj) }, { path: 'src/top.vhd', data: top }, { path: '.git/hooks/post-checkout', data: '#!/bin/sh\n' },
    { path: 'src/<img src=x onerror=alert(1)>.vhd', data: top }, { path: 'src/x.sch', data: '<?xml version="1.0"?><!DOCTYPE d [<!ENTITY e SYSTEM "file:///etc/passwd">]><drawing>&e;</drawing>' },
    { path: '../evil.vhd', data: top }], codec);
  const file = path.join(env.tmp, 'gate-silinx.zip');
  await fs.writeFile(file, zip);
  await openImport(page);
  await page.setFiles(FILE, [file]);
  await page.fill('.dlg-overlay input[type=text]', 'Gated');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'Gated' && document.querySelector('#hier .row'), [], { what: 'the imported project open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Silinx project 'Gated' \(1 source file\(s\)\)\./);   // (its one source, no other file: #5253)
  const warnings = (await page.consoleText()).split('\n').filter((l) => /^WARNING/.test(l));
  assert.deepEqual(warnings, [
    "WARNING: .git/hooks/post-checkout: not imported: hidden file or folder ('.git')",
    'WARNING: src/<img src=x onerror=alert(1)>.vhd: not imported: character not allowed in a name (< > : " | ? *): \'<img src=x onerror=alert(1)>.vhd\'',
    "WARNING: ../evil.vhd: not imported: path leaves the project ('..')",
    'WARNING: src/x.sch: not imported: XML with a DTD (<!DOCTYPE>): external entities and entity expansion are not accepted',
  ]);
  assert.deepEqual((await env.server.api('GET', '/api/projects/Gated')).fileTree, ['src/top.vhd']);
  // the console shows the payload as text: no element was made of it
  assert.equal(await page.eval(() => document.querySelectorAll('img[src="x"]').length), 0);
});

// #2830: Import Source / Add Copy of Source through the import gate: a file it refuses (binary, a script in its name, an
// XXE drawing) is not added and said in the console; the sound one is added
uiTest('#2830 #6417 Add Source\'s Import Files: the import gate leaves out what it refuses and says why in the console', E, async (page) => {
  await makeProject(env, { name: 'GateAdd', template: 'empty' });
  await page.openProject('GateAdd');
  const dir = path.join(env.tmp, 'gate-add');
  await fs.mkdir(dir, { recursive: true });
  const files = { 'inv.vhd': 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (a : in std_logic; y : out std_logic); end inv;\narchitecture rtl of inv is begin y <= not a; end rtl;\n',
    'bin.vhd': 'entity\0bin', 'x<y>.v': 'module m; endmodule\n', 'evil.sch.json': '{"a":' + '['.repeat(300) + ']'.repeat(300) + '}' };
  for (const [f, t] of Object.entries(files)) await fs.writeFile(path.join(dir, f), t);
  // (Add Source's Import Files, #6417)
  await (await import('./new-source-helpers.js')).importFiles(page, Object.keys(files).map((f) => path.join(dir, f)));
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/inv.vhd'), [], { what: 'inv.vhd added' });
  const warnings = (await page.consoleText()).split('\n').filter((l) => /^WARNING/.test(l));
  assert.deepEqual(warnings, [
    'WARNING: xc3s250e/src/bin.vhd: not imported: binary content (a NUL byte) in a text file',
    'WARNING: xc3s250e/src/x<y>.v: not imported: character not allowed in a name (< > : " | ? *): \'x<y>.v\'',
    'WARNING: xc3s250e/src/evil.sch.json: not imported: JSON nested deeper than 256 levels',
  ]);
  assert.deepEqual((await env.server.api('GET', '/api/projects/GateAdd')).fileTree.filter((f) => f.startsWith('xc3s250e/src/')), ['xc3s250e/src/inv.vhd']);
});

// #2830: trust for outside projects: an imported project opens with a console line and its Trust Project button; until
// it is pressed, the vendor tools and programming are refused (the server's 403); in Portuguese, the button's label
uiTest('#2830 an imported project waits for the user\'s trust: the console line and its Trust Project button', E, async (page) => {
  const { createZip } = await import('../../core/zip.js');
  const zlib = await import('node:zlib');
  const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d, l) => zlib.inflateRawSync(d, { maxOutputLength: l }) };
  const top = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end;\narchitecture rtl of top is begin y <= a; end;\n';
  const pj = { name: 'O', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }], device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, trusted: true };
  const file = path.join(env.tmp, 'outside-silinx.zip');
  await fs.writeFile(file, await createZip([{ path: 'silinx.json', data: JSON.stringify(pj) }, { path: 'src/top.vhd', data: top }], codec));
  await openImport(page);
  await page.setFiles(FILE, [file]);
  await page.fill('.dlg-overlay input[type=text]', 'Outside');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'Outside', [], { timeout: 30000 });   // (an import, slow on CI, #4462)
  const NOTICE = 'Project "Outside" came from outside (imported): it is edited, checked, simulated and implemented with the Silinx toolchain; AMD Vivado, Intel Quartus Prime and programming a board or a PROM run only once you trust it.';
  await page.waitConsole(/came from outside \(imported\)/);
  const line = () => page.eval(() => { const b = document.querySelector('#console-log .ln .ln-action'); return b && { line: b.parentElement.firstChild.textContent, label: b.textContent, disabled: b.disabled }; });
  assert.deepEqual(await line(), { line: NOTICE, label: 'Trust Project', disabled: false });
  // (what waits for the trust: programming; Xilinx ISE, which waited too, is no toolchain since #6940)
  const refused = "project 'Outside' came from outside (imported): programming the board runs only once you trust it (Trust Project, in the console when the project opens)";
  await assert.rejects(env.server.api('POST', '/api/program', { project: 'Outside' }), (e) => e.message.includes(refused));
  // in Portuguese: the button's label
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.openProject('Outside');
  await page.waitFor(() => document.querySelectorAll('#console-log .ln-action').length === 2, [], { what: 'the line said again' });
  assert.equal(await page.eval(() => [...document.querySelectorAll('#console-log .ln-action')].at(-1).textContent), 'Confiar no Projeto');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // the user trusts it
  await page.eval(() => [...document.querySelectorAll('#console-log .ln-action')].at(-1).click());
  await page.waitDialog('Trust Project');   // (asked first, #4583)
  await page.dialogButton('Yes');
  await page.waitConsole(/Project "Outside" trusted: AMD Vivado, Intel Quartus Prime and programming a board or a PROM may run for it\./);
  assert.equal(await page.eval(() => [...document.querySelectorAll('#console-log .ln-action')].at(-1).disabled), true);
  assert.equal('trusted' in await env.server.api('GET', '/api/projects/Outside'), false);
  assert.equal(await page.eval(() => 'trusted' in window.Silinx.project), false);
  // opened again: no line
  await page.openProject('Outside');
  assert.equal(await page.eval(() => document.querySelectorAll('#console-log .ln-action').length), 2);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});

uiTest('#2981 a project the MCP server made waits for the user\'s trust too: the console line says so, Trust Project', E, async (page) => {
  await makeProject(env, { name: 'ByMcp', top: 'top', files: { 'xc3s250e/src/top.vhd': 'entity top is end;\narchitecture rtl of top is begin end;\n' } });
  // (its silinx.json as the MCP server writes it: server/mcp-projects.js, createProject's madeBy)
  const file = path.join(env.server.workspace, 'ByMcp', 'silinx.json');
  await fs.writeFile(file, JSON.stringify({ ...JSON.parse(await fs.readFile(file, 'utf8')), trusted: false, madeBy: 'mcp' }, null, 2));
  await page.openProject('ByMcp');
  await page.waitConsole(/was made through the MCP server/);
  const line = () => page.eval(() => { const b = [...document.querySelectorAll('#console-log .ln .ln-action')].at(-1); return b && { line: b.parentElement.firstChild.textContent, label: b.textContent, disabled: b.disabled }; });
  assert.deepEqual(await line(), { line: 'Project "ByMcp" was made through the MCP server (by an assistant): it is edited, checked, simulated and implemented with the Silinx toolchain; AMD Vivado, Intel Quartus Prime and programming a board or a PROM run only once you trust it.', label: 'Trust Project', disabled: false });
  await assert.rejects(env.server.api('POST', '/api/program', { project: 'ByMcp' }),
    (e) => e.message.includes("project 'ByMcp' was made through the MCP server (by an assistant): programming the board runs only once you trust it (Trust Project, in the console when the project opens)"));
  await page.eval(() => [...document.querySelectorAll('#console-log .ln-action')].at(-1).click());
  await page.waitDialog('Trust Project');   // (asked first, #4583)
  await page.dialogButton('Yes');
  await page.waitConsole(/Project "ByMcp" trusted: AMD Vivado, Intel Quartus Prime and programming a board or a PROM may run for it\./);
  const pj = await env.server.api('GET', '/api/projects/ByMcp');
  assert.deepEqual(['trusted' in pj, 'madeBy' in pj], [false, false]);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});

uiTest('#5786 New Project wizard: no Top-Level Source Type: its settings\' fields, its summary; an empty project of its mode, no top document made', E, async (page) => {
  const r = await newProject(page, { name: 'NoTopType', lang: 'verilog' });
  assert.doesNotMatch(r.summary, /Top-Level Source/);
  assert.match(r.summary, /\n {2}Preferred Language: Verilog$/);
  // (its top and language on its device's part of the bench, the project's format 3, #7191)
  const pj = projectFromBench(JSON.parse(await readWs(env, 'NoTopType', 'silinx.json')), await readWs(env, 'NoTopType', 'bench.circ.json').catch(() => null));
  assert.deepEqual(['topSourceType' in pj, pj.top, pj.preferredLanguage, pj.files], [false, '', 'verilog', []]);
  assert.deepEqual(await fs.readdir(path.join(env.server.workspace, 'NoTopType', 'xc3s250e', 'src')), []);
  // (the page's fields: the name's, then the FPGA's, the Top-Level Source Type's none; one page since #6143, no synthesis
  // tool, simulator nor VHDL standard: Design Properties')
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Fields');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].filter((l) => l.style.display !== 'none').map((l) => l.textContent)),
    ['Name:', 'Location:', 'Example:', 'Evaluation Development Board:', 'Family:', 'Device:', 'Package:', 'Speed:', 'Preferred Language:']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});

uiTest('Remove from Project of a diagram (ASM chart): it leaves the hierarchy, the file stays; Undo brings it back', E, async (page) => {
  const { newModel } = await import('../../core/asm.js');
  await makeProject(env, { name: 'ExclPj', files: { 'xc3s250e/src/ctl.asm.json': JSON.stringify(newModel('ctl', 'vhdl'), null, 2) } });
  await page.openProject('ExclPj');
  const inHier = () => page.eval(() => [...document.querySelectorAll('#hier .row')].some((r) => (r.textContent + r.title).includes('ctl.asm.json')));
  await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((r) => (r.textContent + r.title).includes('ctl.asm.json')), [], { what: 'chart in the hierarchy' });
  await page.leftTab('files');
  const idx = await page.waitFor(() => { const i = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.dataset.file === 'xc3s250e/src/ctl.asm.json'); return i >= 0 ? i + 1 : 0; }) - 1;
  await page.rightClick('#files-page tr', { index: idx });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitFor(() => (window.Silinx.project.excluded || []).includes('xc3s250e/src/ctl.asm.json'), [], { what: 'chart excluded' });
  assert.equal(await page.dialogCount(), 0, 'no question (#7399)');
  await fs.access(path.join(env.server.workspace, 'ExclPj', 'xc3s250e/src/ctl.asm.json'));
  await page.leftTab('design');
  await page.waitFor(() => ![...document.querySelectorAll('#hier .row')].some((r) => (r.textContent + r.title).includes('ctl.asm.json')), [], { what: 'chart left the hierarchy' });
  // the Edit menu has one Undo, which now undoes the removal; Ctrl+Z (outside an editor) does it
  const items = await page.openMenu('Edit');
  assert.ok(items.some((i) => i.label === 'Undo Remove' && !i.disabled), items.map((i) => i.label).join(' | '));
  assert.ok(!items.some((i) => i.label === 'Undo'), 'a single Undo entry');
  await page.closeMenus();
  await page.eval(() => document.activeElement?.blur?.());
  await page.key('z', { modifiers: 2 });
  await page.waitFor(() => !(window.Silinx.project.excluded || []).includes('xc3s250e/src/ctl.asm.json'), [], { what: 'undo' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((r) => (r.textContent + r.title).includes('ctl.asm.json')), [], { what: 'chart back in the hierarchy' });
  assert.ok(await inHier());
});

// #1162: a project opened after another: its own processes, not the last one's (their list, caption and states), also
// with no state of its own to restore (no run yet) and no top module
uiTest('#1162 the Processes panel after opening another project: not the last project\'s processes and states', E, async (page) => {
  await makeProject(env, { name: 'ProcsFull', template: 'blinky-fpga' });
  await makeProject(env, { name: 'ProcsEmpty' });
  await page.openProject('ProcsFull');
  await page.treeRow('#hier', 'top');
  await page.waitFor(() => document.getElementById('proc-caption').textContent === 'Processes: top' && [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent.startsWith('Synthesize')), [], { what: 'the top\'s processes' });
  // a state of the last project's (as a run leaves it)
  await page.eval(() => { window.SilinxApp.S.status.synth = 'ok'; window.SilinxApp.renderProcesses(); });
  await page.openProject('ProcsEmpty');
  const procs = await page.eval(() => ({ caption: document.getElementById('proc-caption').textContent, rows: [...document.querySelectorAll('#procs .lbl')].map((e) => e.textContent), states: document.querySelectorAll('#procs .status svg').length }));
  assert.deepEqual(procs, { caption: 'Processes: ', rows: ['Design Summary/Reports'], states: 0 });
});
