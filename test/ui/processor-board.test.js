// UI: a single device project for a processor board alone (#5756, roadmap #5753: web/js/processor-new.js, core/processor-board.js):
// New Project's Board card, its board list's processor boards; a Pico chosen, the FPGA's fields hidden, its Python firmware
// shown; the summary; Finish: the project made and opened, its starter firmware open, the Design pane's top row its board
// (no System row), the board's processes (Emulate Node…), the console's line; an Arduino, its blink's source opened; in
// Portuguese; a new one bench only (#7735: its board alone on its bench, no System document), its starter a template, its
// Python firmware the preferences' default. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const L = {
  en: { next: 'Next >', finish: 'Finish', cancel: 'Cancel', file: 'File', item: 'New Project…' },
  pt: { next: 'Seguinte >', finish: 'Concluir', cancel: 'Cancelar', file: 'Ficheiro', item: 'Novo Projeto…' },
};
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
// (the settings' labels shown: the page's grids but the first, the name's, #6143)
const shownLabels = page => page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid')].slice(1).flatMap(g => [...g.querySelectorAll(':scope > label')]).filter(l => l.style.display !== 'none').map(l => l.textContent));
// the Board card's Board Type: shown (hidden in its place for another card), its options (its value, its text)
const typeRow = page => page.eval(() => { const r = document.querySelector('.dlg-overlay .board-type-row'); return { shown: r.style.display !== 'none' && getComputedStyle(r).visibility !== 'hidden', label: r.firstChild.textContent, types: [...r.querySelectorAll('option')].map(o => [o.value, o.textContent]) }; });
const TYPES = [['fpga', 'FPGA'], ['avr', 'Arduino'], ['pic24', 'PIC24'], ['dspic33', 'dsPIC33'], ['pic32', 'PIC32'], ['pic16', 'PIC16'], ['rp2040', 'Raspberry Pi Pico'], ['esp32', 'ESP32'], ['nrf52', 'micro:bit'], ['stm32', 'STM32'], ['msp430', 'MSP430 LaunchPad']];
// the board list's options offered on the Create New Project page (its settings too, #6143)
const offered = async page => {
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].some(l => ['Evaluation Development Board:', 'Placa de Desenvolvimento:'].includes(l.textContent)), [], { what: 'the board\'s field' });
  return page.eval(() => [...[...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(l => ['Evaluation Development Board:', 'Placa de Desenvolvimento:'].includes(l.textContent)).nextElementSibling.options].filter(o => !o.hidden).map(o => o.value));
};
// New Project up to its settings, the Create New Project page's (#6143), the Board card's of the Board Type `type` (`l`:
// the language's buttons)
async function toSettings(page, name, l, type = 'fpga') {
  await page.menu(l.file, l.item).catch(() => page.menu(l.file, L.en.item));
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  if (type !== 'fpga') await page.fill('.dlg-overlay .board-type', type);
  await page.dialogButton(l.next);
  await page.waitFor(() => ['Create New Project', 'Criar Novo Projeto'].includes(document.querySelector('.dlg-overlay .wiz-main h3')?.textContent), [], { what: 'Create New Project' });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
}
// (the board's select, by its label: after Start from's on the same page)
const board = async (page, id) => page.fill('.dlg-overlay .wiz-main select', id, { index: await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(l => ['Evaluation Development Board:', 'Placa de Desenvolvimento:'].includes(l.textContent)).nextElementSibling)) });

