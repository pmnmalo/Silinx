// UI (#7288, #7081's for its .s): Try it an STM32's assembly routine in the code editor: a Nucleo-F401RE's sub.s's Try it,
// the green Try it panel under the code, its routines (its code's labels), its input registers' example (r0..r12) as its
// placeholder; Call: the node's program built as its Build builds it by clang in the page's worker (@silinx/clang-arm,
// served here as the published editions download it; the editor's text, not saved), the routine run on the emulated
// STM32 from main, its registers, xPSR's flags, the SRAM it changed by its label, its cycles in the panel, its line in the
// console; a register not an input said. A .S's Try it (clang's preprocessed assembly). Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const MAIN = 'int main(void) { for (;;) ; }\n';
const SUB = `        .syntax unified
        .thumb
        .data
sum:    .word 0
        .text
twice:  adds  r0, r0, r0
        ldr   r1, =sum
        str   r0, [r1]
        bx    lr
zero:   subs  r0, r0, r0
        bx    lr
        .ltorg
`;
const DOT_S = `#define BIT 5
        .syntax unified
        .thumb
        .text
bit:    movs  r0, #(1 << BIT)
        bx    lr
`;
const P = '.doc:not([hidden]) .try-routine';
const shown = (page) => page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-line`)].map((l) => l.textContent), P);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const open = async (page, file, text) => {
  await page.eval(async (f) => (await import('/js/app.js')).app.openFile(f), file);
  await page.waitFor((t) => (document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '').includes(t) && !!document.querySelector('.doc:not([hidden]) .try-routine-btn'), [text], { what: `${file}, its Try it` });
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: `${file}'s panel` });
};

uiTest('#7288 Try it an STM32\'s assembly routine: its routines, a call built by clang in the page and run, its registers, flags and memory; a .S; Portuguese', E, async (page) => {
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'StmAsm', 'nucleo-f401re');
  await page.eval(async (main, sub, dotS) => {
    const d = window.SilinxApp.findDoc('file:nucleo/main.c');
    if (d) await window.SilinxApp.closeDoc(d);
    const { api } = await import('/js/api.js');
    await api.writeFile('StmAsm', 'nucleo/main.c', main);
    await api.writeFile('StmAsm', 'nucleo/sub.s', sub);
    await api.writeFile('StmAsm', 'nucleo/bit.S', dotS);
    await (await import('/js/app.js')).app.reloadProject();
  }, MAIN, SUB, DOT_S);
  // (clang-arm's bundle served by this server's /vendor/clang-arm, as the editions' LAYOUT says)
  await page.eval(() => { globalThis.SILINX_ASSETS = new URL('/', location.href).href; });
  await open(page, 'nucleo/sub.s', 'twice:');
  assert.deepEqual(await page.eval((p) => [[...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), document.querySelector(`${p} .try-routine-regs`).placeholder, document.querySelector(`${p} .try-routine-call`).title], P),
    [['twice', 'zero'], 'r0=5 r1=0x1F', 'Call the routine with these registers, until it returns']);
  await page.fill(`${P} .try-routine-regs`, 'r0=21');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^twice returned/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'twice\'s results', timeout: 240000 })
    .catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-6).join('\n')}`); });
  const [first, regs, ...rest] = await shown(page);
  assert.match(first, /^twice returned after \d+ cycle\(s\)\.$/);
  assert.match(regs, /^Registers changed: r0 0x00000015 → 0x0000002A, r1 0x[0-9A-F]{8} → 0x2000[0-9A-F]{4}\.$/);   // (r1 sum's address)
  assert.deepEqual(rest, ['Flags: N=0 Z=0 C=0 V=0.', 'Memory changed: sum+0 0x00 → 0x2A.', 'Pins changed: none.']);
  await page.waitConsole(/^Try it nucleo\/sub\.s: twice returned after \d+ cycle\(s\)\.$/m);
  assert.ok((await lines(page)).includes('Try it nucleo/sub.s: twice built by clang…'));
  // a register not an input: said, nothing built
  await page.fill(`${P} .try-routine-regs`, 'r13=1');
  await page.click(`${P} .try-routine-call`);
  await page.waitConsole(/^ERROR: Try it: r13: not an input register \(r0\.\.r12\)$/m);
  // Portuguese: its results, its line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.fill(`${P} .try-routine-pick`, 'zero');
  await page.fill(`${P} .try-routine-regs`, 'r0=7');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^zero retornou ao fim de \d+ ciclo\(s\)\.$/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'its result in Portuguese', timeout: 120000 });
  assert.deepEqual((await shown(page)).slice(1), ['Registos alterados: r0 0x00000007 → 0x00000000.', 'Flags: N=0 Z=1 C=1 V=0.', 'Memória alterada: nenhuma.', 'Pinos alterados: nenhum.']);
  await page.waitConsole(/^Experimentar nucleo\/sub\.s: zero construída pelo clang…$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // a .S: its Try it, a routine of its #defined names
  await open(page, 'nucleo/bit.S', 'bit:');
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), P), ['bit']);
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^bit returned/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'bit\'s results', timeout: 120000 });
  assert.match((await shown(page))[1], /^Registers changed: r0 0x[0-9A-F]{8} → 0x00000020\.$/);
  // (no warnings; the one error the register's)
  const said = (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.deepEqual([...new Set(said)], ['ERROR: Try it: r13: not an input register (r0..r12)']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 400000 });
