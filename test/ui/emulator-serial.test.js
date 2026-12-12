// UI: Try it's serial terminal (web/js/system-emu-fpga.js; the Board Emulator's #2536 until #8051 phase 6): a UART echo
// on a Nexys2's RS-232 port (test/fixtures/compiled-sim/uart_echo.vhd): the line typed comes back; its pins, its
// rate, shown or hidden with the other modules, in Portuguese; the event-driven engine cannot; no terminal on a
// board whose UCF wires no serial port.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { tryOwn } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ECHO = fs.readFileSync(path.join(ROOT, 'test/fixtures/compiled-sim/uart_echo.vhd'), 'utf8');
const UCF = `NET "clk" LOC = "B8"; NET "rx" LOC = "U6"; NET "tx" LOC = "P9";
NET "led<0>" LOC = "J14"; NET "led<1>" LOC = "J15"; NET "led<2>" LOC = "K15"; NET "led<3>" LOC = "K14";
NET "led<4>" LOC = "E17"; NET "led<5>" LOC = "P15"; NET "led<6>" LOC = "F4"; NET "led<7>" LOC = "R4";
`;
const EMU = '.doc:not([hidden]) .sys-emu';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const out = (page) => page.eval((e) => document.querySelector(`${e} .emu-serial-out`).textContent, EMU);
const type = (page, text) => page.eval((e, t) => {
  const i = document.querySelector(`${e} .emu-serial-in`);
  i.value = t;
  i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
}, EMU, text);
const forget = (page) => page.eval(async () => {
  const [{ prefKey }, { ENGINE_KEY }] = await Promise.all([import('/js/prefs.js'), import('/core/emulate-engine.js')]);
  for (const k of [ENGINE_KEY, 'silinx.emulator.module.serial']) localStorage.removeItem(prefKey(k));
});

