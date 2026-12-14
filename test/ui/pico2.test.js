// UI (#6644): the Raspberry Pi Pico 2. New Project's Board Type Raspberry Pi Pico offers it after the Pico and the Pico W
// (no Python firmware to choose: MicroPython); its summary (its RP2350); Finish: its single device project, its main.py open, its
// board the Design pane's top row, the console's line; Emulate Node draws it (the Pico's board, its RP2350, its
// silkscreen), its pads, its LED lit by GP25 as its starter blinks it on MicroPython's own firmware emulated (#7038: its
// note saying so; the firmware from the tests' shared folder, SILINX_RP2040_CACHE). In Portuguese. No warnings. (The
// Pico's examples on it: test/processor-examples-pico2.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';

// (MicroPython's firmware for the Pico 2 from the tests' shared folder, as the Pico's UI tests)
process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const L = {
  en: { next: 'Next >', finish: 'Finish', file: 'File', item: 'New Project…', board: 'Evaluation Development Board:', python: 'Python Firmware:',
    note: 'Raspberry Pi Pico 2 — pico2 · RP2350, MicroPython (its firmware on silinx-cortexm)' },
  pt: { next: 'Seguinte >', finish: 'Concluir', file: 'Ficheiro', item: 'Novo Projeto…', board: 'Placa de Desenvolvimento:', python: 'Firmware Python:',
    note: 'Raspberry Pi Pico 2 — pico2 · RP2350, MicroPython (o seu firmware no silinx-cortexm)' },
};
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
// the labels shown on the settings page
const shownLabels = page => page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid')].slice(1).flatMap(g => [...g.querySelectorAll(':scope > label')]).filter(l => l.style.display !== 'none').map(l => l.textContent));

// New Project of the Pico 2 (Board, Raspberry Pi Pico), `example` its Start from (or empty), in the language `l`
async function newPico2(page, name, l, example = 'empty') {
  await page.menu(l.file, l.item);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.fill('.dlg-overlay .board-type', 'rp2040');
  await page.dialogButton(l.next);
  await page.waitFor(() => ['Create New Project', 'Criar Novo Projeto'].includes(document.querySelector('.dlg-overlay .wiz-main h3')?.textContent), [], { what: 'Create New Project' });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  if (example !== 'empty') await page.fill('.dlg-overlay .wiz-main select', example);
  await page.waitFor((b) => !![...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === b), [l.board], { what: 'the board\'s field' });
  assert.deepEqual(await page.eval((b) => [...[...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === b).nextElementSibling.options].filter(o => !o.hidden).map(o => [o.value, o.textContent]), l.board),
    [['pico', 'Raspberry Pi Pico'], ['pico-w', 'Raspberry Pi Pico W'], ['pico2', 'Raspberry Pi Pico 2'], ['pico2-w', 'Raspberry Pi Pico 2 W']]);
  const index = await page.eval((b) => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === b).nextElementSibling), l.board);
  await page.fill('.dlg-overlay .wiz-main select', 'pico2', { index });
}

uiTest('#6644 New Project: the Raspberry Pi Pico 2 among the Picos; its summary; its single device project opened, its main.py, its board the top row; Portuguese', E, async (page) => {
  for (const [l, name] of [[L.en, 'PicoTwo'], [L.pt, 'PicoDois']]) {
    if (l === L.pt) await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    try {
      await newPico2(page, name, l);
      // (its Python firmware to choose, as the Pico's: MicroPython, its default, or CircuitPython, #7038)
      assert.deepEqual(await shownLabels(page), [l.board, l.python]);
      await page.dialogButton(l.next);
      await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });
      const summary = await page.eval(() => document.querySelector('.dlg-overlay pre').textContent);
      if (l === L.en) {
        assert.equal(summary, 'Project Navigator will create a new project with the following specifications.\n\n'
          + `Project:\n  Project Name: ${name}\n  Start with:   Single device\n\nBoard:\n  Board:        Raspberry Pi Pico 2\n  Processor:    RP2350\n\nFirmware:\n  Starter:      pico2/main.py\n  Python:       MicroPython`);
      } else assert.match(summary, /Raspberry Pi Pico 2\n[^\n]*RP2350\n/);
      await page.dialogButton(l.finish);
      await page.waitNoDialog();
      await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row'), [name], { what: `${name} open` });
      assert.deepEqual(await page.eval(() => [window.Silinx.project.board, (window.Silinx.project.onBench ?? []).map((d) => d.kind).join()]), ['pico2', 'mcu']);
      await page.waitFor((n) => [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent).join() === `${n},pico2,main.py`, [name], { what: 'its rows' });
      await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /main\.py/.test(t.textContent)), [], { what: 'its main.py open' });
      const said = l === L.en ? `Single device project '${name}' made for the Raspberry Pi Pico 2: its firmware pico2/main.py, which blinks its LED.`
        : `Projeto de dispositivo único '${name}' criado para a Raspberry Pi Pico 2: o seu firmware pico2/main.py, que faz piscar o seu LED.`;
      assert.ok((await page.consoleText()).includes(said), await page.consoleText());
    } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  }
  assert.deepEqual(await warnings(page), []);
}, { timeout: 240000 });

