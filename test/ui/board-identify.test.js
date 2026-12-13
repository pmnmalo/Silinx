// UI (#8232): Identify, which physical board is which, never a real board: djtgcfg a stand-in written here (its arguments
// logged), the USB listing's stand-in (test/fixtures/usb-devices-stub), the identifying bitstreams in the cache already (no
// build). The uart-avr example's Basys2 with two of its boards connected: Program Node asks which (Choose the Board), its
// Identify… lists them, numbered, each with its sign; Signal makes board 2 signal (djtgcfg on its serial number, the
// identifying design, a run in the console); This One stores it on this computer, and the FPGA is programmed on it with no
// question nor "chosen by hand"; that board gone and another of its kind there: Use Another Board, Use This Board stores and
// programs it; in Portuguese. (Properties' USB serial, its Identify… and Forget: test/ui/circuit-node-psclocks-usb; a
// board's context menu's Identify…: test/ui/device-change-board, test/ui/device-delete.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { ROOT, makeBit } from '../server-helpers.js';
import { resolveBoard } from '../../server/devices.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const CLI = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
const D1 = { vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device' }, D2 = { ...D1, serial: 'D2' };
let env, dir;
before(async () => {
  env = await setupUi();
  if (!env?.server) return;
  dir = env.server.configDir;
  const djtg = path.join(dir, 'djtgcfg');
  fs.writeFileSync(djtg, `#!/bin/sh\necho "djtgcfg $*" >> "${path.join(dir, 'prog.log')}"\necho "Programming device. Do not touch your board. This may take a few minutes..."\necho "Programming succeeded."\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { djtgcfg: djtg, 'usb-devices': USB, 'arduino-cli': CLI } }));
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
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Program Node'), [], { what: 'the FPGA\'s processes' });
  // Program Node: which board, Identify…
  await page.treeRow('#procs', 'Program Node', { exact: true, dbl: true });
  await title(page, 'Choose the Board');
  assert.deepEqual(await buttons(page), ['Program', 'Identify…', 'Skip']);
  await press(page, 'Identify…');
  await title(page, 'Identify the Board');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .identify-row')].map((r) => r.textContent.replace(/\s+/g, ' ').trim())), [
    '1 USB 1443:0007, serial D1 (Digilent USB Device) SignalLEDs blinking 1 (1 in binary), display "b 1"',
    '2 USB 1443:0007, serial D2 (Digilent USB Device) SignalLEDs blinking 10 (2 in binary), display "b 2"']);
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
  await page.waitConsole(/^Process "Program Node \(System node fpga\)" completed successfully$/m, { timeout: 60000 });
  assert.match(progLog().trim().split('\n').pop(), /^djtgcfg prog -d SN:D2 -i 0 -f .*uart\.bit$/);
  const all = await lines(page);
  assert.deepEqual(all.filter((l) => /^WARNING/.test(l) && /chosen by hand/.test(l)), [], 'its board stored, not chosen by hand');
  assert.deepEqual(Object.values(serials()), [{ fpga: 'D2' }]);
  // (that board gone, another of its kind there: Use Another Board)
  boards(D1);
  await page.treeRow('#procs', 'Program Node', { exact: true, dbl: true });
  await title(page, 'Use Another Board');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .dlg-body p')].map((p) => p.textContent)), [
    'fpga: its board (serial D2) is not connected; another of its kind is:', 'USB 1443:0007, serial D1 (Digilent USB Device)', 'Use it, and store it as its board on this computer?']);
  assert.deepEqual(await buttons(page), ['Use This Board', 'Identify…', 'Skip']);
  await press(page, 'Use This Board');
  await page.waitFor(() => window.__console().split('\n').filter((l) => l === 'Process "Program Node (System node fpga)" completed successfully').length === 2, [], { what: 'the second Program Node', timeout: 60000 });
  assert.match(progLog().trim().split('\n').pop(), /^djtgcfg prog -d SN:D1 -i 0 -f .*uart\.bit$/);
  assert.deepEqual(Object.values(serials()), [{ fpga: 'D1' }]);
  // Portuguese: Choose the Board's Identify… and Identify's dialog
  boards(D1, D2);
  await env.server.api('PUT', '/api/projects/Ident/board-serial', { node: 'fpga', serial: null });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Programar Nó'), [], { what: 'Portuguese' });
  await page.treeRow('#procs', 'Programar Nó', { exact: true, dbl: true });
  await title(page, 'Escolher a Placa');
  assert.deepEqual(await buttons(page), ['Programar', 'Identificar…', 'Saltar']);
  await press(page, 'Identificar…');
  await title(page, 'Identificar a Placa');
  assert.deepEqual(await buttons(page), ['Esta', 'Cancelar']);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .identify-signal')].map((b) => b.textContent)), ['Sinalizar', 'Sinalizar']);
  assert.equal(await page.eval(() => document.querySelector('.dlg .dlg-body p').textContent), 'As placas ligadas do tipo de fpga (Digilent Basys2):');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  await press(page, 'Cancel');   // (its labels English again)
  await page.waitConsole(/^Process failed: the System node\(s\) fpga not programmed$/m, { timeout: 30000 });
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
