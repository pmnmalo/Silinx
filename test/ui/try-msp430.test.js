// UI (#7082, #6576 for the MSP430 LaunchPads): Try it a C function and an assembly routine of an MSP430 in the code
// editor: an MSP-EXP430G2ET's main.c's Try it, the green Try it panel under the code, its functions (this file's, of
// scalar parameters), the arguments' names as its placeholder; Call: the program built with a caller by msp430-elf-gcc in
// the page's worker (@silinx/msp430-gcc, downloaded once from npm's registry as the published editions download it; the
// editor's text, not saved), the function run on the emulated MSP430, its result, globals, pins and cycles in the panel,
// its line and the compiler's warning in the console; the wrong count of arguments said. Its .s's Try it: its routines
// (its code's labels), its input registers, Call: the node's program built as its Build builds it, the routine's
// registers, flags and memory. Portuguese. Its .S's Try it (#7432: msp430-elf-gcc's preprocessed assembly, <msp430.h>'s
// names), a routine built in the page and run; an Arduino's .S none (avr-gcc's, #6769).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const MAIN = `#include <msp430.h>
volatile unsigned total;
int add(int a, int b) { total += a; return a + b; }
int neg(int x) { return -x; }
void led(int on) { P1DIR |= BIT0; if (on) P1OUT |= BIT0; else P1OUT &= ~BIT0; }
int main(void) {
  WDTCTL = WDTPW | WDTHOLD;
  for (;;) add(1, 2);
}
`;
const SUB = `        .data
sum:    .word 0
        .text
twice:  add.w R12, R12
        mov.w R12, &sum
        ret
`;
const P = '.doc:not([hidden]) .try-routine';
const shown = (page) => page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-line`)].map((l) => l.textContent), P);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#7082 Try it an MSP430\'s C function and assembly routine: built by msp430-elf-gcc in the page and run, their results, the warning; the arguments\' count; Portuguese', E, async (page) => {
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'MspTry', 'msp-exp430g2et');
  await page.eval(async (src, sub) => {
    const d = window.SilinxApp.findDoc('file:g2et/main.c');
    if (d) await window.SilinxApp.closeDoc(d);
    const { api } = await import('/js/api.js');
    await api.writeFile('MspTry', 'g2et/main.c', src);
    await api.writeFile('MspTry', 'g2et/sub.s', sub);
    await (await import('/js/app.js')).app.reloadProject();
  }, `#warning check me\n${MAIN}`, SUB);
  await page.eval(async () => (await import('/js/app.js')).app.openFile('g2et/main.c'));
  await page.waitFor(() => /int add\(int a/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '') && !!document.querySelector('.doc:not([hidden]) .try-routine-btn'), [], { what: 'the C, its Try it' });
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the panel' });
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), P), ['add', 'neg', 'led']);
  assert.deepEqual(await page.eval((p) => [document.querySelector(`${p} .try-routine-regs`).placeholder, document.querySelector(`${p} .try-routine-call`).title], P),
    ['a, b', 'Build the program with a caller by msp430-elf-gcc and call the function']);
  // a call: built in the page, run
  await page.fill(`${P} .try-routine-regs`, '200, 100');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => document.querySelectorAll(`${p} .try-routine-line`).length === 3, [P], { what: 'its results', timeout: 240000 })
    .catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-6).join('\n')}`); });
  const [first, ...rest] = await shown(page);
  assert.match(first, /^add\(200, 100\) returned 300 after \d+ cycle\(s\)\.$/);
  assert.deepEqual(rest, ['Globals changed: total 0 → 200.', 'Pins changed: none.']);
  await page.waitConsole(/^Try it g2et\/main\.c: add\(200, 100\) returned 300 after \d+ cycle\(s\)\.$/m);
  assert.ok((await lines(page)).includes('Try it g2et/main.c: add built by msp430-elf-gcc…'));
  // a pin: D1's P1.0 driven high
  await page.fill(`${P} .try-routine-pick`, 'led');
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-regs`).placeholder, P), 'on');
  await page.fill(`${P} .try-routine-regs`, '1');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^led\(1\)/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'led\'s results', timeout: 120000 });
  assert.deepEqual((await shown(page)).slice(1), ['Globals changed: none.', 'Pins changed: P1.0 z → 1.']);
  // the wrong count of arguments: said, nothing built
  await page.fill(`${P} .try-routine-regs`, '1, 2');
  await page.click(`${P} .try-routine-call`);
  await page.waitConsole(/^ERROR: Try it: led takes 1 argument\(s\) \(int on\), not 2$/m);
  // Portuguese: the button's title, its results, its line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-call`).title, P), 'Construir o programa com uma chamada pelo msp430-elf-gcc e chamar a função');
  await page.fill(`${P} .try-routine-pick`, 'neg');
  await page.fill(`${P} .try-routine-regs`, '5');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^neg\(5\) retornou -5 ao fim de \d+ ciclo\(s\)\.$/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'its result in Portuguese', timeout: 120000 });
  assert.deepEqual((await shown(page)).slice(1), ['Variáveis globais alteradas: nenhuma.', 'Pinos alterados: nenhum.']);
  await page.waitConsole(/^Experimentar g2et\/main\.c: neg construída pelo msp430-elf-gcc…$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // its assembly: its routines, its registers, the node's program built (main.c's warning said again)
  await page.eval(async () => (await import('/js/app.js')).app.openFile('g2et/sub.s'));
  await page.waitFor(() => /twice:/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '') && !!document.querySelector('.doc:not([hidden]) .try-routine-btn'), [], { what: 'the .s, its Try it' });
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'its panel' });
  assert.deepEqual(await page.eval((p) => [[...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), document.querySelector(`${p} .try-routine-regs`).placeholder], P), [['twice'], 'R12=5 R13=0x1F']);
  await page.fill(`${P} .try-routine-regs`, 'R12=21');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^twice returned/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'twice\'s results', timeout: 120000 });
  assert.deepEqual(await shown(page), ['twice returned after 8 cycle(s).', 'Registers changed: R12 0x0015 → 0x002A.', 'Flags: V=0 N=0 Z=0 C=0.', 'Memory changed: sum+0 0x00 → 0x2A.', 'Pins changed: none.']);
  await page.waitConsole(/^Try it g2et\/sub\.s: twice returned after 8 cycle\(s\)\.$/m);
  // (the compiler's warning at each build, by the project's file and line; the one error the count's)
  const said = (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.deepEqual([...new Set(said)], ['WARNING: g2et/main.c:1:2: #warning check me [-Wcpp]', 'ERROR: Try it: led takes 1 argument(s) (int on), not 2']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 400000 });

