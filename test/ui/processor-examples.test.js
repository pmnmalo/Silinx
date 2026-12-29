// UI: the processor boards' examples in New Project (#5874: core/examples.js PROCESSOR_EXAMPLES, web/js/processor-new.js):
// the Board card's Board Type chooses Start from's examples (FPGA's the FPGA boards', each processor's its own: the
// Explorer 16/32's the FPGA examples' designs, the others none yet); an example chosen, its summary; Finish: the project
// made and opened, its board, its program opened, the console's line; each of the Explorer's examples made; in
// Portuguese; uart-arduino emulated, its USB serial terminal there with its shield (#6171, #6172). Both interfaces, no
// warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { tryDeviceOnBench } from './try-device.js';
import { PROCESSOR_EXAMPLES } from '../../core/examples.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const L = {
  en: { next: 'Next >', finish: 'Finish', cancel: 'Cancel', file: 'File', item: 'New Project…' },
  pt: { next: 'Seguinte >', finish: 'Concluir', cancel: 'Cancelar', file: 'Ficheiro', item: 'Novo Projeto…' },
};
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR|AVISO|ERRO/.test(l));
const START = '.dlg-overlay .wiz-main select';
// Start from's options offered: their values, or their texts
const startFrom = (page, what = 'value') => page.eval((s, w) => [...document.querySelector(s).options].filter(o => !o.hidden).map(o => (w === 'value' ? o.value : o.textContent)), START, what);
// (the settings' labels shown: the page's grids but the first, the name's, #6143)
const shownLabels = page => page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid')].slice(1).flatMap(g => [...g.querySelectorAll(':scope > label')]).filter(l => l.style.display !== 'none').map(l => l.textContent));
// New Project up to its name page, the Board card's Board Type `type`
async function toName(page, type, l = L.en) {
  await page.menu(l.file, l.item).catch(() => page.menu(l.file, L.en.item));
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.fill('.dlg-overlay .board-type', type);
  await page.dialogButton(l.next);
  await page.waitFor(s => !!document.querySelector(s), [START], { what: 'its name page' });
}
const cancel = async (page, l = L.en) => { await page.dialogButton(l.cancel); await page.waitNoDialog(); };
// the project `name` made from the `example` of the Board Type `type` (the Explorer 16/32's by default), opened, its
// program's tab `tab` open
async function make(page, { name, example, tab, l = L.en, type = 'pic24' }) {
  await toName(page, type, l);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill(START, example);
  const labels = await shownLabels(page);
  await page.dialogButton(l.next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });   // (after the name's check, #6143)
  const summary = await page.eval(() => document.querySelector('.dlg-overlay pre').textContent);
  await page.eval(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await page.dialogButton(l.finish);
  await page.waitNoDialog();
  await page.waitFor(n => window.Silinx.project?.name === n && document.querySelector('#hier .row'), [name], { what: `${name} open` });
  // (made and opened: its toast, after its program and its bench, #6786, so that nothing opens over what the test opens next)
  await page.waitFor(n => [...document.querySelectorAll('.toast')].some(t => t.textContent.includes(n)), [name], { what: `${name} made`, timeout: 30000 });
  await page.waitFor(t => [...document.querySelectorAll('.tab, .doc-tab')].some(x => x.textContent.includes(t)), [tab], { what: `its ${tab} open` });
  return { labels, summary, project: await page.eval(() => window.Silinx.project) };
}

