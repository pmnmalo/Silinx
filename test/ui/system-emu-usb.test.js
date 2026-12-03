// UI (#5885): a processor board alone in its single device project, emulated (Emulate Node): an Arduino Uno's Serial is its USB
// serial terminal, `uno.usb` (its caption the UART's, 9600 8N1): the program's hello shows there, a line typed reaches the
// program (each byte echoed plus one by the tests' echo firmware); its header pins inputs: D0 and D1 the USB serial port's,
// not driven; D2 made a push button to 0 from its menu (a click on a pin not driven), held down: the firmware copies it
// on D7, let go: D2's pull-up again; Held at 1 and a click turning it over to 0; each change said in the console; a
// Pico's pins too. Portuguese: the pins' menu and titles. An Uno with its shield (#6172): its USB terminal still. Both
// interfaces, no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { intelHex, echoProgram } from '../avr-asm.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EMU = '.doc:not([hidden]) .sys-emu';
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /^(WARNING|ERROR|AVISO|ERRO)/.test(l.trim()));
// (a processor board's single device project's System its bench's, #6477)
const emu = page => page.eval(() => window.SilinxApp.findDoc('sysemu:bench/bench.circ.json')?.emulator?.state() ?? null);
const dot = (sel, pin, type, button = 0) => document.querySelector(`${sel} .sys-pin[data-pin="${pin}"]`).dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button, clientX: 100, clientY: 100 }));
const menuItems = page => page.eval(() => [...document.querySelectorAll('.menu-popup .mi')].map(m => [m.querySelector('.lbl').textContent, m.getAttribute('aria-checked')]));
const pick = (page, label) => page.eval(l => [...document.querySelectorAll('.menu-popup .mi')].find(m => m.querySelector('.lbl').textContent === l).click(), label);

// a processor board's single device project made as New Project makes it, its firmware `hex` when given, emulated
async function emulated(page, name, board, node, hex = null) {
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b, 'micropython'), name, board);
  await page.leftTab('design');
  await page.waitFor(n => window.Silinx.project?.name === n && document.querySelector('#hier .row'), [name], { what: `${name} open` });
  if (hex) await env.server.api('PUT', `/api/projects/${name}/file?path=${encodeURIComponent(`${node}/blink.hex`)}`, hex);
  await page.treeRow('#hier', node, { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(l => ['Emulate Node', 'Emular Nó'].includes(l.textContent.trim())), [], { what: 'its processes' });
  await page.eval(() => [...document.querySelectorAll('#procs .row')].find(r => ['Emulate Node', 'Emular Nó'].includes(r.querySelector('.lbl')?.textContent.trim())).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor((e, n) => document.querySelector(`${e} .sysemu-run`)?.textContent.includes('⏸') && document.querySelector(`${e} [data-node="${n}"] .sys-pin`), [EMU, node], { what: 'running', timeout: 60000 });
}

uiTest('#5885 an Arduino Uno alone: its Serial a USB terminal, a line typed echoed; D2 a push button read by the program, Held at 1 turned over', E, async (page) => {
  await emulated(page, 'UnoUsb', 'arduino-uno', 'uno', intelHex(echoProgram()));
  // (its USB serial terminal: its caption, the program's hello)
  const term = `${EMU} .sys-term-out[data-term="uno.usb"]`;
  assert.equal(await page.eval(e => document.querySelector(e).closest('.sys-term').querySelector('.sys-term-cap span').textContent, term), 'uno · Serial (USB) · 9600 8N1');
  await page.waitFor(t => document.querySelector(t)?.textContent === 'Hi', [term], { what: 'the hello', timeout: 30000 });
  await page.eval(e => { const i = document.querySelector(e).closest('.sys-term').querySelector('.sys-term-in'); i.value = 'ab'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, term);
  await page.waitFor(t => document.querySelector(t)?.textContent === 'Hibc\\x0b', [term], { what: 'the echo', timeout: 30000 });
  // (its pins: D0 and D1 the USB serial port's, the others free)
  const B = `${EMU} [data-node="uno"]`;
  assert.deepEqual(await page.eval(b => [...document.querySelectorAll(`${b} .sys-pin`)].filter(d => !d.classList.contains('sys-pin-free')).map(d => [d.dataset.pin, d.title]), B),
    [['D0', 'D0: a link\'s, a shield\'s or the USB serial port\'s'], ['D1', 'D1: a link\'s, a shield\'s or the USB serial port\'s']]);
  assert.equal(await page.eval(b => document.querySelector(`${b} .sys-pin[data-pin="D2"]`).title, B), 'D2: click to drive it (Held at 0 or 1, a push button); right-click for its menu');
  // (D7 the firmware's copy of D2: its pull-up's 1)
  await page.waitFor(() => window.SilinxApp.findDoc('sysemu:bench/bench.circ.json').emulator.state()?.boards.uno?.pins.D7 === 1, [], { what: 'D7 high', timeout: 30000 });
  // (a click on D2, not driven: its menu; Push button to 0)
  await page.eval(dot, B, 'D2', 'pointerdown');
  assert.deepEqual(await menuItems(page), [['Not driven', 'true'], ['Held at 0', 'false'], ['Held at 1', 'false'], ['Push button to 0 (GND)', 'false'], ['Push button to 1 (5 V)', 'false']]);
  await pick(page, 'Push button to 0 (GND)');
  await page.waitConsole(/Emulate Bench: uno's D2 a push button to 0\./);
  // (held down: D2 at 0, D7 0; let go: floating, its pull-up again)
  await page.eval(dot, B, 'D2', 'pointerdown');
  await page.waitFor(() => { const s = window.SilinxApp.findDoc('sysemu:bench/bench.circ.json').emulator.state()?.boards.uno; return s?.pinsIn?.D2 === 0 && s.pins.D7 === 0; }, [], { what: 'D2 pressed, D7 low', timeout: 30000 });
  assert.equal(await page.eval(b => document.querySelector(`${b} .sys-pin[data-pin="D2"]`).className, B), 'sys-pin sys-pin-free sys-pin-in sys-pin-btn pressed low');
  await page.eval(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 })));
  await page.waitFor(() => { const s = window.SilinxApp.findDoc('sysemu:bench/bench.circ.json').emulator.state()?.boards.uno; return s && !s.pinsIn && s.pins.D7 === 1; }, [], { what: 'D2 let go, D7 high', timeout: 30000 });
  // (its menu by a right click: Held at 1; a click turns it over to 0)
  await page.eval(b => document.querySelector(`${b} .sys-pin[data-pin="D2"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 100, clientY: 100 })), B);
  assert.deepEqual((await menuItems(page)).find(m => m[1] === 'true'), ['Push button to 0 (GND)', 'true']);
  await pick(page, 'Held at 1');
  await page.waitConsole(/Emulate Bench: uno's D2 held at 1\./);
  await page.eval(dot, B, 'D2', 'pointerdown');
  await page.waitConsole(/Emulate Bench: uno's D2 held at 0\./);
  await page.waitFor(() => { const s = window.SilinxApp.findDoc('sysemu:bench/bench.circ.json').emulator.state()?.boards.uno; return s?.pinsIn?.D2 === 0 && s.pins.D7 === 0; }, [], { what: 'D2 held at 0', timeout: 30000 });
  // (D0, the USB serial port's: no menu)
  await page.eval(dot, B, 'D0', 'pointerdown');
  assert.equal(await page.eval(() => document.querySelectorAll('.menu-popup').length), 0);
  const s = await emu(page, 'UnoUsb');
  assert.deepEqual([s.warnings, s.errors, s.terminals], [[], [], { 'uno.usb': 'Hibc\\x0b' }]);
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter(c => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map(c => c.text), []);
});

uiTest('#6172 an Arduino Uno on its bench, Add Bench completing it (#6322, #6539): its Serial a USB terminal still, a line typed echoed', E, async (page) => {
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b, 'micropython'), 'UnoShield', 'arduino-uno');
  await page.leftTab('design');
  await page.waitFor(n => window.Silinx.project?.name === n && document.querySelector('#hier .row'), ['UnoShield'], { what: 'UnoShield open' });
  await env.server.api('PUT', `/api/projects/UnoShield/file?path=${encodeURIComponent('uno/blink.hex')}`, intelHex(echoProgram()));
  // (its board alone on its bench: the project's row not its bench, #6569, #6834; Add Bench completes it, #6539)
  assert.equal(await page.eval(() => !!document.querySelector('#hier .row[data-key="project"] .meta')?.textContent.includes('bench.circ.json')), false);
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(l => ['Add Bench', 'Criar Bancada'].includes(l.textContent.trim())), [], { what: 'Add Bench' });
  await page.eval(() => [...document.querySelectorAll('#procs .row')].find(r => ['Add Bench', 'Criar Bancada'].includes(r.querySelector('.lbl')?.textContent.trim())).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitConsole(/UnoShield: a bench for its Arduino Uno, bench\/bench\.circ\.json/);
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"] .meta')?.textContent.includes('bench.circ.json'), [], { what: 'the project\'s row its bench (#6314, #6834)' });
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(l => ['Emulate Node', 'Emular Nó'].includes(l.textContent.trim())), [], { what: 'its processes' });
  await page.eval(() => [...document.querySelectorAll('#procs .row')].find(r => ['Emulate Node', 'Emular Nó'].includes(r.querySelector('.lbl')?.textContent.trim())).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(e => document.querySelector(`${e} .sysemu-run`)?.textContent.includes('⏸') && document.querySelector(`${e} .sys-emu-circuit[data-node="bench"]`), [EMU], { what: 'the board and its bench running', timeout: 60000 });
  const term = `${EMU} .sys-term-out[data-term="uno.usb"]`;
  assert.deepEqual(await page.eval(e => [...document.querySelectorAll(`${e} .sys-term-out`)].map(t => t.dataset.term), EMU), ['uno.usb']);
  assert.equal(await page.eval(t => document.querySelector(t).closest('.sys-term').querySelector('.sys-term-cap span').textContent, term), 'uno · Serial (USB) · 9600 8N1');
  await page.waitFor(t => document.querySelector(t)?.textContent === 'Hi', [term], { what: 'the hello', timeout: 30000 });
  await page.eval(e => { const i = document.querySelector(e).closest('.sys-term').querySelector('.sys-term-in'); i.value = 'ab'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, term);
  await page.waitFor(t => document.querySelector(t)?.textContent === 'Hibc\\x0b', [term], { what: 'the echo', timeout: 30000 });
  const s = await emu(page, 'UnoShield');
  assert.deepEqual([s.warnings, s.errors, s.terminals], [[], [], { 'uno.usb': 'Hibc\\x0b' }]);
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter(c => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map(c => c.text), []);
});

uiTest('#5885 a Raspberry Pi Pico alone: its REPL its USB console, no USB serial terminal; its pins a push button to 1 (3.3 V); in Portuguese', E, async (page) => {
  await emulated(page, 'PicoUsb', 'pico', 'pico');
  assert.deepEqual(await page.eval(e => [...document.querySelectorAll(`${e} .sys-term-out`)].map(t => t.dataset.term), EMU), ['pico.repl']);
  const B = `${EMU} [data-node="pico"]`;
  await page.eval(dot, B, 'GP15', 'pointerdown');
  assert.deepEqual((await menuItems(page)).map(m => m[0]).at(-1), 'Push button to 1 (3.3 V)');
  await pick(page, 'Push button to 1 (3.3 V)');
  await page.waitConsole(/Emulate Bench: pico's GP15 a push button to 1\./);
  await page.eval(dot, B, 'GP15', 'pointerdown');
  await page.waitFor(() => window.SilinxApp.findDoc('sysemu:bench/bench.circ.json').emulator.state()?.boards.pico?.pinsIn?.GP15 === 1, [], { what: 'GP15 pressed', timeout: 30000 });
  await page.eval(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 })));
  // (in Portuguese: its menu and its pins' titles)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(b => document.querySelector(`${b} .sys-pin[data-pin="GP14"]`)?.title.startsWith('GP14: clique'), [B], { what: 'Portuguese' });
  assert.equal(await page.eval(b => document.querySelector(`${b} .sys-pin[data-pin="GP14"]`).title, B), 'GP14: clique para o ligar (fixo a 0 ou a 1, um botão de pressão); clique direito para o seu menu');
  await page.eval(dot, B, 'GP14', 'pointerdown');
  await page.waitFor(() => document.querySelector('.menu-popup .mi .lbl')?.textContent === 'Não ligado', [], { what: 'the menu in Portuguese' });
  assert.deepEqual((await menuItems(page)).map(m => m[0]), ['Não ligado', 'Fixo a 0', 'Fixo a 1', 'Botão de pressão para 0 (GND)', 'Botão de pressão para 1 (3.3 V)']);
  await page.eval(() => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await warnings(page), []);
});
