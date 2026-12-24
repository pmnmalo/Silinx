// UI (#4690, after #9231's Pico): a Zynq's PS program simulated as compiled ARM code in Simulate Bench: a breakpoint set in
// the gutter of its main.c; the run stops there, its line in the console, its call stack by the C functions, its registers
// (R0..R12, SP, LR, PC, CPSR) and its on-chip memory's rows with its globals' labels; Step Over to the next line, Step Out
// to main; its globals in the waves. Portuguese (a panel's caption). No warnings. The same program interpreted: it does not
// stop, the console's one warning saying its breakpoints are not used. Its ELF built by clang, as the browser edition's.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { psProgram, psRecord } from '../../core/zynq-ps-compile.js';
import { compilePs } from '../zynq-ps-arm-lib.mjs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const FILE = 'zybo/ps/main.c', BENCH = 'bench.circ.json', SIM = `syssim:${BENCH}`, D = '.doc:not([hidden])';
const MAIN = `#include <stdint.h>
volatile uint32_t count;
volatile uint8_t flag;
__attribute__((noinline)) void bump(uint32_t n) {
  count += n;
  flag ^= 1;
}
int main(void) {
  for (;;) {
    bump(3);
    count ^= 0;
  }
}
`;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const problems = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));

// uart-zynq with that program, its device's psEngine `engine`, its compiled program and the record of its source, open
async function open(page, name, engine) {
  await makeProject(env, { name, template: 'uart-zynq', files: { [FILE]: MAIN } });
  if (engine) {
    const at = path.join(env.server.workspace, name, BENCH), bench = JSON.parse(fs.readFileSync(at, 'utf8'));
    bench.parts.find((p) => p.label === 'zybo').psEngine = engine;
    fs.writeFileSync(at, JSON.stringify(bench, null, 1));
  }
  const out = path.join(env.server.workspace, name, 'build/nodes/zybo/ps');
  fs.mkdirSync(path.join(out, 'out'), { recursive: true });
  fs.writeFileSync(path.join(out, 'out/zybo.elf'), await compilePs(MAIN));
  fs.writeFileSync(path.join(out, 'built-from.json'), JSON.stringify(await psRecord(psProgram({ id: 'zybo', board: 'zybo-z7', variant: '20' }, [FILE]), async () => MAIN)));
  await page.openProject(name);
  await page.eval(async (f) => (await import('/js/app.js')).app.openFile(f), FILE);
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /void bump/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'main.c, its gutter' });
  // (a click on the breakpoints' gutter at line 5, as test/ui/pico-c-debugger.test.js's)
  await page.click(await page.eval(() => {
    const g = document.querySelector('.doc:not([hidden]) .cm-bp-gutter').getBoundingClientRect();
    const num = [...document.querySelectorAll('.doc:not([hidden]) .cm-lineNumbers .cm-gutterElement')].find((e) => e.offsetHeight > 0 && e.textContent === '5').getBoundingClientRect();
    return { x: Math.round(g.left + g.width / 2), y: Math.round(num.top + num.height / 2) };
  }));
  await page.waitFor(() => JSON.stringify(window.SilinxApp.S.project.system?.simulate?.breakpoints) === '[{"file":"zybo/ps/main.c","line":5}]', [], { what: 'its breakpoint kept' });
  await page.eval((b) => import('/js/bench-sim-open.js').then((m) => { m.openSystemSimulation(b); }), BENCH);
  await page.waitFor((d, id) => window.Silinx.active?.id === id && document.querySelector(`${d} .sys-run-for`), [D, SIM], { what: 'the simulation view' });
  await page.click(`${D} .sys-run-for`);
}

uiTest('#4690 a Zynq\'s compiled PS program: a breakpoint on its C stops Simulate Bench, its call stack, registers and memory; Step Over, Step Out; its globals in the waves; Portuguese; no warnings', E, async (page) => {
  await page.setViewport(1680, 1050);
  await open(page, 'PsDbg', 'arm');
  await page.waitConsole(/^Simulate Bench: Call stack: bump \(zybo\/ps\/main\.c:5\) ← main \(zybo\/ps\/main\.c:10\)\.$/m, { timeout: 90000 });
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .sys-frame`)].map((f) => f.textContent), D), ['bump zybo/ps/main.c:5', 'main zybo/ps/main.c:10']);
  await page.waitFor((d) => !!document.querySelector(`${d} .sys-reg[data-node="zybo_ps"] .sys-reg-v`), [D], { what: 'the registers' });
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .sys-reg[data-node="zybo_ps"] .sys-reg-v`)].map((v) => v.dataset.reg), D),
    [...Array.from({ length: 13 }, (_, i) => `R${i}`), 'SP', 'LR', 'PC', 'CPSR']);
  assert.match(await page.eval((d) => document.querySelector(`${d} .sys-mem`).textContent, D), /count\+0/);
  const stacks = async () => (await lines(page)).filter((l) => /^Simulate Bench: Call stack: /.test(l));
  for (const [b, want] of [['over', 'bump (zybo/ps/main.c:6) ← main (zybo/ps/main.c:10).'], ['out', 'main (zybo/ps/main.c:11).']]) {
    const n = (await stacks()).length;
    await page.click(`${D} .sys-step-${b}`);
    await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Simulate Bench: Call stack: /.test(l.textContent)).length > k, [n], { what: `Step ${b}` });
    assert.equal((await stacks())[n], `Simulate Bench: Call stack: ${want}`);
  }
  assert.deepEqual(await problems(page), []);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .sys-stack .sys-reg-cap`)?.textContent === 'Pilha de chamadas de zybo_ps', [D], { what: 'Pilha de chamadas' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await page.click(`${D} .sys-waves`);
  await page.waitFor(() => /^syswaves:/.test(window.Silinx.active?.id ?? '') && document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'the waves' });
  const sigs = await page.eval(() => window.SilinxApp.findDoc(window.Silinx.active.id).view.state.rows.filter((r) => /\.vars\./.test(r.sig?.path ?? '')).map((r) => [r.sig.path.replace(/^.*?(?=zybo_ps)/, ''), r.sig.t.w]));
  assert.deepEqual(sigs.sort(), [['zybo_ps.vars.count', 32], ['zybo_ps.vars.flag', 8]]);
  assert.deepEqual(page.console.filter((c) => /^(error|warn)/.test(c.type)).map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#4690 the same program interpreted: Simulate Bench does not stop at its breakpoint, one warning saying so', E, async (page) => {
  await open(page, 'PsInterp', null);
  await page.waitConsole(/breakpoints of its PS's program/, { timeout: 90000 });
  const said = await problems(page);
  assert.equal(said.length, 1, said.join('\n'));
  assert.match(said[0], /^WARNING: zybo: the breakpoints of its PS's program \(zybo\/ps\/main\.c:5\) are not used: its C is interpreted\. Set PS program simulated as to Compiled ARM code in its Properties$/);
  assert.equal((await lines(page)).some((l) => /Call stack/.test(l)), false);
  await page.click(`${D} .sys-run`);   // (Pause: its run of 100 ms not waited for)
}, { timeout: 300000 });