uiTest('#5874 New Project: Start from\'s examples by Board Type: the FPGA\'s; the Explorer 16/32\'s the FPGA examples\' designs; the other processors\' none yet', E, async (page) => {
  await toName(page, 'fpga');
  const fpga = await startFrom(page);
  assert.ok(fpga.includes('gates-fpga') && fpga.includes('lock-fpga') && !fpga.some(v => /-pic24$/.test(v) || v === 'uart-avr'), fpga.join());
  await cancel(page);
  // (each type's first board chosen: its own examples, the ESP32 DevKitC's not the S3's nor the C3's, #6645; the Nucleo's not
  // the Blue Pill's, #6647; the G2ET's not the FR2433's, #6648; the PICDEM 2 Plus's not the PICDEM 4's, #10325; the Uno's not the Uno R4's, #10124)
  for (const [type, all] of Object.entries(PROCESSOR_EXAMPLES)) {
    const names = all.filter(n => !/-(esp32[sc]3|nano33ble|devkitv1|xiaoc3|xiaos3|d1mini|nodemcu|supermini|nanoesp32|nucleof446|bluepill|blackpill|fr2433|picdem4|unor4|unor4wifi)$/.test(n));
    await toName(page, type);
    assert.deepEqual(await startFrom(page), ['empty', ...names], type);
    assert.deepEqual(await startFrom(page, 'text'), ['Empty project', ...names.map(n => `Example: ${n}`)]);
    await cancel(page);
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5874 New Project from clock-pic24: its summary, the project on the Explorer 16/32, its C opened, the console\'s line', E, async (page) => {
  const r = await make(page, { name: 'ClockEx', example: 'clock-pic24', tab: 'clock.c' });
  assert.deepEqual(r.labels, ['Evaluation Development Board:']);
  assert.equal(r.summary, 'Project Navigator will create a new project with the following specifications.\n\n'
    + 'Project:\n  Project Name: ClockEx\n  Template:     clock-pic24\n  Start with:   Single device\n\nBoard:\n  Board:        Explorer 16/32\n  Processor:    PIC24FJ1024GB610');
  assert.deepEqual([r.project.board, (r.project.onBench ?? []).map((d) => d.kind).join()], ['explorer-1632', 'mcu']);
  // (its source before the firmware made from it, #6314)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent).join() === 'ClockEx,pic,clock.c,explorer.c,explorer.h,clock.hex', [], { what: 'its rows' });   // (its board on its bench, #6477, holding it alone: no row of its own, #6569)
  assert.ok((await page.consoleText()).includes('Project \'ClockEx\' made from the example clock-pic24 for the Explorer 16/32: its firmware pic/build/clock.hex.'));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5874 New Project from each of the Explorer 16/32\'s other examples: blinky, traffic, stopwatch, lock', E, async (page) => {
  for (const d of ['blinky', 'traffic', 'stopwatch', 'lock']) {
    const r = await make(page, { name: `${d}Ex`, example: `${d}-pic24`, tab: `${d}.c` });
    assert.equal(r.project.board, 'explorer-1632', d);
    assert.ok((await page.consoleText()).includes(`Project '${d}Ex' made from the example ${d}-pic24 for the Explorer 16/32: its firmware pic/build/${d}.hex.`), d);
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#11044 New Project from clock-dspic33: its board, its C opened, the console\'s line; the four others made', E, async (page) => {
  const r = await make(page, { name: 'DspClock', example: 'clock-dspic33', tab: 'clock.c', type: 'dspic33' });
  assert.ok(r.summary.endsWith('Board:\n  Board:        Explorer 16/32 (dsPIC33EP512MU810)\n  Processor:    dsPIC33EP512MU810'), r.summary);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent).join() === 'DspClock,dspic,clock.c,explorer.c,explorer.h,clock.hex', [], { what: 'its rows' });
  assert.ok((await page.consoleText()).includes('Project \'DspClock\' made from the example clock-dspic33 for the Explorer 16/32 (dsPIC33EP512MU810): its firmware dspic/build/clock.hex.'));
  for (const d of ['blinky', 'traffic', 'stopwatch', 'lock']) assert.equal((await make(page, { name: `Dsp${d}`, example: `${d}-dspic33`, tab: `${d}.c`, type: 'dspic33' })).project.board, 'explorer-1632-dspic33', d);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#11103 New Project from clock-pic32: its board, its C opened, the console\'s line; the four others made', E, async (page) => {
  const r = await make(page, { name: 'PicClock', example: 'clock-pic32', tab: 'clock.c', type: 'pic32' });
  assert.ok(r.summary.endsWith('Board:\n  Board:        Explorer 16/32 (PIC32MX360F512L)\n  Processor:    PIC32MX360F512L'), r.summary);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent).join() === 'PicClock,pic32,clock.c,explorer.c,explorer.h,clock.hex', [], { what: 'its rows' });
  assert.ok((await page.consoleText()).includes('Project \'PicClock\' made from the example clock-pic32 for the Explorer 16/32 (PIC32MX360F512L): its firmware pic32/build/clock.hex.'));
  for (const d of ['blinky', 'traffic', 'stopwatch', 'lock']) assert.equal((await make(page, { name: `Mx${d}`, example: `${d}-pic32`, tab: `${d}.c`, type: 'pic32' })).project.board, 'explorer-1632-pic32', d);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5874 in Portuguese: Start from\'s examples, the summary\'s template, the console\'s line', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await toName(page, 'pic24', L.pt);
    assert.deepEqual(await startFrom(page, 'text'), ['Projeto vazio', ...PROCESSOR_EXAMPLES.pic24.map(n => `Exemplo: ${n}`)]);
    await cancel(page, L.pt);
    const r = await make(page, { name: 'LockPt', example: 'lock-pic24', tab: 'lock.c', l: L.pt });
    assert.ok(r.summary.includes('lock-pic24'), r.summary);
    await page.waitFor(() => /Projeto 'LockPt' criado a partir do exemplo lock-pic24 para a Explorer 16\/32: o seu firmware pic\/build\/lock\.hex\./.test(window.__console()), [], { what: 'its line' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5874 New Project from uart-pico: the Pico with its shield (the project row its bench, the board under it, #6314, #6834), its main.py opened, the console\'s line', E, async (page) => {
  const r = await make(page, { name: 'UartPico', example: 'uart-pico', tab: 'main.py', type: 'rp2040' });
  assert.deepEqual([r.project.board, r.project.system], ['pico', { simulate: { stimulus: 'uart.stim.json', ms: 1200 } }]);
  assert.ok(!r.summary.includes('Python:'), r.summary);
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the project row its bench' });
  // (its rows: the project's, its bench, its circuit one row, the board's node under it and its program: no shield folder
  // row, no file row bench.circ.json, #6158, #6212, #6314)
  const rows = await page.eval(() => [...document.querySelectorAll('#hier .row')].map(r => `${r.querySelector('.lbl')?.textContent.trim()} ${r.querySelector('.meta')?.textContent.trim() || ''}`.trim()));
  assert.deepEqual(rows, ['UartPico', 'pico (Raspberry Pi Pico)', 'main.py']);
  assert.ok((await page.consoleText()).includes('Project \'UartPico\' made from the example uart-pico for the Raspberry Pi Pico: its firmware pico/main.py.'));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6171 #6172 New Project from uart-arduino: the Uno with its shield, its sketch opened; Try it: its USB serial terminal there with the shield, a line typed echoed, LD0..LD7 its last character', E, async (page) => {
  const r = await make(page, { name: 'UartUno', example: 'uart-arduino', tab: 'uart.ino', type: 'avr' });
  assert.deepEqual([r.project.board, r.project.system], ['arduino-uno', { simulate: { stimulus: 'uart.stim.json', ms: 600 } }]);
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(l => l.textContent.trim() === 'Simulate Device'), [], { what: 'its processes' });   // (no Try it row, #8444)
  // (its row's Try it, on the bench's drawing, #8372, #8503: its USB serial terminal in its Try it panel)
  await tryDeviceOnBench(page, 'uno');
  const term = '.doc:not([hidden]) .circ-simbar .sys-term-out[data-term="uno.usb"]';
  await page.waitFor((t) => document.querySelector('.doc:not([hidden]) .circ-simbar .sysemu-run')?.textContent.includes('⏸') && document.querySelector(t), [term], { what: 'running, its terminal', timeout: 60000 });
  assert.equal(await page.eval(t => document.querySelector(t).closest('.sys-term').querySelector('.sys-term-cap span').textContent, term), 'uno · Serial (USB) · 9600 8N1');
  // (once its setup() is done, Serial begun: the LCD's first row; what comes before is lost, as on the board)
  await page.waitFor(() => window.Silinx.active.circuitEditor.sim().lcds()?.LCD1?.lines[0] === 'Received 00     ', [], { what: 'its LCD', timeout: 30000 });
  await page.eval(t => { const i = document.querySelector(t).closest('.sys-term').querySelector('.sys-term-in'); i.value = 'ab'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, term);
  await page.waitFor(t => document.querySelector(t)?.textContent.startsWith('ab'), [term], { what: 'the echo', timeout: 30000 });
  // ('\n' the last character, 0x0A: LD1, LD3)
  await page.waitFor(() => { const l = window.Silinx.active.circuitEditor.sim().leds(); return l && Object.keys(l).filter(k => l[k] === 'on').join() === 'LD1,LD3'; }, [], { what: 'LD1, LD3', timeout: 30000 });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await warnings(page), []);
});