const DOT_S = `#include <msp430.h>
#define LED BIT0
        .section .text,"ax",@progbits
        .global main
main:   mov.w   #WDTPW|WDTHOLD, &WDTCTL
hold:   jmp     hold
led:    mov.w   #WDTPW|WDTHOLD, &WDTCTL
        bis.b   #LED, &P1DIR
        bis.b   #LED, &P1OUT
        mov.b   &P1OUT, R12
        ret
`;
const hasTry = (page) => page.eval(() => !!document.querySelector('.doc:not([hidden]) .try-routine-btn'));

uiTest('#7432 Try it an MSP430\'s .S: its button, a routine of <msp430.h>\'s names built in the page and run, no warnings; an Arduino\'s .S none (#6769)', E, async (page) => {
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  // an Arduino's .S: avr-gcc's, no Try it
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'UnoS', 'arduino-uno');
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    await api.writeFile('UnoS', 'uno/wait.S', '#include <avr/io.h>\n        .global waitx\nwaitx:  ret\n');
    await (await import('/js/app.js')).app.reloadProject();
    await (await import('/js/app.js')).app.openFile('uno/wait.S');
  });
  await page.waitFor(() => /waitx:/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '') && !!document.querySelector('.doc:not([hidden]) .editor-bar'), [], { what: 'the Arduino\'s .S' });
  assert.equal(await hasTry(page), false);
  // an MSP430's main.S: its Try it, its routines, a call built and run
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'MspS', 'msp-exp430g2et');
  await page.eval(async (src) => {
    const d = window.SilinxApp.findDoc('file:g2et/main.c');
    if (d) await window.SilinxApp.closeDoc(d);
    const { api } = await import('/js/api.js');
    await api.deleteFile('MspS', 'g2et/main.c');
    await api.writeFile('MspS', 'g2et/main.S', src);
    await (await import('/js/app.js')).app.reloadProject();
    await (await import('/js/app.js')).app.openFile('g2et/main.S');
  }, DOT_S);
  await page.waitFor(() => /led:/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '') && !!document.querySelector('.doc:not([hidden]) .try-routine-btn'), [], { what: 'the .S, its Try it' });
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'its panel' });
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), P), ['main', 'hold', 'led']);
  await page.fill(`${P} .try-routine-pick`, 'led');
  await page.fill(`${P} .try-routine-regs`, 'R12=0');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^led returned/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'led\'s results', timeout: 240000 })
    .catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-6).join('\n')}`); });
  // (MOV #imm, &abs 5; BIS.B #1, &abs 4 each, the constant generator's; MOV.B &abs, Rn 3; RET 3: SLAU144 tables 3-15, 3-16)
  assert.deepEqual(await shown(page), ['led returned after 19 cycle(s).', 'Registers changed: R12 0x0000 → 0x0001.', 'Flags: V=0 N=0 Z=0 C=0.', 'Memory changed: none.', 'Pins changed: P1.0 z → 1.']);
  await page.waitConsole(/^Try it g2et\/main\.S: led returned after 19 cycle\(s\)\.$/m);
  assert.ok((await lines(page)).includes('Try it g2et/main.S: led built by msp430-elf-gcc…'));
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 400000 });
