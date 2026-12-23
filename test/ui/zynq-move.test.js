// UI (#9246, step 3): a function of a Zynq's PS program moved into the PL and back from the text editor's right-click menu
// (web/js/zynq-move-ui.js), and its two versions compared (step 4): regs-zynq's program with a gcd of its own. Move Function to the PL on its line: its HLS source written and
// opened, the driver in the program's document, the device's psFn; on the driver, Move Function Back to the PS, the program
// as it was; one Undo puts the function in the PL again; back from the HLS source too. A refusal in the console with its line, nothing written; the
// menu with no such item in another file. Portuguese. The console's exact warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const MAIN = 'zybo/ps/main.c', GCD = 'zybo/gcd.c', BENCH = 'bench.circ.json';
const PROGRAM = `#include <stdint.h>
int total;
uint8_t gcd(uint8_t a, uint8_t b) {
  while (a != b) { if (a > b) a -= b; else b -= a; }
  return a;
}
int add(int a) { total += a; return total; }
int main(void) { return gcd(48, 36) + add(1); }
`;
const TO_PL = 'Move Function to the PL', TO_PS = 'Move Function Back to the PS', COMPARE = 'Compare Function in the PS and the PL';
const LOOP = `WARNING: Move Function: ${MAIN}:4: Silinx HLS: the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)`;
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
const open = async (page, file) => {
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await page.waitFor((f) => window.Silinx.active?.path === f && document.querySelector('.doc:not([hidden]) .cm-content'), [file], { what: file });
};
// the right-click menu on the first line of the editor in front that holds `on`; `pick`: the item clicked
async function menu(page, on, pick = null) {
  const at = await page.waitFor((t) => { const l = [...document.querySelectorAll('.doc:not([hidden]) .cm-line')].find((x) => x.textContent.includes(t)); if (!l) return null; const r = l.getBoundingClientRect(); return { x: r.left + 30, y: r.top + r.height / 2 }; }, [on], { what: `the line ${on}` });
  await page.click(at, { button: 'right' });
  const items = await page.waitFor(() => { const l = [...document.querySelectorAll('body > .menu-popup .mi .lbl')].map((i) => i.textContent.trim()); return l.length ? l : null; }, [], { what: 'the context menu' });
  if (pick) await page.eval((p) => [...document.querySelectorAll('body > .menu-popup .mi')].find((i) => i.querySelector('.lbl').textContent.trim() === p).click(), pick);
  else await page.closeMenus();
  return items.filter((i) => /Function|Função/.test(i));
}
const psFn = async () => JSON.parse(await readWs(env, 'ZMove', BENCH)).parts.find((p) => p.label === 'zybo').psFn ?? null;
const text = (page) => page.eval(() => window.Silinx.active.editor.getValue());
const settled = (page) => page.waitFor(() => window.SilinxApp.history.settled(), [], { what: 'the command finished' });

uiTest('#9246 Move Function to the PL and Back to the PS from the editor\'s menu: the files, the documents, Undo, a refusal, Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ZMove', template: 'regs-zynq', files: { [MAIN]: PROGRAM } });
  await page.openProject('ZMove');
  await page.showMessages();
  await open(page, MAIN);
  assert.deepEqual(await menu(page, 'int add('), [TO_PL, COMPARE]);
  // refused: its line, nothing written
  await menu(page, 'int add(', TO_PL);
  await page.waitConsole(/^ERROR: Move Function: zybo\/ps\/main\.c:7: add uses the global variable 'total', in the program's memory$/m);
  assert.equal(await readWs(env, 'ZMove', MAIN), PROGRAM);
  assert.equal(await psFn(), null);
  // into the PL
  await menu(page, 'uint8_t gcd(', TO_PL);
  await page.waitConsole(/^zybo: gcd moved into the PL: its C in zybo\/gcd\.c, for Silinx HLS; in zybo\/ps\/main\.c, a driver of its registers at 0x43C10000$/m);
  await page.waitFor((f) => window.Silinx.active?.path === f, [GCD], { what: 'its HLS source opened' });
  await settled(page);
  const driver = await readWs(env, 'ZMove', MAIN);
  assert.match(driver, /silinx:pl gcd:/);
  assert.match(await readWs(env, 'ZMove', GCD), /#pragma HLS INTERFACE s_axilite/);
  assert.equal(await psFn(), GCD);
  await open(page, MAIN);
  await page.waitFor((t) => window.Silinx.active.editor.getValue() === t, [driver], { what: 'the driver in the program\'s document' });
  // back, on the driver
  assert.deepEqual(await menu(page, 'silinx:pl gcd:'), [TO_PS, COMPARE]);
  assert.deepEqual(await menu(page, 'int add('), [TO_PL, COMPARE]);
  await menu(page, 'silinx:pl gcd:', TO_PS);
  await page.waitConsole(/^zybo: gcd moved back into the PS: its C in zybo\/ps\/main\.c, as zybo\/gcd\.c had it; zybo\/gcd\.c sent to the trash$/m);
  await page.waitFor((t) => window.Silinx.active?.path === 'zybo/ps/main.c' && window.Silinx.active.editor.getValue() === t, [PROGRAM], { what: 'the program as it was' });
  await settled(page);
  assert.equal(await readWs(env, 'ZMove', MAIN), PROGRAM);
  assert.equal(await psFn(), null);
  assert.ok(!(await page.eval((f) => window.SilinxApp.S.fileTree.includes(f), GCD)));
  assert.ok(!(await page.eval((f) => window.Silinx.docs?.some((d) => d.path === f) ?? false, GCD)), 'its HLS source\'s document closed');
  // one Undo: in the PL again; then back from its HLS source
  await page.eval(() => window.SilinxApp.history.undo());
  await page.waitFor((f) => window.SilinxApp.S.fileTree.includes(f), [GCD], { what: 'the HLS source again' });
  await settled(page);
  assert.equal(await readWs(env, 'ZMove', MAIN), driver);
  assert.equal(await psFn(), GCD);
  await open(page, GCD);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual(await menu(page, 'gcd('), ['Mover Função de Volta para o PS', 'Comparar Função no PS e na PL']);
    await menu(page, 'gcd(', 'Mover Função de Volta para o PS');
    await page.waitConsole(/^zybo: gcd movida de volta para o PS: o seu C em zybo\/ps\/main\.c, como estava em zybo\/gcd\.c; zybo\/gcd\.c enviado para o lixo$/m);
    await page.waitFor((t) => window.Silinx.active?.path === 'zybo/ps/main.c' && window.Silinx.active.editor.getValue() === t, [PROGRAM], { what: 'the program as it was, again' });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.equal(await text(page), PROGRAM);
  assert.equal(await psFn(), null);
  // (a version kept before each command that found something new: the refused one's; none for the move into the PL, nothing
  // changed since; the first move back's; none for the second, the files the same)
  const versions = await page.eval(async () => (await (await import('/js/api.js')).api.listVersions('ZMove')).versions.map((v) => v.reason).filter((r) => r === 'before-function'));
  assert.equal(versions.length, 2, versions.join(', '));
  // (a VHDL file: no such item)
  await open(page, 'zybo/counter.vhd');
  assert.deepEqual(await menu(page, 'entity'), []);
  assert.deepEqual(await problems(page), ["ERROR: Move Function: zybo/ps/main.c:7: add uses the global variable 'total', in the program's memory", LOOP]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#9246 Compare Function in the PS and the PL: its figures in the console, nothing written; a refusal; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ZCmp', template: 'regs-zynq', files: { [MAIN]: PROGRAM } });
  await page.openProject('ZCmp');
  await page.showMessages();
  await open(page, MAIN);
  const bench = await readWs(env, 'ZCmp', BENCH);
  await menu(page, 'int add(', COMPARE);
  await page.waitConsole(/^ERROR: Compare Function: zybo\/ps\/main\.c:7: add uses the global variable 'total', in the program's memory$/m);
  await menu(page, 'uint8_t gcd(', COMPARE);
  await page.waitConsole(/^\s*the same results in both$/m);
  const said = (await page.consoleText()).split('\n').map((l) => l.trim());
  const at = said.indexOf('zybo: gcd in the PS and in the PL, the same 1 call of zybo/ps/main.c');
  assert.ok(at >= 0, said.join('\n'));
  assert.match(said[at + 1], /^in the PS: \d+ steps a call, \d+ in all \(steps of Silinx's C interpreter, not Cortex-A9 cycles\)$/);
  assert.match(said[at + 2], /^in the PL: \d+ cycles a call, \d+ in all \(of FCLK0, 50 MHz, from ap_start to ap_done, without the driver's register accesses\)$/);
  assert.match(said[at + 3], /^its hardware, as Silinx HLS reports it: latency at least \d+ cycles, /);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await menu(page, 'uint8_t gcd(', 'Comparar Função no PS e na PL');
    await page.waitConsole(/^\s*os mesmos resultados em ambos$/m);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual([await readWs(env, 'ZCmp', MAIN), await readWs(env, 'ZCmp', BENCH)], [PROGRAM, bench]);
  assert.deepEqual(await problems(page), ["ERROR: Compare Function: zybo/ps/main.c:7: add uses the global variable 'total', in the program's memory"]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
