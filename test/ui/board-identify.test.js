// UI (#8232): Identify, which physical board is which, never a real board: djtgcfg a stand-in written here (its arguments
// logged), the USB listing's stand-in (test/fixtures/usb-devices-stub), the identifying bitstreams in the cache already (no
// build). The uart-avr example's Basys2 with two of its boards connected: Program Device asks which (Choose the Board), its
// Identify… lists them, numbered, each with its sign; Show Sign makes board 2 signal (djtgcfg on its serial number, the
// identifying design, a run in the console); This One stores it on this computer, and the FPGA is programmed on it with no
// question nor "chosen by hand"; that board gone and another of its kind there: Use Another Board, Use This Board stores and
// programs it; in Portuguese. Two Arduino Unos: Identify's note (a reset), Show Sign resets board 2 by its port (the reset's
// stand-in, test/fixtures/serial-reset-stub), in Portuguese too. (Properties' USB serial, its Identify… and Forget: test/ui/circuit-node-psclocks-usb; a
// board's context menu's Identify…: test/ui/device-change-board, test/ui/device-delete.) Two Basys2 whose Adept gives the USB
// listing no serial number (#8484): listed by their own, djtgcfg enum's, board 2 signalled by it and stored; in Portuguese.
// Two CH340 Unos with no serial number (#8487): each by its port, board 2 reset by it and stored by it.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { ROOT, makeBit } from '../server-helpers.js';
import { resolveBoard } from '../../server/devices.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const CLI = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
const RESET = path.join(ROOT, 'test/fixtures/serial-reset-stub/serial-reset');
const D1 = { vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device' }, D2 = { ...D1, serial: 'D2' };
let env, dir;
before(async () => {
  env = await setupUi();
  if (!env?.server) return;
  dir = env.server.configDir;
  const djtg = path.join(dir, 'djtgcfg');
  // (its enum: djtg-enum.txt's, the boards' own serial numbers, #8484)
  fs.writeFileSync(djtg, `#!/bin/sh\necho "djtgcfg $*" >> "${path.join(dir, 'prog.log')}"\nif [ "$1" = enum ]; then cat "${path.join(dir, 'djtg-enum.txt')}" 2>/dev/null; exit 0; fi\necho "Programming device. Do not touch your board. This may take a few minutes..."\necho "Programming succeeded."\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { djtgcfg: djtg, 'usb-devices': USB, 'arduino-cli': CLI, 'serial-reset': RESET } }));
  fs.writeFileSync(path.join(dir, 'arduino-ports.json'), '[]');
  // (the identifying designs built before: in the cache)
  const r = resolveBoard('basys2');
  for (const n of [1, 2]) {
    const b = path.join(dir, 'identify', `basys2-${r.device.part}${r.device.package}-${n}`, 'build');
    fs.mkdirSync(b, { recursive: true });
    fs.writeFileSync(path.join(b, 'identify.bit'), makeBit({ design: 'identify.ncd;UserID=0xFFFFFFFF', part: `${r.device.part.replace(/^xc/, '')}${r.device.package}` }));
  }
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const boards = (...ds) => fs.writeFileSync(path.join(dir, 'usb-devices.json'), JSON.stringify(ds));
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const title = (page, t) => page.waitFor((t) => document.querySelector('.dlg .dlg-title span')?.textContent === t, [t], { what: t });
const buttons = (page) => page.eval(() => [...document.querySelectorAll('.dlg:last-of-type .dlg-buttons button')].map((b) => b.textContent));
const press = (page, label) => page.eval((label) => [...document.querySelectorAll('.dlg .dlg-buttons button')].reverse().find((b) => b.textContent === label).click(), label);
const progLog = () => { try { return fs.readFileSync(path.join(dir, 'prog.log'), 'utf8'); } catch { return ''; } };
// (each with its part's id on the bench: another device of its name has none of it, #11362)
const serials = () => JSON.parse(fs.readFileSync(path.join(dir, 'board-serials.json'), 'utf8')).projects;

uiTest('#8232 Identify: board 2 signals, This One stores it, Program takes it; another board in its place; Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  boards(D1, D2);
  await makeProject(env, { name: 'Ident', template: 'uart-avr' });
  const bit = path.join(env.server.workspace, 'Ident/build/nodes/fpga/build');
  fs.mkdirSync(bit, { recursive: true });
  fs.writeFileSync(path.join(bit, 'uart.bit'), makeBit({ design: 'uart.ncd;UserID=0xFFFFFFFF' }));
  await page.openProject('Ident');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the bench, its top row' });
  await page.treeRow('#hier', 'fpga', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Program Device'), [], { what: 'the FPGA\'s processes' });
  // Program Device: which board, Identify…
  await page.treeRow('#procs', 'Program Device', { exact: true, dbl: true });
  await title(page, 'Choose the Board');
  assert.deepEqual(await buttons(page), ['Program', 'Identify…', 'Skip']);
  await press(page, 'Identify…');
  await title(page, 'Identify the Board');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .identify-row')].map((r) => r.textContent.replace(/\s+/g, ' ').trim())), [
    '1 USB 1443:0007, serial D1 (Digilent USB Device) Show SignLEDs blinking 1 (1 in binary), display "b 1"',
    '2 USB 1443:0007, serial D2 (Digilent USB Device) Show SignLEDs blinking 10 (2 in binary), display "b 2"']);
  assert.deepEqual(await buttons(page), ['This One', 'Cancel']);
  // (board 2 signals: a run of its own)
  await page.eval(() => document.querySelectorAll('.dlg .identify-signal')[1].click());
  await page.waitConsole(/^Process "Identify" completed successfully$/m, { timeout: 30000 });
  assert.match(progLog(), /^djtgcfg prog -d SN:D2 -i 0 -f .*identify\/basys2-xc3s250ecp132-2\/build\/identify\.bit$/m);
  assert.ok((await lines(page)).includes('Identify fpga: candidate 2, USB 1443:0007, serial D2 (Digilent USB Device): LEDs blinking 10 (2 in binary), display "b 2".'));
  // (This One with none chosen: the dialog stays; then board 2)
  await press(page, 'This One');
  await title(page, 'Identify the Board');
  await page.eval(() => document.querySelectorAll('.dlg .identify-pick')[1].click());
  await press(page, 'This One');
  await page.waitConsole(/^Process "Program Device \(fpga\)" completed successfully$/m, { timeout: 60000 });
  assert.match(progLog().trim().split('\n').pop(), /^djtgcfg prog -d SN:D2 -i 0 -f .*uart\.bit$/);
  const all = await lines(page);
  assert.deepEqual(all.filter((l) => /^WARNING/.test(l) && /chosen by hand/.test(l)), [], 'its board stored, not chosen by hand');
  assert.deepEqual(Object.values(serials()), [{ fpga: { serial: 'D2', part: 'F1' } }]);
  // (that board gone, another of its kind there: Use Another Board)
  boards(D1);
  await page.treeRow('#procs', 'Program Device', { exact: true, dbl: true });
  await title(page, 'Use Another Board');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .dlg-body p')].map((p) => p.textContent)), [
    'fpga: its board (serial D2) is not connected; another of its kind is:', 'USB 1443:0007, serial D1 (Digilent USB Device)', 'Use it, and store it as its board on this computer?']);
  assert.deepEqual(await buttons(page), ['Use This Board', 'Identify…', 'Skip']);
  await press(page, 'Use This Board');
  await page.waitFor(() => window.__console().split('\n').filter((l) => l === 'Process "Program Device (fpga)" completed successfully').length === 2, [], { what: 'the second Program Device', timeout: 60000 });
  assert.match(progLog().trim().split('\n').pop(), /^djtgcfg prog -d SN:D1 -i 0 -f .*uart\.bit$/);
  assert.deepEqual(Object.values(serials()), [{ fpga: { serial: 'D1', part: 'F1' } }]);
  // Portuguese: Choose the Board's Identify… and Identify's dialog
  boards(D1, D2);
  await env.server.api('PUT', '/api/projects/Ident/board-serial', { node: 'fpga', serial: null });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Programar Dispositivo'), [], { what: 'Portuguese' });
  await page.treeRow('#procs', 'Programar Dispositivo', { exact: true, dbl: true });
  await title(page, 'Escolher a Placa');
  assert.deepEqual(await buttons(page), ['Programar', 'Identificar…', 'Saltar']);
  await press(page, 'Identificar…');
  await title(page, 'Identificar a Placa');
  assert.deepEqual(await buttons(page), ['Esta', 'Cancelar']);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .identify-signal')].map((b) => b.textContent)), ['Mostrar Sinal', 'Mostrar Sinal']);
  assert.equal(await page.eval(() => document.querySelector('.dlg .dlg-body p').textContent), 'As placas ligadas do tipo de fpga (Digilent Basys2):');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  await press(page, 'Cancel');   // (its labels English again)
  await page.waitConsole(/^Process failed: the device\(s\) fpga not programmed$/m, { timeout: 30000 });
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

const U1 = { vendor: '2341', product: '0043', serial: 'U1', name: 'Arduino Uno' }, U2 = { ...U1, serial: 'U2' };
const unoPort = (serial, address) => ({ matching_boards: [{ name: 'Arduino Uno' }], port: { address, protocol: 'serial', properties: { vid: '0x2341', pid: '0x0043', serialNumber: serial } } });

uiTest('#8232 Identify: two Arduino Unos, Show Sign resets board 2 by its port; Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  boards(U1, U2);
  fs.writeFileSync(path.join(dir, 'arduino-ports.json'), JSON.stringify([unoPort('U1', '/dev/cu.usbmodem101'), unoPort('U2', '/dev/cu.usbmodem102')]));
  await makeProject(env, { name: 'Unos', template: 'uart-avr' });
  await page.openProject('Unos');
  await page.leftTab('design');
  const open = () => page.eval(() => { import('/js/board-identify-ui.js').then((m) => m.identifyBoard('uno')); });
  await open();
  await title(page, 'Identify the Board');
  const note = () => page.eval(() => [...document.querySelectorAll('.dlg .dlg-body p')].pop().textContent);
  assert.equal(await note(), 'Show Sign resets that board: its sketch starts again, its flash untouched.');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .identify-sign')].map((d) => d.textContent)),
    ['L LED flashing (reset: its bootloader starts), then its sketch running again', 'L LED flashing (reset: its bootloader starts), then its sketch running again']);
  await page.eval(() => document.querySelectorAll('.dlg .identify-signal')[1].click());
  await page.waitConsole(/^Identify uno: \/dev\/cu\.usbmodem102 reset \(its DTR\)\.$/m, { timeout: 30000 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'resets.json'), 'utf8')), ['/dev/cu.usbmodem102']);
  await press(page, 'Cancel');
  // (in Portuguese)
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await open();
  await title(page, 'Identificar a Placa');
  assert.equal(await note(), 'Mostrar Sinal reinicia essa placa: o seu sketch arranca de novo, a sua flash intacta.');
  await press(page, 'Cancelar');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 120000 });

uiTest('#8484 Identify on the local server: two Basys2 with no USB serial number listed by their own (djtgcfg enum), board 2 signalled, stored; Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  const N = { vendor: '1443', product: '0007', name: 'Digilent Adept USB Device' };
  boards(N, N);
  fs.writeFileSync(path.join(dir, 'djtg-enum.txt'), ['Found 2 device(s)', '', 'Device: Basys2', '    Product Name:          Digilent Basys2-250', '    Serial Number:         10146A2B3C4D', '',
    'Device: Basys2', '    Product Name:          Digilent Basys2-250', '    Serial Number:         10146A2B3C4E', ''].join('\n'));
  await makeProject(env, { name: 'AdeptIdent', template: 'uart-avr' });
  await page.openProject('AdeptIdent');
  const open = () => page.eval(() => { window.__chosen = undefined; import('/js/board-identify-ui.js').then((m) => m.identifyBoard('fpga')).then((v) => { window.__chosen = v; }); });
  const rows = () => page.eval(() => [...document.querySelectorAll('.dlg .identify-row')].map((r) => [r.querySelector('label').textContent.trim(), r.querySelector('.identify-pick').disabled, r.querySelector('.identify-signal').disabled]));
  await open();
  await title(page, 'Identify the Board');
  assert.deepEqual(await rows(), [['1 USB 1443:0007, serial 10146A2B3C4D (Digilent Adept USB Device)', false, false], ['2 USB 1443:0007, serial 10146A2B3C4E (Digilent Adept USB Device)', false, false]]);
  await page.eval(() => document.querySelectorAll('.dlg .identify-signal')[1].click());
  await page.waitConsole(/^Process "Identify" completed successfully$/m, { timeout: 30000 });
  assert.match(progLog(), /^djtgcfg prog -d SN:10146A2B3C4E -i 0 -f .*identify\/basys2-xc3s250ecp132-2\/build\/identify\.bit$/m);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  await page.eval(() => document.querySelectorAll('.dlg .identify-pick')[1].click());
  await press(page, 'This One');
  await page.waitFor(() => window.__chosen !== undefined, [], { what: 'the dialog closed' });
  assert.equal(await page.eval(() => window.__chosen), '10146A2B3C4E');
  assert.ok(Object.values(serials()).some((s) => s.fpga?.serial === '10146A2B3C4E' && s.fpga.part === 'F1'), JSON.stringify(serials()));
  // in Portuguese: the stored one chosen
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await open();
    await title(page, 'Identificar a Placa');
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .identify-pick')].map((r) => r.checked)), [false, true]);
    assert.deepEqual(await buttons(page), ['Esta', 'Cancelar']);
    await press(page, 'Cancelar');
  } finally { await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); }); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 120000 });

// #8487: two CH340 Unos, no serial number: each its port as its key, both can be picked; Show Sign resets board 2 by its
// port, This One stores its port as the Uno's board on this computer
uiTest('#8487 Identify: two CH340 boards with no serial number told apart by their ports, board 2 stored by its port', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  const CH = { vendor: '1a86', product: '7523', name: 'USB Serial' };
  boards({ ...CH, port: '/dev/cu.usbserial-110' }, { ...CH, port: '/dev/cu.usbserial-120' });
  fs.writeFileSync(path.join(dir, 'arduino-ports.json'), '[]');
  fs.rmSync(path.join(dir, 'resets.json'), { force: true });
  await makeProject(env, { name: 'Ch340s', template: 'uart-avr' });
  await page.openProject('Ch340s');
  await page.leftTab('design');
  await page.eval(() => { window.__picked = undefined; import('/js/board-identify-ui.js').then((m) => m.identifyBoard('uno')).then((v) => { window.__picked = v; }); });
  await title(page, 'Identify the Board');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .identify-row')].map((r) => [r.querySelector('.identify-pick').disabled, r.querySelector('.identify-signal').disabled])), [[false, false], [false, false]]);
  await page.eval(() => document.querySelectorAll('.dlg .identify-signal')[1].click());
  await page.waitConsole(/^Identify uno: \/dev\/cu\.usbserial-120 reset \(its DTR\)\.$/m, { timeout: 30000 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'resets.json'), 'utf8')), ['/dev/cu.usbserial-120']);
  await page.eval(() => document.querySelectorAll('.dlg .identify-pick')[1].click());
  await press(page, 'This One');
  await page.waitFor(() => window.__picked !== undefined, [], { what: 'This One' });
  assert.equal(await page.eval(() => window.__picked), '/dev/cu.usbserial-120');
  assert.ok(Object.values(serials()).some((v) => v.uno?.serial === '/dev/cu.usbserial-120'), JSON.stringify(serials()));
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
}, { timeout: 120000 });
