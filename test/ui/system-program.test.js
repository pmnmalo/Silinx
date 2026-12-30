// UI (#5489's part 3, #5447): a System's nodes programmed on their boards from the Design pane, never a real board: djtgcfg
// a stand-in written here (config.json's paths.djtgcfg, its arguments logged), arduino-cli's and the USB listing's
// stand-ins (test/fixtures/arduino-cli-stub, test/fixtures/usb-devices-stub), the boards in the config folder. The
// uart-avr example with its FPGA node's bitstream: the System's row has Program All, the FPGA's and the Uno's rows Program
// Node; two Unos connected: Program All asks which board the Uno is (Choose the Board), the FPGA programmed by djtgcfg on
// its board by its serial number, then the Uno on the board picked; Program Device of the Uno, Skip: not programmed, said;
// in Portuguese; the browser edition: the Uno over Web Serial (#5448, a simulated Optiboot), the FPGA over WebUSB, none here: why said (#7984);
// an Uno the local server does not see: Web Serial… in Choose the Board, a board that answers nothing. Each board's
// programmer's lines (arduino-cli's too), then the summary, a line a board (#6651). Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { browserEdition } from './browser-edition.mjs';
import { ROOT, makeBit } from '../server-helpers.js';
import { avrAssemble } from '../../core/avr-asm.js';
import { NO_WEBUSB } from '../../core/webusb-support.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const CLI = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
let env, dir;
before(async () => {
  env = await setupUi();
  if (!env?.server) return;
  dir = env.server.configDir;
  const djtg = path.join(dir, 'djtgcfg');
  fs.writeFileSync(djtg, `#!/bin/sh\necho "djtgcfg $*" >> "${path.join(dir, 'prog.log')}"\necho "Programming device. Do not touch your board. This may take a few minutes..."\necho "Programming succeeded."\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { djtgcfg: djtg, 'usb-devices': USB, 'arduino-cli': CLI } }));
  fs.writeFileSync(path.join(dir, 'usb-devices.json'), JSON.stringify([{ vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device' }]));
  const port = (s, a) => ({ port: { address: a, properties: { vid: '0x2341', pid: '0x0043', serialNumber: s } } });
  fs.writeFileSync(path.join(dir, 'arduino-ports.json'), JSON.stringify([port('A1', '/dev/cu.usbmodem101'), port('B2', '/dev/cu.usbmodem102')]));
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const procs = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((l) => l.textContent.trim()).filter((t) => t !== 'Design Summary/Reports' && t !== 'Resumo do Projeto/Relatórios'));
const dlg = (page) => page.waitFor(() => document.querySelector('.dlg .dlg-title span')?.textContent === 'Choose the Board', [], { what: 'Choose the Board' });
const press = (page, label) => page.eval((label) => [...document.querySelectorAll('.dlg .dlg-buttons button')].find((b) => b.textContent === label).click(), label);

// a fake Web Serial in the page (#5448): its port a simulated Optiboot's (core/stk500-sim.js, window.__boot, window.__port),
// the Uno's .hex read as an independent reference (window.__fw: its bytes and size)
const FAKE_SERIAL = async () => {
  const { Optiboot, simulatedPort } = await import('/core/stk500-sim.js');
  const { readIntelHex } = await import('/core/avr-firmware.js');
  const r = readIntelHex(await (await fetch(`/api/projects/${encodeURIComponent(window.SilinxApp.S.project.name)}/file?path=uno/build/hello.hex`)).text());
  window.__fw = { bytes: r.bytes.subarray(0, r.size), size: r.size };
  window.__boot = new Optiboot();
  window.__port = simulatedPort(window.__boot);
  Object.defineProperty(navigator, 'serial', { configurable: true, value: { async requestPort(o) { window.__asked = o; return window.__port; } } });
};

// the uart-avr example's Uno built (the examples ship no .hex since #7787): its hello.asm assembled by Silinx's assembler,
// written where its build writes it, with no build's record (a firmware given: Program builds nothing first)
const built = (name) => {
  const dir = path.join(env.server.workspace, name, 'uno');
  fs.mkdirSync(path.join(dir, 'build'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'build/hello.hex'), avrAssemble(fs.readFileSync(path.join(dir, 'hello.asm'), 'utf8')).hex);
};

uiTest('#5489 Program All and Program Device: the FPGA, then the Uno on the board picked; Skip; Portuguese; the browser edition', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  await makeProject(env, { name: 'SysProg', template: 'uart-avr' });
  built('SysProg');
  // (its Uno's .hex given: no .asm to assemble, #5933, as test/system-program-server.test.js's)
  await env.server.api('DELETE', `/api/projects/SysProg/file?path=${encodeURIComponent('uno/hello.asm')}`);
  const bit = path.join(env.server.workspace, 'SysProg/build/nodes/fpga/build');
  fs.mkdirSync(bit, { recursive: true });
  fs.writeFileSync(path.join(bit, 'uart.bit'), makeBit({ design: 'uart.ncd;UserID=0xFFFFFFFF' }));
  await page.openProject('SysProg');
  await page.leftTab('design');
  // (the project its bench, its top row, #6834, #6877)
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the System\'s bench, its top row' });
  // (a node's Program Device before its Simulate Device, #5581; no Try it row between them, #8444)
  for (const [row, last, tail] of [['fpga', 'Program Device', ['Program Device', 'Simulate Device']], ['uno', 'Program', ['Program', 'Simulate Device']], ['SysProg', 'Program All', ['Program All']]]) {
    await page.treeRow('#hier', row, { exact: true });
    await page.waitFor((last) => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === last), [last], { what: `${row}'s processes` });
    assert.deepEqual((await procs(page)).slice(-tail.length), tail, row);
  }
  // Program All: the Uno's board asked, the second picked
  await page.treeRow('#procs', 'Program All', { exact: true, dbl: true });
  await dlg(page);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .sys-pick-board option')].map((o) => o.textContent)),
    // (the FPGA's own board not offered, #11752)
    ['USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)', 'USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)']);
  await page.eval(() => { const s = document.querySelector('.dlg .sys-pick-board'); s.value = 'B2'; });
  await press(page, 'Program');
  await page.waitConsole(/^Process "Program All" completed successfully$/m, { timeout: 60000 });
  let all = await lines(page);
  // (each board in turn, what its programmer said, arduino-cli's too, then the summary, #6651)
  const order = ['fpga: programming build/nodes/fpga/build/uart.bit.', 'fpga: programmed.', 'uno: programming uno/build/hello.hex.', 'avrdude: 2 bytes of flash verified', 'uno: programmed.',
    'Program summary (each board in turn):', '  fpga: programmed, build/nodes/fpga/build/uart.bit by djtgcfg on USB 1443:0007, serial D1 (Digilent USB Device)',
    '  uno: programmed, uno/build/hello.hex by arduino-cli upload on USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)',
    'Program: 2 device(s) programmed (fpga, uno), 0 failed, 0 not programmed.'];
  assert.deepEqual(all.filter((l) => order.includes(l)), order, all.join('\n'));
  assert.deepEqual(all.filter((l) => /^(WARNING|ERROR)/.test(l)), [
    'WARNING: fpga: out of date (its last build left no record of its sources): its last build is programmed',
    'WARNING: uno: its board chosen by hand: USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)']);
  assert.match(fs.readFileSync(path.join(dir, 'prog.log'), 'utf8'), /^djtgcfg prog -d SN:D1 -i 0 -f .*uart\.bit$/m);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'uploads.json'), 'utf8')).at(-1)[4], '/dev/cu.usbmodem102');
  // Program Device of the Uno, Skip: not programmed
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Program'), [], { what: 'the Uno\'s processes' });
  await page.treeRow('#procs', 'Program', { exact: true, dbl: true });
  await dlg(page);
  await press(page, 'Skip');
  await page.waitConsole(/^Process failed: the device\(s\) uno not programmed$/m, { timeout: 30000 });
  all = await lines(page);
  assert.ok(all.includes('ERROR: uno: not programmed: 2 connected boards could be it (USB 2341:0043, serial A1 (port /dev/cu.usbmodem101); USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)): give it its board\'s serial number'), all.join('\n'));
  // Portuguese
  await page.treeRow('#hier', 'SysProg', { exact: true });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Programar Tudo'), [], { what: 'Portuguese' });
  // (what Program said, Silinx's own lines drawn in Portuguese, its programmers' as they wrote them, #10298)
  const pt = await lines(page);
  const drawn = ['Plano de programação (primeiro as FPGAs, depois os microcontroladores):',
    '  uno: uno/build/hello.hex em USB 2341:0043, número de série B2 (porta /dev/cu.usbmodem102), pelo avrdude (arduino-cli upload)',
    'WARNING: uno: a sua placa escolhida à mão: USB 2341:0043, número de série B2 (porta /dev/cu.usbmodem102)',
    'uno: a programar uno/build/hello.hex.', 'avrdude: 2 bytes of flash verified', 'uno: programado.', 'Resumo da programação (cada placa por sua vez):',
    '  uno: programado, uno/build/hello.hex por arduino-cli upload em USB 2341:0043, número de série B2 (porta /dev/cu.usbmodem102)',
    'Programar: 2 dispositivo(s) programado(s) (fpga, uno), 0 falhado(s), 0 não programado(s).',
    'Programar: 0 dispositivo(s) programado(s), 0 falhado(s), 1 não programado(s) (uno).'];
  assert.deepEqual(pt.filter((l) => drawn.includes(l) && l !== drawn[0] && l !== drawn[6]), drawn.filter((l) => l !== drawn[0] && l !== drawn[6]), pt.join('\n'));
  for (const l of [drawn[0], drawn[6]]) assert.equal(pt.filter((x) => x === l).length, 2, l);
  assert.deepEqual(pt.filter((l) => /\b(?:programmed|Program (?:plan|summary)|serial number)\b/.test(l)), [], 'none of Program\'s own lines left in English');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // the browser edition (#5448): the Uno over Web Serial, a simulated Optiboot; the FPGA device over WebUSB (#7984,
  // test/ui/bench-fpga-browser), here in a browser with none: refused, why said
  await page.eval(FAKE_SERIAL);
  await page.eval(() => Object.defineProperty(navigator, 'usb', { value: undefined, configurable: true }));
  await page.eval(browserEdition, true);   // (its GitHub sign-in stubbed: the Git menu, #7174)
  await page.treeRow('#procs', 'Program All', { exact: true, dbl: true });
  await page.waitConsole(/^Process failed: the device\(s\) fpga not programmed$/m, { timeout: 30000 });
  all = await lines(page);
  const web = [`ERROR: fpga: not programmed: ${NO_WEBUSB}`,
    'uno: loading uno/build/hello.hex (HEX bytes) on USB 2341:0043 through its bootloader (STK500, 115200 baud, Web Serial).'];
  const n = await page.eval(() => window.__fw.size);
  assert.deepEqual(all.filter((l) => /^(ERROR: [a-z]\w*: |uno: |Program: )/.test(l)).slice(-6), [web[0], web[1].replace('HEX', n),
    `uno: ${Math.ceil(n / 128)} page(s) written.`, `uno: ${Math.ceil(n / 128)} page(s) verified.`,
    `uno: programmed (${n} bytes, ${Math.ceil(n / 128)} page(s) of 128, verified); its program runs.`, 'Program: 1 device(s) programmed (uno), 0 failed, 1 not programmed (fpga).']);
  // (its summary, #6651)
  assert.deepEqual(all.slice(all.lastIndexOf('Program summary (each board in turn):'), all.lastIndexOf('Program summary (each board in turn):') + 3), ['Program summary (each board in turn):',
    `  fpga: not programmed: ${web[0].replace(/^ERROR: fpga: not programmed: /, '')}`, '  uno: programmed, uno/build/hello.hex by Web Serial (its bootloader)']);
  assert.deepEqual(await page.eval(() => [window.__boot.started, [...window.__boot.flash.subarray(0, window.__fw.size)].join() === [...window.__fw.bytes].join(), window.__port.opens[0].baudRate]), [1, true, 115200]);
  await page.eval(browserEdition, false);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#5448 Program Device of an Uno the local server does not see: Web Serial chosen, its .hex loaded through the simulated bootloader; Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;
  fs.writeFileSync(path.join(dir, 'arduino-ports.json'), '[]');
  fs.writeFileSync(path.join(dir, 'usb-devices.json'), '[]');
  await makeProject(env, { name: 'SysWeb', template: 'uart-avr' });
  built('SysWeb');
  await page.openProject('SysWeb');
  await page.leftTab('design');
  // (the project its bench, its top row, #6834, #6877)
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the System\'s bench, its top row' });
  await page.eval(FAKE_SERIAL);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Programar'), [], { what: 'the Uno\'s processes' });
  await page.treeRow('#procs', 'Programar', { exact: true, dbl: true });
  await page.waitFor(() => document.querySelector('.dlg .dlg-title span')?.textContent === 'Escolher a Placa', [], { what: 'Escolher a Placa' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .dlg-buttons button')].map((b) => b.textContent)), ['Web Serial…', 'Saltar']);
  assert.equal(await page.eval(() => document.querySelector('.dlg p:last-child').textContent), 'O servidor local não encontrou nenhuma placa ligada.');
  await press(page, 'Web Serial…');
  await page.waitConsole(/completed successfully(?! with)|concluído com sucesso/m, { timeout: 30000 });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  const all = await lines(page);
  assert.ok(all.includes('Program: 1 device(s) programmed (uno), 0 failed, 0 not programmed.'), all.join('\n'));
  assert.deepEqual(all.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(await page.eval(() => [window.__boot.started, [...window.__boot.flash.subarray(0, window.__fw.size)].join() === [...window.__fw.bytes].join(), window.__asked.filters.length]), [1, true, 5]);
  // (a board that answers nothing: said, the run failed)
  await page.eval(() => { window.__boot.reset = () => {}; window.__boot.running = false; window.__port.closed = 0; });
  await page.treeRow('#procs', 'Program', { exact: true, dbl: true });
  await dlg(page);
  await press(page, 'Web Serial…');
  await page.waitConsole(/^Process failed: the device\(s\) uno not programmed$/m, { timeout: 60000 });
  assert.ok((await lines(page)).includes('ERROR: uno: no bootloader answered after 10 tries (the bootloader did not answer): is it the board\'s port, and its bootloader at this baud rate?'));
  assert.equal(await page.eval(() => window.__port.closed), 1, 'the port closed');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#6236 an untrusted project\'s Program Device and Program All refused before any port is asked for: the local server\'s Web Serial and the browser edition\'s; its Trust Project button; Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;
  fs.writeFileSync(path.join(dir, 'arduino-ports.json'), '[]');
  fs.writeFileSync(path.join(dir, 'usb-devices.json'), '[]');
  await makeProject(env, { name: 'SysTrust', template: 'uart-avr' });
  built('SysTrust');
  // (marked as from outside, as an import marks it)
  const file = path.join(env.server.workspace, 'SysTrust/silinx.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), trusted: false }, null, 2));
  await page.openProject('SysTrust');
  await page.leftTab('design');
  // (the project its bench, its top row, #6834, #6877)
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the System\'s bench, its top row' });
  await page.eval(FAKE_SERIAL);
  const refusal = 'project \'SysTrust\' came from outside (imported): programming the boards runs only once you trust it (Trust Project, in the console when the project opens)';
  const errs = async () => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
  // the Errors tab's rows (#4589): the message and its Trust Project button's label (null: none)
  const errorRows = (page) => page.eval(() => [...document.querySelectorAll('#console-errors .diag')].map((r) => [r.querySelector('span[data-no-i18n]').textContent, r.querySelector('.ln-trust')?.textContent ?? null]));
  // the local server's Program Device of an Uno it does not see (Web Serial offered to an untrusted project before #6236)
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Program'), [], { what: 'the Uno\'s processes' });
  await page.treeRow('#procs', 'Program', { exact: true, dbl: true });
  await page.waitConsole(/^ERROR: Program \(uno\): project 'SysTrust'/m, { timeout: 30000 });
  assert.deepEqual(await errs(page), [`ERROR: Program (uno): ${refusal}`]);
  // the browser edition's Program All (the browser edition's GitHub sign-in a stand-in: the project's git status, read
  // since it opened, may come back meanwhile and draw the Collaboration tab's menu)
  await page.eval(browserEdition, true);
  await page.treeRow('#hier', 'SysTrust', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Program All'), [], { what: 'the System\'s processes' });
  await page.treeRow('#procs', 'Program All', { exact: true, dbl: true });
  await page.waitConsole(/^ERROR: Program All: project 'SysTrust'/m, { timeout: 30000 });
  await page.eval(browserEdition, false);
  // (the first refusal, right after the project's notice, shares its button, #4583; the second, after the first, its own)
  assert.deepEqual(await errs(page), [`ERROR: Program (uno): ${refusal}`, `ERROR: Program All: ${refusal} Trust Project`]);
  await page.waitFor(() => document.querySelectorAll('#console-errors .diag').length === 2, [], { what: 'the Errors tab\'s rows' });
  assert.deepEqual(await errorRows(page), [[`Program (uno): ${refusal}`, 'Trust Project'], [`Program All: ${refusal}`, 'Trust Project']]);
  // no dialog, no port asked for, the bootloader never reached
  assert.deepEqual(await page.eval(() => [!!document.querySelector('.dlg'), window.__asked ?? null, window.__boot.started]), [false, null, 0]);
  // in Portuguese: the button's label
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => [...document.querySelectorAll('#console-errors .ln-trust')].map((b) => b.textContent).join() === 'Confiar no Projeto,Confiar no Projeto', [], { what: 'Portuguese' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#7925 Program with no device chosen on a bench of two: asked which (each device, or every one), none programmed on its own; Cancel programs nothing; the Uno picked programmed alone', E, async (page) => {
  if (process.platform === 'win32') return;
  // (two Unos connected again: the tests before take them away)
  const port = (s, a) => ({ port: { address: a, properties: { vid: '0x2341', pid: '0x0043', serialNumber: s } } });
  fs.writeFileSync(path.join(dir, 'arduino-ports.json'), JSON.stringify([port('A1', '/dev/cu.usbmodem101'), port('B2', '/dev/cu.usbmodem102')]));
  fs.writeFileSync(path.join(dir, 'usb-devices.json'), JSON.stringify([{ vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device' }]));
  await makeProject(env, { name: 'AskProg', template: 'uart-avr' });
  built('AskProg');
  await env.server.api('DELETE', `/api/projects/AskProg/file?path=${encodeURIComponent('uno/hello.asm')}`);
  await page.openProject('AskProg');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the bench, its top row' });
  const uploaded = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'uploads.json'), 'utf8')).length; } catch { return 0; } };
  const before0 = uploaded();
  const ask = async () => {
    await page.eval(() => document.querySelector('#toolbar [data-cmd=impact]').click());
    await page.waitFor(() => document.querySelector('.dlg .dlg-title span')?.textContent === 'Program', [], { what: 'Program\'s choice of a device' });
    return page.eval(() => [...document.querySelectorAll('.dlg select[data-program=device] option')].map((o) => [o.value, o.textContent]));
  };
  assert.deepEqual(await ask(), [['uno', 'uno'], ['fpga', 'fpga'], ['*', 'Every device (Program All)']]);
  assert.equal(await page.eval(() => !!document.querySelector('.doc-tab[data-id=impact], [data-doc=impact]')), false, 'no iMPACT page opened');
  await press(page, 'Cancel');
  assert.equal(uploaded(), before0, 'nothing programmed');
  await ask();
  await page.eval(() => { document.querySelector('.dlg select[data-program=device]').value = 'uno'; });
  await press(page, 'Program');
  await page.waitFor(() => document.querySelector('.dlg .dlg-title span')?.textContent === 'Choose the Board', [], { what: 'Choose the Board' });
  await page.eval(() => { document.querySelector('.dlg .sys-pick-board').value = 'A1'; });
  await press(page, 'Program');
  await page.waitConsole(/^Process "Program Device \(uno\)" completed successfully$/m, { timeout: 60000 });
  assert.equal(uploaded(), before0 + 1, 'the Uno programmed');
  assert.equal((await lines(page)).some((l) => /fpga: programm/.test(l)), false, 'the FPGA not programmed');
  // (in Portuguese)
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.eval(() => document.querySelector('#toolbar [data-cmd=impact]').click());
  await page.waitFor(() => document.querySelector('.dlg .dlg-title span')?.textContent === 'Programar', [], { what: 'Programar' });
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg .form-grid label').textContent, document.querySelector('.dlg select[data-program=device] option[value="*"]').textContent, [...document.querySelectorAll('.dlg .dlg-buttons button')].map((b) => b.textContent)]),
    ['Dispositivo:', 'Todos os dispositivos (Programar Tudo)', ['Programar', 'Cancelar']]);
  await press(page, 'Cancelar');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
});

