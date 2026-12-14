// UI (#5212): the System Emulator. A multi-device project (the uart example's module on its Basys2, its UCF's pins; a
// serial terminal; an Arduino Uno lighting its LED L, migrated onto its bench): the whole bench's Try it opens the System's boards
// side by side in a document of their own (the Basys2 as the Board Emulator draws it, the Uno Silinx's own); Run: the
// terminal's line reaches the FPGA (its LEDs the last byte), BTN0 clicked on the drawn board sends the FPGA's message to
// the terminal, the Uno's LED L lit and its D13 high; Pause and the console's lines. Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself, boardArtOf, clickOnBoard } from './try-device.js';
import { oldSystemProject } from './old-system.js';
import { avrAssemble, intelHex } from '../avr-asm.mjs';
import { ROOT } from '../examples-lib.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const UCF = fs.readFileSync(path.join(ROOT, 'examples/uart-fpga/constraints/uart.ucf'), 'utf8');
const PINS = Object.fromEntries([...UCF.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map((m) => [m[1], m[2]]));
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'emu', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: PINS, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }], x: 300, y: 0 },
  { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 0 },
  { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/l.hex', interfaces: [], x: 0, y: 200 },
], links: [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }] }, null, 2);
const BLINK = ['ldi r16, 0x20', 'out 0x04, r16', 'out 0x05, r16', 'loop:', 'rjmp loop'];
// the whole bench's Try it, on its drawing (#8503: the System Emulator's view's before), once its System is read; its parts'
// ids by their nodes
const emulateBench = async (page) => {
  await page.waitFor(async () => !!(await import('/js/design-bench.js')).shownSystem()?.system, [], { what: 'the System read' });
  await tryBenchItself(page);
  return page.eval(() => Object.fromEntries(window.Silinx.active.circuitEditor.getModel().parts.map((p) => [p.label || p.id, p.id])));
};
const BAR = '.doc:not([hidden]) .circ-simbar', ED = '.doc:not([hidden]) .circuit-editor';
const boardOf = (page, id) => page.eval((i) => window.Silinx.active.circuitEditor.sim().boards()[i] ?? null, id);

uiTest('#5212 #8503 Try it: the bench\'s boards on its drawing, the terminal\'s line on the FPGA\'s LEDs, BTN0 clicked sends its message, the Uno\'s LED L; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CoEmu', template: 'uart-fpga', files: { 'emu.sys.json': SYS, 'fw/l.hex': intelHex(avrAssemble(BLINK)) } });
  oldSystemProject(env, 'CoEmu');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('CoEmu');
  // (the compile said in the console, never in the panel nor its status line, #6256)
  await page.eval(() => { window.__sawCompiling = false; new MutationObserver(() => { if (/Compiling…/.test(document.body.textContent)) window.__sawCompiling = true; }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  const ids = await emulateBench(page);
  // its drawing: the Basys2's LEDs, the Uno's pins, the terminal
  assert.equal(await page.eval(() => window.Silinx.active.id), 'circ:bench.circ.json');
  assert.equal(await page.eval(() => document.documentElement.dataset.task ?? null), 'edit');
  const fpga = await boardArtOf(page, 'fpga');
  const part = (n) => `${ED} [data-id="${ids[n]}"]`;
  assert.deepEqual(await page.eval((f, u, t) => [document.querySelectorAll(`${f} .circ-bd-led`).length, document.querySelectorAll(`${u} circle.circ-pin`).length, !!document.querySelector(`${t} [data-input=term]`)], fpga, part('uno'), part('term')), [8, 31, true]);   // (the Uno's headers' 31 pins)
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready (#5619)', timeout: 60000 });
  // a line typed on the drawn terminal
  await page.eval((t) => document.querySelector(`${t} [data-input="term"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })), part('term'));
  await page.waitFor(() => document.activeElement?.classList.contains('circ-term-line'), [], { what: 'its line open' });
  await page.type('A');
  await page.key('Enter');
  await page.key('Escape');
  // (the line and its end sent: the LEDs the last byte, LF, 0x0A; the terminal A and LF echoed)
  await page.waitFor((i) => window.Silinx.active.circuitEditor.sim().boards()[i]?.leds?.join() === '0,1,0,1,0,0,0,0', [ids.fpga], { what: 'LF on the LEDs', timeout: 60000 });
  await page.waitFor((i) => window.Silinx.active.circuitEditor.sim().boards()[i]?.text === 'A\n', [ids.term], { what: 'the echo' });
  // BTN0 clicked on the drawn board: held down until the design saw a real press, its message in the terminal
  await clickOnBoard(page, fpga, 'btn0');
  await page.waitFor((i) => /Hello from Silinx!/.test(window.Silinx.active.circuitEditor.sim().boards()[i]?.text || ''), [ids.term], { what: 'the FPGA\'s message', timeout: 60000 });
  const uno = await boardOf(page, ids.uno);
  assert.ok(uno.led > 0.9, `the LED L: ${uno.led}`);
  assert.equal(uno.pins.D13, 1);
  await page.click(`${BAR} .sysemu-run`);
  // (said once the frame in flight landed, at its time, #6254)
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Try it: bench: paused at \d/.test(l.textContent.trim())), [], { what: 'the pause said' });
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.ok(lines.includes('Try it: bench: fpga, uno, term ready, 2 board(s).'), lines.join('\n'));
  assert.ok(lines.indexOf('Try it: bench: compiling…') >= 0 && lines.indexOf('Try it: bench: compiling…') < lines.indexOf('Try it: bench: fpga, uno, term ready, 2 board(s).'), lines.join('\n'));
  assert.equal(await page.eval(() => window.__sawCompiling), false);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '▶ Executar' && document.querySelector(`${b} .sysemu-restart`)?.textContent === '⟲ Desligar/ligar', [BAR], { what: 'Portuguese' });
  // (the run's console lines drawn in Portuguese too, #6274: before, its views logged them as they came, in English)
  const pt = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.ok(pt.includes('Experimentar: bancada: fpga, uno, term pronto(s), 2 placa(s).'), pt.join('\n'));
  assert.ok(pt.some((l) => /^Experimentar: bancada: em pausa a \d/.test(l)), pt.join('\n'));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// the page hidden (another browser tab) or shown again
const setHidden = (page, on) => page.eval((x) => {
  if (x) Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  else delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
}, on);
const activate = (page, id) => page.eval((i) => window.SilinxApp.S.docs.find((d) => d.id === i).tab.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true })), id);

uiTest('#5276 #8503 Try it (the bench\'s, on its drawing): held behind another document tab and while the page is hidden, on in real time when seen again (the time held not caught up); Keep running runs on', E, async (page) => {
  await makeProject(env, { name: 'CoEmuHid', template: 'uart-fpga', files: { 'emu.sys.json': SYS, 'fw/l.hex': intelHex(avrAssemble(BLINK)) } });
  oldSystemProject(env, 'CoEmuHid');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('CoEmuHid');
  // (another document tab: its FPGA's design's source, wherever its migration put it)
  const src = fs.readdirSync(path.join(env.server.workspace, 'CoEmuHid'), { recursive: true }).map(String).find((f) => /uart\.vhd$/.test(f));
  await page.eval((f) => window.SilinxApp.openFile(f), src.split(path.sep).join('/'));
  await page.waitFor(() => /uart\.vhd$/.test(window.Silinx.active?.id ?? ''), [], { what: 'its source open' });
  const other = await page.eval(() => window.Silinx.active.id);
  await emulateBench(page);
  const view = 'circ:bench.circ.json';
  // (its time, ns; a frame in flight let in)
  const now = () => page.eval((v) => window.SilinxApp.findDoc(v).circuitEditor.sim().time, view);
  const advances = async (what) => { const t = await now(); await page.waitFor((v, t0) => window.SilinxApp.findDoc(v).circuitEditor.sim().time > t0 + 20e6, [view, t], { what, timeout: 30000 }); };
  const standsStill = async (what) => {
    for (let t = await now(), k = 0; k < 20; k++) { await new Promise((r) => setTimeout(r, 800)); const t2 = await now(); if (t2 === t) return t; t = t2; }
    throw new Error(`still running: ${what}`);
  };
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready (#5619)', timeout: 60000 });
  await advances('running');
  // behind another tab (the System file's): held; its own tab again: on from where it was, in real time
  await activate(page, other);
  const t1 = await standsStill('held behind another document tab');
  await activate(page, view);
  await advances('running again');
  assert.ok(await now() - t1 < 900e6, 'the time it was held (1.1 s) not caught up');
  // the page hidden: held; shown: on
  await setHidden(page, true);
  await standsStill('held while the page is hidden');
  await setHidden(page, false);
  await advances('running when shown again');
  // Keep running (the Board Emulator's When hidden setting): it runs on behind another tab
  await page.eval(async () => (await import('/js/when-hidden.js')).setHiddenPref('run'));
  await activate(page, other);
  await advances('running behind another document tab');
  await page.eval(async () => (await import('/js/when-hidden.js')).setHiddenPref('pause'));
  await standsStill('held again');
  await activate(page, view);
  await advances('on again');
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