uiTest('#5756 New Project: the Board card\'s Board Type; a Raspberry Pi Pico alone, its fields, its summary; its single device project opened, its board the top row', E, async (page) => {
  // (the Board card's Board Type: shown while Board is chosen, FPGA first; hidden for Circuit)
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  assert.deepEqual(await typeRow(page), { shown: true, label: 'Device Type:', types: TYPES });
  await page.click('.dlg-overlay .kind-card[data-start=circuit] input');
  assert.equal((await typeRow(page)).shown, false);
  await page.click('.dlg-overlay .kind-card[data-start=single] input');
  assert.equal((await typeRow(page)).shown, true);
  // (FPGA: the FPGA boards, no processor's)
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'PicoB');
  assert.ok((await offered(page)).includes('basys2') && !(await offered(page)).some(v => ['pico', 'arduino-uno'].includes(v)));
  // (back to the Board Type, Raspberry Pi Pico: the Picos alone, the first chosen; the FPGA's fields hidden; its examples
  // offered, on its shield, #5874)
  await page.dialogButton('< Back');
  await page.fill('.dlg-overlay .board-type', 'rp2040');
  await page.dialogButton('Next >');
  assert.deepEqual(await page.eval(() => [...document.querySelector('.dlg-overlay .wiz-main select').options].filter(o => !o.hidden).map(o => o.value)), ['empty', 'blinky-pico', 'traffic-pico', 'stopwatch-pico', 'clock-pico', 'lock-pico', 'uart-pico']);
  assert.deepEqual(await offered(page), ['pico', 'pico-w', 'pico2', 'pico2-w']);   // (the Pico 2, #6644; the Pico 2 W, #7038)
  assert.deepEqual(await shownLabels(page), ['Evaluation Development Board:', 'Python Firmware:']);
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });   // (after the name's check, #6143)
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay pre').textContent), 'Project Navigator will create a new project with the following specifications.\n\n'
    + 'Project:\n  Project Name: PicoB\n  Start with:   Single device\n\nBoard:\n  Board:        Raspberry Pi Pico\n  Processor:    RP2040\n\nFirmware:\n  Starter:      pico/main.py\n  Python:       MicroPython');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'PicoB' && document.querySelector('#hier .row'), [], { what: 'PicoB open' });
  const pj = await page.eval(() => window.Silinx.project);
  assert.deepEqual([pj.board, pj.onBench.map((d) => d.kind).join(), pj.top], ['pico', 'mcu', '']);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent).join() === 'PicoB,pico,main.py', [], { what: 'its rows' });   // (its bench holding its board alone: no row of its own, #6569)
  // (its firmware open; its board's row: its processes)
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /main\.py/.test(t.textContent)), [], { what: 'its main.py open' });
  await page.treeRow('#hier', 'pico');
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(e => e.textContent === 'Simulate Device'), [], { what: 'its processes' });   // (no Try it row, #8444)
  assert.ok((await page.consoleText()).includes('Project \'PicoB\' made for the Raspberry Pi Pico: its firmware pico/main.py, which blinks its LED.'));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5756 New Project: an Arduino Uno alone (the Arduino type: its six boards), its blink\'s source opened; an ESP32\'s type its one board', E, async (page) => {
  await toSettings(page, 'UnoB', L.en, 'avr');
  assert.deepEqual(await offered(page), ['arduino-uno', 'arduino-nano', 'arduino-pro-mini', 'arduino-pro-mini-3v3', 'arduino-mega', 'arduino-leonardo', 'pro-micro', 'pro-micro-3v3', 'nano-33-ble', 'uno-r4-minima', 'uno-r4-wifi']);
  assert.deepEqual(await shownLabels(page), ['Evaluation Development Board:']);
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'UnoB' && [...document.querySelectorAll('#hier .row .lbl')].some(e => e.textContent === 'uno'), [], { what: 'UnoB open' });
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /blink\.asm/.test(t.textContent)), [], { what: 'its blink.asm open' });
  assert.deepEqual(await warnings(page), []);
  // (an ESP32's: the DevKitC, the C3's and the S3's, #6645)
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.fill('.dlg-overlay .board-type', 'esp32');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'EspB');
  assert.deepEqual(await offered(page), ['esp32-devkitc', 'esp32-devkit-v1', 'esp32-c3-devkitm', 'esp32-s3-devkitc', 'xiao-esp32c3', 'xiao-esp32s3', 'esp32c3-supermini', 'nano-esp32', 'd1-mini', 'nodemcu-v1']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
});

uiTest('#5756 in Portuguese: the Board Type, the Python firmware\'s label, the console\'s line', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu(L.pt.file, L.pt.item).catch(() => page.menu(L.pt.file, L.en.item));
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    assert.deepEqual(await typeRow(page), { shown: true, label: 'Tipo de Dispositivo:', types: TYPES });
    await page.dialogButton(L.pt.cancel);
    await page.waitNoDialog();
    await toSettings(page, 'PicoPt', L.pt, 'rp2040');
    assert.deepEqual(await shownLabels(page), ['Placa de Desenvolvimento:', 'Firmware Python:']);
    // (a Pico W: MicroPython alone, no firmware to choose)
    await board(page, 'pico-w');
    assert.deepEqual(await shownLabels(page), ['Placa de Desenvolvimento:']);
    await page.dialogButton(L.pt.next);
    await page.dialogButton(L.pt.finish);
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'PicoPt', [], { what: 'PicoPt open' });
    await page.waitFor(() => /Projeto 'PicoPt' criado para a Raspberry Pi Pico W: o seu firmware picow\/main\.py, que faz piscar o seu LED\./.test(window.__console()), [], { what: 'its line' });
    assert.ok((await page.consoleText()).includes('Projeto "PicoPt" aberto (a placa Raspberry Pi Pico W).'));
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#7735 em português: a new Pico project bench only, no System document; its starter there; its Python firmware the preferences\' default (CircuitPython)', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { languages: { fpga: 'vhdl-93', python: 'circuitpython', c: 'c' } });
  await page.reload();   // (the preferences read again)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await toSettings(page, 'PicoBench', L.pt, 'rp2040');
    // (its Python firmware the default's, CircuitPython, the user's to change)
    await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].some((s) => s.value === 'circuitpython'), [], { what: 'CircuitPython chosen' });
    await page.dialogButton(L.pt.next);
    await page.dialogButton(L.pt.finish);
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'PicoBench', [], { what: 'PicoBench open' });
    await page.waitFor(() => /Projeto 'PicoBench' criado para a Raspberry Pi Pico: o seu firmware pico\/code\.py/.test(window.__console()), [], { what: 'its line' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    await env.server.api('PUT', '/api/toolchain', { languages: { fpga: 'vhdl-93', python: 'micropython', c: 'c' } });
  }
  // (on the disk: its bench, its board's part alone, its node; its starter; no .sys.json)
  const dir = path.join(env.server.workspace, 'PicoBench'), files = fs.readdirSync(dir, { recursive: true }).map(String).sort();
  assert.deepEqual(files.filter((f) => !f.startsWith('.')), ['bench.circ.json', 'pico', 'pico/code.py', 'silinx.json']);
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'bench.circ.json'), 'utf8'));
  assert.deepEqual(m.parts.map((p) => [p.type, p.label, p.runtime, p.firmware]), [['pico', 'pico', 'circuitpython', 'pico/code.py']]);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6104 #7896 New Project: an Explorer 16/32 alone, its starter main.c: the console\'s line says its Build makes its firmware; Portuguese', E, async (page) => {
  for (const [l, name, line, type = 'pic24'] of [
    [L.en, 'DspB', 'Project \'DspB\' made for the Explorer 16/32 (dsPIC33EP512MU810): its program dspic/main.c, which blinks its LED: Implement\'s Build makes its firmware dspic/build/dspic.hex.', 'dspic33'],   // (#11044)
    [L.pt, 'DspPt', 'Projeto \'DspPt\' criado para a Explorer 16/32 (dsPIC33EP512MU810): o seu programa dspic/main.c, que faz piscar o seu LED: o Construir da Implementação faz o seu firmware dspic/build/dspic.hex.', 'dspic33'],
    [L.en, 'PicB', 'Project \'PicB\' made for the Explorer 16/32: its program pic/main.c, which blinks its LED: Implement\'s Build makes its firmware pic/build/pic.hex.'],
    [L.pt, 'PicPt', 'Projeto \'PicPt\' criado para a Explorer 16/32: o seu programa pic/main.c, que faz piscar o seu LED: o Construir da Implementação faz o seu firmware pic/build/pic.hex.'],
  ]) {
    if (l === L.pt) await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    try {
      await toSettings(page, name, l, type);
      await page.dialogButton(l.next);
      await page.dialogButton(l.finish);
      await page.waitNoDialog();
      await page.waitFor((n) => window.Silinx.project?.name === n, [name], { what: `${name} open` });
      await page.waitFor((t) => window.__console().includes(t), [line], { what: 'its line' });
    } finally {
      await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    }
  }
  assert.deepEqual(await warnings(page), []);
});

// #7631: Open Project's row of a processor board's single device project (its embedded profile a System's too): its board, no
// FPGA device, not "Multi-device"
uiTest('#7631 #7925 Open Project: a processor board\'s project its board, no device, not its devices\' count', E, async (page) => {
  await makeProject(env, { name: 'PicoRow', template: 'blinky-pico' });
  const cells = () => page.eval(() => [...document.querySelectorAll('.dlg-overlay tr[data-project="PicoRow"] td')].slice(1, 3).map((c) => c.textContent));
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay tr[data-project="PicoRow"]'), [], { what: 'its row' });
  assert.deepEqual(await cells(), ['', 'pico']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), []);
});