uiTest('#7038 New Project: a Pico 2 on CircuitPython (its Python Firmware), its code.py opened, the console\'s line; Portuguese', E, async (page) => {
  const l = L.pt;
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await newPico2(page, 'PicoDoisCp', l);
    const index = await page.eval((p) => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === p).nextElementSibling), l.python);
    assert.deepEqual(await page.eval((i) => [...document.querySelectorAll('.dlg-overlay .wiz-main select')[i].options].map(o => o.value), index), ['micropython', 'circuitpython']);
    await page.fill('.dlg-overlay .wiz-main select', 'circuitpython', { index });
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay pre').textContent), /pico2\/code\.py\n[^\n]*CircuitPython$/);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'PicoDoisCp' && [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent).join() === 'PicoDoisCp,pico2,code.py', [], { what: 'its rows' });
    await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /code\.py/.test(t.textContent)), [], { what: 'its code.py open' });
    assert.ok((await page.consoleText()).includes('Projeto de dispositivo único \'PicoDoisCp\' criado para a Raspberry Pi Pico 2: o seu firmware pico2/code.py, que faz piscar o seu LED.'), await page.consoleText());
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await warnings(page), []);
}, { timeout: 240000 });

uiTest('#7038 the Pico 2 W: New Project in Portuguese (MicroPython alone), its main.py; Try it draws it (its wireless module, its silkscreen, no LED of its pins), its note', E, async (page) => {
  const l = L.pt;
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu(l.file, l.item);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
    await page.fill('.dlg-overlay .board-type', 'rp2040');
    await page.dialogButton(l.next);
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'PicoDoisW');
    await page.waitFor((b) => !![...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === b), [l.board], { what: 'the board\'s field' });
    const index = await page.eval((b) => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === b).nextElementSibling), l.board);
    await page.fill('.dlg-overlay .wiz-main select', 'pico2-w', { index });
    assert.deepEqual(await shownLabels(page), [l.board], 'MicroPython alone, as the Pico W\'s');
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay pre').textContent), /Raspberry Pi Pico 2 W\n[^\n]*RP2350\n/);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'PicoDoisW' && [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent).join() === 'PicoDoisW,pico2w,main.py', [], { what: 'its rows' });
    await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /main\.py/.test(t.textContent)), [], { what: 'its main.py open' });
    await page.waitFor(() => document.querySelector('#console-log')?.textContent.includes('Projeto de dispositivo único \'PicoDoisW\' criado para a Raspberry Pi Pico 2 W: o seu firmware pico2w/main.py, que faz piscar o seu LED.'), [], { what: 'the console\'s line' });
    await page.treeRow('#hier', 'pico2w');
    // (its processes: no Experimentar row, #8444, its menu's; Emulate Node's before #8051 phase 5)
    await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(x => x.textContent.trim() === 'Simular o Nó'), [], { what: 'its processes' });
    // (in the System Emulator's view: its row's Try it runs on the bench's drawing since #8372, the view kept until #8372's phase 6)
    await page.eval(async () => (await import('/js/try-it.js')).tryIt({ node: { id: 'pico2w' } }, { emu: true }));
    const EMU = '.doc:not([hidden]) .sys-emu';
    await page.waitFor((e) => !!document.querySelector(`${e} [data-node=pico2w] .emu-pcb`), [EMU], { what: 'the board', timeout: 120000 });
    const drawn = await page.eval((e) => { const b = document.querySelector(`${e} [data-node=pico2w]`); return [b.querySelectorAll('.sys-pin').length, !!b.querySelector('.sys-pico-led'), b.querySelector('.emu-board-note').textContent, />RP2350</.test(b.innerHTML), />CYW43439</.test(b.innerHTML), />Raspberry Pi Pico 2 W</.test(b.innerHTML)]; }, EMU);
    assert.deepEqual(drawn, [26, false, 'Raspberry Pi Pico 2 W — pico2w · RP2350, MicroPython (o seu firmware no silinx-cortexm)', true, true, true]);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await warnings(page), []);
}, { timeout: 300000 });

uiTest('#6644 #7038 Try it draws the Pico 2: its pads, its LED lit by GP25 (its starter blinking it on MicroPython\'s firmware, emulated), its note; Portuguese', E, async (page) => {
  await newPico2(page, 'PicoEmu2', L.en);
  await page.dialogButton(L.en.next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });
  await page.dialogButton(L.en.finish);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'PicoEmu2' && window.Silinx.project.board === 'pico2', [], { what: 'PicoEmu2 open, on the Pico 2' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent).join() === 'PicoEmu2,pico2,main.py', [], { what: 'its rows' });
  await page.treeRow('#hier', 'pico2');
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(l => l.textContent.trim() === 'Simulate Node'), [], { what: 'its processes' });   // (no Try it row, #8444)
  // (in the System Emulator's view: its row's Try it runs on the bench's drawing since #8372, the view kept until #8372's phase 6)
  await page.eval(async () => (await import('/js/try-it.js')).tryIt({ node: { id: 'pico2' } }, { emu: true }));
  const EMU = '.doc:not([hidden]) .sys-emu';
  await page.waitFor((e) => !!document.querySelector(`${e} [data-node=pico2] .emu-pcb`), [EMU], { what: 'the board', timeout: 120000 });
  const drawn = await page.eval((e) => { const b = document.querySelector(`${e} [data-node=pico2]`); return [b.querySelectorAll('.sys-pin').length, !!b.querySelector('.sys-pico-led'), b.querySelector('.emu-board-note').textContent, />RP2350</.test(b.innerHTML), />Raspberry Pi Pico 2</.test(b.innerHTML)]; }, EMU);
  assert.deepEqual(drawn, [26, true, L.en.note, true, true]);
  if (await page.eval((e) => document.querySelector(`${e} .sysemu-run`)?.textContent !== '⏸ Pause', EMU)) await page.click(`${EMU} .sysemu-run`);
  // (its LED, GP25, toggled every half second by its starter: lit, drawn lit)
  const doc = await page.eval(() => window.Silinx.active.id);
  await page.waitFor((d) => window.SilinxApp.findDoc(d)?.emulator?.state()?.boards?.pico2?.led > 0.9, [doc], { what: 'the LED lit', timeout: 60000 });
  await page.waitFor((e) => getComputedStyle(document.querySelector(`${e} [data-node=pico2] .sys-pico-led`)).boxShadow !== 'none', [EMU], { what: 'the LED drawn lit', timeout: 30000 });
  const s = await page.eval((d) => window.SilinxApp.findDoc(d).emulator.state(), doc);
  assert.deepEqual([Object.keys(s.boards.pico2), s.warnings, s.errors], [['pins', 'led'], [], []]);
  await page.click(`${EMU} .sysemu-run`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((e) => document.querySelector(`${e} [data-node=pico2] .sys-pico-led`)?.title === 'LED (pino GP25)', [EMU], { what: 'Portuguese' });
    assert.equal(await page.eval((e) => document.querySelector(`${e} [data-node=pico2] .emu-board-note`).textContent, EMU), L.pt.note);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.ok(!lines.some((l) => /pico2: MicroPython (on this thread|in a Worker)/.test(l)), 'not the behavioural engine');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