uiTest('#11752 Program All of two Unos: the board picked for the first is not offered for the second, each programmed on its own', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  await makeProject(env, { name: 'TwoUnos', start: 'multi' });
  const root = path.join(env.server.workspace, 'TwoUnos'), part = (id, label, x) => ({ id, type: 'arduino-uno', x, y: 0, label });
  fs.writeFileSync(path.join(root, 'bench.circ.json'), JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [part('A1', 'ua', 0), part('A2', 'ub', 300)], wires: [] }));
  for (const [d, k] of [['ua', 1], ['ub', 2]]) { fs.mkdirSync(path.join(root, d), { recursive: true }); fs.writeFileSync(path.join(root, d, 'main.asm'), `ldi r16, ${k}\nl: rjmp l\n`); }
  fs.rmSync(path.join(dir, 'uploads.json'), { force: true });
  await page.openProject('TwoUnos');
  await page.leftTab('design');
  await page.treeRow('#hier', 'TwoUnos', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Program All'), [], { what: 'Program All' });
  await page.treeRow('#procs', 'Program All', { exact: true, dbl: true });
  const A = 'USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)', B = 'USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)';
  const D = 'USB 1443:0007, serial D1 (Digilent USB Device)';
  // (an Uno's boards first, the Digilent one after, #11768)
  for (const [id, offered, pick] of [['ua', [A, B, D], 'A1'], ['ub', [B, D], 'B2']]) {
    await page.waitFor((id) => [...document.querySelectorAll('.dlg p')].some((p) => p.textContent === `The board to program ${id} on:`), [id], { what: `${id}'s Choose the Board`, timeout: 30000 });
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .sys-pick-board option')].map((o) => o.textContent)), offered, id);
    assert.equal(await page.eval(() => document.querySelector('.dlg .sys-pick-board').value), pick, `${id}: the first of its kind chosen`);
    await page.eval((v) => { document.querySelector('.dlg .sys-pick-board').value = v; }, pick);
    await press(page, 'Program');
  }
  await page.waitConsole(/^Process "Program All" completed successfully$/m, { timeout: 60000 });
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), [`WARNING: ua: its board chosen by hand: ${A}`, `WARNING: ub: its board chosen by hand: ${B}`]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'uploads.json'), 'utf8')).map((a) => [a[4], path.relative(fs.realpathSync(root), fs.realpathSync(a[6]))]), [['/dev/cu.usbmodem101', 'ua/build/main.hex'], ['/dev/cu.usbmodem102', 'ub/build/main.hex']]);
});
