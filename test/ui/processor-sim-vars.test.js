// UI (#6558, #6541's phase 2c): Simulate Device of an Arduino's single device project running its own assembly program (a byte
// counter and a 16-bit word in .dseg): when the run stops, the view shows the Uno's registers (r0..r31, SREG, SP, PC, in
// hexadecimal); Waves: its variables under its `vars` scope, each its bytes' width. Portuguese (the registers' caption).
// No warnings. An ESP32's MicroPython (#7070): its globals in the waves, a bool 1 bit, an int 32.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { avrAssemble } from '../../core/avr-asm.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const AVR = ['.dseg', 'cnt: .byte 1', 'w16: .byte 2', '.cseg', 'ldi r16, 0', 'loop: inc r16', 'sts cnt, r16', 'sts w16, r16', 'sts w16+1, r16', 'rjmp loop'];
const create = (page, name, board) => page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), name, board);
const run = (page, label) => page.eval((l) => [...document.querySelectorAll('.task-sim-system .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#6558 Simulate Device of an Arduino with its own program: its registers when the run stops, its variables in the waves; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await create(page, 'UnoVars', 'arduino-uno');
  // (its starter replaced by the program, its .hex the one its Build makes; the run 1 ms)
  await page.eval(async (src, hex) => {
    const { api } = await import('/js/api.js');
    const { S, app } = await import('/js/app.js');
    const { saveProjectJson } = await import('/js/design.js');
    const { shownSystem } = await import('/js/design-bench.js');
    const { withSimulateSettings } = await import('/core/bench-alone.js');
    const { filesState } = await import('/js/state-files.js');
    await api.writeFile('UnoVars', 'uno/blink.asm', src);
    await api.writeFile('UnoVars', 'uno/blink.hex', hex);
    await app.reloadProject();
    const pj = withSimulateSettings(S.project, shownSystem().system, { nodes: ['uno'], ms: 1 }, filesState.fileTree || []);
    if (pj.error) throw new Error(pj.error);
    S.project = pj;
    await saveProjectJson();
  }, AVR.join('\n'), avrAssemble(AVR).hex);
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'the Uno\'s Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/: paused at 1 ms\.$/m, { timeout: 60000 });
  // its registers as the run stopped
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .sys-reg[data-node="uno"]'), [], { what: 'the registers' });
  const regs = await page.eval(() => { const s = document.querySelector('.doc:not([hidden]) .sys-reg[data-node="uno"]'); return [s.querySelector('.sys-reg-cap').textContent, [...s.querySelectorAll('.sys-reg-v')].map((v) => v.textContent)]; });
  assert.equal(regs[0], 'Registers of uno at 1 ms');
  assert.deepEqual(regs[1].map((v) => v.split(' ')[0]), [...Array.from({ length: 32 }, (_, i) => `r${i}`), 'SREG', 'SP', 'PC']);
  assert.ok(regs[1].includes('SP 0x08FF'), regs[1].join(', '));
  assert.ok(regs[1].includes('r0 0x00'), regs[1].join(', '));
  // its variables in the waves, each its bytes' width
  await page.click('.doc:not([hidden]) .sys-waves');
  await page.waitFor(() => window.Silinx.active?.id === 'syswaves:UnoVars' && document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'the waves' });
  const vars = await page.eval(() => window.SilinxApp.findDoc('syswaves:UnoVars').view.state.rows.filter((r) => r.sig?.path.includes('.vars.')).map((r) => [r.sig.path, r.sig.t.w]));
  assert.deepEqual(vars, [['UnoVars.uno.vars.cnt', 8], ['UnoVars.uno.vars.w16', 16]]);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  // Portuguese: the registers' caption
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => [...document.querySelectorAll('.sys-reg-cap')].some((c) => c.textContent === 'Registos de uno aos 1 ms'), [], { what: 'Registos' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });

// #7070: an ESP32's MicroPython, its globals in the waves (its count 32 bits, its busy flag 1), no breakpoint set
const PY = ['from machine import Pin', 'import time', 'led = Pin(2, Pin.OUT)', 'count = 0', 'busy = False', 'def bump(n):', '    global count',
  '    count += n', 'while True:', '    busy = True', '    bump(3)', '    busy = False', '    time.sleep_ms(1)', ''].join('\n');

uiTest('#7070 Simulate Device of an ESP32: its MicroPython globals in the waves, a bool 1 bit, an int 32; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await create(page, 'EspVars', 'esp32-devkitc');
  // (its starter replaced by the program; the run 3 ms)
  await page.eval(async (src) => {
    const { api } = await import('/js/api.js');
    const { S, app } = await import('/js/app.js');
    const { saveProjectJson } = await import('/js/design.js');
    const { shownSystem } = await import('/js/design-bench.js');
    const { withSimulateSettings } = await import('/core/bench-alone.js');
    const { filesState } = await import('/js/state-files.js');
    await api.writeFile('EspVars', (filesState.fileTree || []).find((x) => /\.py$/.test(x)), src);
    await app.reloadProject();
    const pj = withSimulateSettings(S.project, shownSystem().system, { nodes: ['esp32'], ms: 3 }, filesState.fileTree || []);
    if (pj.error) throw new Error(pj.error);
    S.project = pj;
    await saveProjectJson();
  }, PY);
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'the ESP32\'s Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/: paused at 3 ms\.$/m, { timeout: 60000 });
  await page.click('.doc:not([hidden]) .sys-waves');
  await page.waitFor(() => window.Silinx.active?.id === 'syswaves:EspVars' && document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'the waves' });
  const vars = () => page.eval(() => window.SilinxApp.findDoc('syswaves:EspVars').view.state.rows.filter((r) => r.sig?.path.includes('.vars.')).map((r) => [r.sig.path, r.sig.t.w]));
  assert.deepEqual(await vars(), [['EspVars.esp32.vars.count', 32], ['EspVars.esp32.vars.busy', 1]]);
  // (count's values: unknown at first, then 0, 3, 6, 9 a turn)
  const counts = await page.eval(() => window.SilinxApp.findDoc('syswaves:EspVars').view.state.rows.find((r) => r.sig?.path.endsWith('.vars.count')).sig.wave.v.slice(1).map(String));
  assert.deepEqual(counts.length, 4);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  // Portuguese: the same rows
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.deepEqual(await vars(), [['EspVars.esp32.vars.count', 32], ['EspVars.esp32.vars.busy', 1]]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });
