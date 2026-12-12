// UI (#6577, #6541's phase 3a): Try it an assembly routine in the code editor of an Arduino's single device project: its toolbar's
// Try it opens the green Try it panel under the code, its routines the program's code labels; one chosen, its input
// registers typed, Call: what it did in the panel (its cycles, its registers, flags, memory by its label, the pins), its
// line in the console; a register mistyped said in the console; ✕ closes it. In Portuguese, the panel's and its lines.
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const AVR = ['.dseg', 'res: .byte 1', '.cseg', 'main: rjmp main', '; r24 + r22', 'add2: add r24, r22', 'sts res, r24', 'sbi 0x04, 5', 'sbi 0x05, 5', 'ret'].join('\n');
const LINES = ['add2 returned after 11 cycle(s).', 'Registers changed: r24 0xC8 → 0x2C.', 'Flags: I=0 T=0 H=0 S=0 V=0 N=0 Z=0 C=1.', 'Memory changed: res 0x00 → 0x2C.', 'Pins changed: D13 z → 1.'];
const P = '.doc:not([hidden]) .try-routine';
const shown = (page) => page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-line`)].map((l) => l.textContent), P);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#6577 Try it an assembly routine: the panel, its routines, a call\'s results, a mistyped register; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (src) => {
    await (await import('/js/processor-new.js')).createProcessorProject('UnoTry', 'arduino-uno');
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    const d = window.SilinxApp.findDoc('file:uno/blink.asm');
    if (d) await window.SilinxApp.closeDoc(d);
    await api.writeFile('UnoTry', 'uno/blink.asm', src);
    await app.reloadProject();
    await app.openFile('uno/blink.asm');
  }, AVR);
  await page.waitFor(() => /add2: add r24/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '') && !!document.querySelector('.doc:not([hidden]) .try-routine-btn'), [], { what: 'the program, its Try it' });
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the panel' });
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), P), ['main', 'add2']);
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-regs`).placeholder, P), 'r24=200 r22=100');
  // (under the code, the status line after them: the document's last, docs/UI-GUIDELINES.md; the code and the panel in one
  // host, #8138)
  assert.deepEqual(await page.eval((p) => { const x = document.querySelector(p); return [x.previousElementSibling?.className, x.parentElement.classList.contains('try-routine-host'), !!x.parentElement.nextElementSibling]; }, P), ['editor-host', true, true]);
  // a call
  await page.fill(`${P} .try-routine-pick`, 'add2');
  await page.fill(`${P} .try-routine-regs`, 'r24=200, r22=0x64');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => document.querySelectorAll(`${p} .try-routine-line`).length === 5, [P], { what: 'its results' });
  assert.deepEqual(await shown(page), LINES);
  await page.waitConsole(/^Try it uno\/blink\.asm: add2 returned after 11 cycle\(s\)\.$/m);
  // a register mistyped: said, nothing called
  await page.fill(`${P} .try-routine-regs`, 'r24:3');
  await page.click(`${P} .try-routine-call`);
  await page.waitConsole(/^ERROR: Try it: r24:3: a register and its value \(r24=200, W0=0x1F\)$/m);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), ['ERROR: Try it: r24:3: a register and its value (r24=200, W0=0x1F)']);
  // Portuguese: its button, Call, its results
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .try-routine-btn')?.textContent === 'Experimentar', [], { what: 'Experimentar' });
  await page.fill(`${P} .try-routine-regs`, 'r24=200 r22=100');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => document.querySelector(`${p} .try-routine-line`)?.textContent === 'add2 retornou ao fim de 11 ciclo(s).', [P], { what: 'its results in Portuguese' });
  assert.deepEqual(await shown(page), ['add2 retornou ao fim de 11 ciclo(s).', 'Registos alterados: r24 0xC8 → 0x2C.', 'Flags: I=0 T=0 H=0 S=0 V=0 N=0 Z=0 C=1.', 'Memória alterada: res 0x00 → 0x2C.', 'Pinos alterados: D13 z → 1.']);
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-call`).textContent, P), 'Chamar');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // ✕ closes it
  await page.click(`${P} .try-routine-close`);
  await page.waitFor((p) => !document.querySelector(p), [P], { what: 'closed' });
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });
