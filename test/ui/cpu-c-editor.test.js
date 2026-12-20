// UI (#6127, #6128, #6129): a processor's C in the editor is its processor's, not Silinx HLS's: a PIC24's XC16 program
// with <xc.h>, its SFRs and its interrupt's attribute opens with C's highlighting, no lint mark, no HLS button (C
// Simulation, C/RTL Co-simulation) nor HLS's Language Templates (its own, #6532); Check Syntax analyzes it as XC16 C with no error and
// no warning; a file with an unclosed brace and a header Silinx does not know: its error and its warning, exactly,
// marked in the editor; an Arduino's sketch (.ino) checked as Arduino C/C++; an FPGA's C still Silinx HLS's. Portuguese
// (the button Verificar Sintaxe); both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const PIC = `#include <xc.h>
#include <libpic30.h>
#include "lcd.h"
void __attribute__((interrupt, no_auto_psv)) _T1Interrupt(void) {
  IFS0bits.T1IF = 0;
  LATAbits.LATA0 ^= 1;
}
int main(void) {
  TRISA = 0; T1CON = 0x8030; IEC0bits.T1IE = 1;
  while (1) { }
}
`;
const BAD = '#include <dsp.h>\nint main(void) { while (1) { }\n';
const SKETCH = '#include <Arduino.h>\nvoid setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, HIGH); delay(500); }\n';

async function open(page, path) {
  await page.eval((f) => window.SilinxApp.openFile(f), path);
  await page.waitFor((f) => window.Silinx.active?.id === `file:${f}` && window.Silinx.active.editor, [path], { what: path });
}
const bar = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .editor-bar .btn')].filter((b) => !b.hidden).map((b) => b.textContent.trim()));
const marks = (page) => page.eval(() => ['error', 'warning'].map((k) => document.querySelectorAll(`.doc:not([hidden]) .cm-lint-marker-${k}`).length));
// the Console's lines of the last Check Syntax, from its "Started" line
// (its header in English or, in Portuguese, translated, #9178)
const lastCheck = async (page) => { const t = await page.consoleText(); return t.slice(Math.max(t.lastIndexOf('Started : "Check Syntax'), t.lastIndexOf('Iniciado : "Verificar Sintaxe'))).split('\n').filter(Boolean).slice(1); };

uiTest('#6127 a PIC24\'s C with <xc.h>: XC16\'s C, no HLS lint, buttons or templates; Check Syntax clean; its error and warning said; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PicC', template: 'blinky-pic24', files: { 'pic/main.c': PIC, 'pic/lcd.h': '#ifndef LCD_H\n#define LCD_H\nvoid lcd_init(void);\n#endif\n', 'pic/bad.c': BAD } });
  await page.openProject('PicC');
  await page.showMessages();
  await open(page, 'pic/main.c');
  await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .cm-content .tok-keyword, .doc:not([hidden]) .cm-content .tok-type').length > 0, [], { what: 'C highlighting' });
  assert.deepEqual(await bar(page), ['Templates ▾', 'Try it', 'Check Syntax']);   // (its own Language Templates, #6532; its Try it, #6577)
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Syntax" (completed successfully|failed)[^\n]*$/);
  assert.deepEqual(await lastCheck(page), ['Analyzing XC16 C file "pic/main.c"', 'Process "Check Syntax" completed successfully']);
  assert.deepEqual(await marks(page), [0, 0]);
  // its error and its warning, marked and said
  await open(page, 'pic/bad.c');
  await page.waitForSelector('.doc:not([hidden]) .cm-lint-marker-error', { timeout: 8000 });
  assert.deepEqual(await marks(page), [1, 1]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Verificar Sintaxe' });
  await page.waitConsole(/Processo "Verificar Sintaxe" falhou \(1 erro\(s\), 1 aviso\(s\)\)$/);   // (the process's result in Portuguese, #9178)
  assert.deepEqual(await lastCheck(page), ['Analyzing XC16 C file "pic/bad.c"',
    'WARNING:SilinxC - "pic/bad.c" Line 1: the header \'dsp.h\' is not one of XC16\'s that Silinx knows: Build says whether XC16 has it',
    'ERROR:SilinxC - "pic/bad.c" Line 2: the \'{\' is not closed',
    'Processo "Verificar Sintaxe" falhou (1 erro(s), 1 aviso(s))']);
  // (no help of HLS's: its header's hint is a circuit's)
  assert.equal(await page.eval(() => document.querySelectorAll('#console-errors .diag-hint[data-hint="c-header"], #console-warnings .diag-hint[data-hint="c-header"]').length), 0);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#6128 an Arduino\'s sketch: Arduino C/C++, Check Syntax clean; an FPGA\'s C still Silinx HLS\'s', E, async (page) => {
  await makeProject(env, { name: 'AvrC', template: 'uart-avr', files: { 'uno/blink.ino': SKETCH, 'fpga/inc.c': '#include <xc.h>\nint inc(int a) { return a + 1; }\n' } });
  await page.openProject('AvrC');
  await page.showMessages();
  await open(page, 'uno/blink.ino');
  assert.deepEqual(await bar(page), ['Templates ▾', 'Try it', 'Check Syntax']);   // (its own Language Templates, #6532; its Try it, #6577)
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Syntax" (completed successfully|failed)[^\n]*$/);
  assert.deepEqual(await lastCheck(page), ['Analyzing Arduino C/C++ file "uno/blink.ino"', 'Process "Check Syntax" completed successfully']);
  // the System's FPGA's C: Silinx HLS's checks, its buttons
  await open(page, 'fpga/inc.c');
  assert.ok((await bar(page)).includes('C Simulation'));
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Syntax" failed \(1 error\(s\), 0 warning\(s\)\)$/);
  const l = await lastCheck(page);
  assert.equal(l[0], 'Analyzing Silinx HLS file "fpga/inc.c"');
  assert.match(l.find((x) => x.startsWith('ERROR')), /^ERROR:SilinxC - "fpga\/inc\.c" Line 1: the header 'xc\.h' is not one of Silinx HLS's/);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