uiTest('#2536 the serial terminal: a line typed comes back from a UART echo, its rate, its pins; shown or hidden; in Portuguese; the event-driven engine cannot', E, async (page) => {
  await makeProject(env, { name: 'EmuSerial', board: 'nexys2', top: 'uart_echo', constraints: 'nexys2/constraints/echo.ucf', files: { 'nexys2/src/uart_echo.vhd': ECHO, 'nexys2/constraints/echo.ucf': UCF } });
  await page.openProject('EmuSerial');
  await forget(page);
  const node = await tryOwn(page);
  assert.equal(await page.eval((e) => document.querySelector(`${e} .sysemu-engine`).value, EMU), 'compiled');
  // the box: its title, its rate, with the board (under it, the side panel at their right, #2666); its pins (the
  // Nexys2's RS-232 port) in the console (#2718), no note in the box
  assert.deepEqual(await page.eval((e) => {
    const b = document.querySelector(`${e} .emu-serial`);
    return [b.querySelector('h4').textContent, b.querySelector('select').value, !!b.querySelector('.emu-hint'), !!b.closest('.sys-emu-board')];
  }, EMU), ['Serial terminal', '9600', false, true]);
  await page.waitConsole(/the serial terminal: /);
  assert.ok((await lines(page)).includes(`Try it: bench: ${node}: the serial terminal: TX: tx (pin P9) · RX: rx (pin U6).`), (await lines(page)).join('\n'));
  // a line: back as typed, a CR its end
  await type(page, 'Hello, FPGA');
  await page.waitFor((e) => document.querySelector(`${e} .emu-serial-out`).textContent === 'Hello, FPGA\n', [EMU], { what: 'the echo', timeout: 30000 });
  assert.equal(await page.eval((e) => document.querySelector(`${e} .emu-serial-in`).value, EMU), '');
  // two lines more, the second sent before the first is back: in order
  await type(page, 'ab');
  await type(page, 'é');
  await page.waitFor((e) => document.querySelector(`${e} .emu-serial-out`).textContent === 'Hello, FPGA\nab\n<C3><A9>\n', [EMU], { what: 'two lines', timeout: 30000 });
  // hidden: what comes is kept; shown again, there
  assert.deepEqual(await page.eval((e) => [...document.querySelectorAll(`${e} .asm-toolbar [data-module-toggle]`)].map((c) => c.dataset.moduleToggle), EMU), ['serial']);
  await page.eval((e) => document.querySelector(`${e} [data-module-toggle="serial"]`).click(), EMU);
  assert.equal(await page.eval((e) => document.querySelector(`${e} .emu-serial`).offsetHeight, EMU), 0);
  await type(page, 'x');
  await new Promise((r) => setTimeout(r, 1500));
  await page.eval((e) => document.querySelector(`${e} [data-module-toggle="serial"]`).click(), EMU);
  await page.waitFor((e) => document.querySelector(`${e} .emu-serial-out`).textContent.endsWith('<A9>\nx\n'), [EMU], { what: 'kept while hidden', timeout: 30000 });
  // Clear
  await page.eval((e) => [...document.querySelectorAll(`${e} .emu-serial .btn`)].find((b) => b.textContent === 'Clear').click(), EMU);   // (the side panel may be folded: Try it's, #8138)
  assert.equal(await out(page), '');
  // another rate than the design's: what comes back is not the line
  await page.eval((e) => { const s = document.querySelector(`${e} .emu-serial select`); s.value = '19200'; s.dispatchEvent(new Event('change')); }, EMU);
  await type(page, 'UU');
  // (what came back, not the line: waited for, #6286; nothing at all would have passed the check after a sleep)
  await page.waitFor((e) => document.querySelector(`${e} .emu-serial-out`).textContent !== '', [EMU], { what: 'what came back at 19200', timeout: 30000 });
  assert.notEqual(await out(page), 'UU\n');
  await page.eval((e) => { const s = document.querySelector(`${e} .emu-serial select`); s.value = '9600'; s.dispatchEvent(new Event('change')); }, EMU);
  // in Portuguese: no untranslated text
  await page.click(`${EMU} .asm-toolbar button`, { text: '⏸ Pause' });
  await page.eval(TEXTS);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('en');
  const en = await page.eval((e) => window.__uiTexts(document.querySelector(`${e} .emu-serial`)), EMU);
  await setLang('pt');
  const pt = await page.eval((e) => window.__uiTexts(document.querySelector(`${e} .emu-serial`)), EMU);
  assert.ok(pt.includes('Terminal série'), pt.join(' | '));
  assert.match(await page.eval((e) => document.querySelector(`${e} .asm-toolbar`).textContent, EMU), /Terminal série/);
  await setLang('en');
  assert.deepEqual(untranslated(en, pt, [/^\d+ baud$/]), []);
  // the event-driven engine (its side panel's, #8051 phase 3b): Try it runs again on it, the terminal says it needs the
  // compiled one, nothing can be sent
  await page.eval((e) => { const s = document.querySelector(`${e} .sysemu-engine`); s.value = 'event'; s.dispatchEvent(new Event('change', { bubbles: true })); }, EMU);
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-engine`)?.value === 'event' && document.querySelector(`${e} .emu-serial-in`), [EMU], { what: 'the event-driven engine', timeout: 120000 });
  assert.equal(await page.eval((e) => document.querySelector(`${e} .emu-serial-in`).disabled, EMU), true);
  await page.waitConsole(/the serial terminal needs the compiled engine/);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)),
    [`WARNING: Try it: bench: ${node}: the serial terminal needs the compiled engine (the event-driven one is too slow for a frame).`]);
  assert.deepEqual(page.dialogs, []);
  await forget(page);
}, { timeout: 300000 });

uiTest('#2536 no serial port in the UCF: no terminal', E, async (page) => {
  const RTL = 'library ieee; use ieee.std_logic_1164.all;\nentity top is port (sw : in std_logic_vector(1 downto 0); led : out std_logic_vector(1 downto 0)); end top;\narchitecture r of top is begin led <= sw; end r;\n';
  await makeProject(env, { name: 'EmuNoSerial', board: 'nexys2', files: { 'nexys2/src/top.vhd': RTL }, top: 'top' });
  await page.openProject('EmuNoSerial');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await tryOwn(page);
  assert.equal(await page.eval((e) => document.querySelector(`${e} .emu-serial`), EMU), null);
  assert.doesNotMatch(await page.eval((e) => document.querySelector(`${e} .asm-toolbar`).textContent, EMU), /Serial terminal/);
  assert.doesNotMatch((await lines(page)).join('\n'), /serial terminal/);
}, { timeout: 180000 });
