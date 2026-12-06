// UI (#7550): Try it on a bench that holds boards (a multi-device project's, uart-fpga-pico: a Pico and a Basys2 joined by
// a cable) runs the circuit's own parts only: as it starts, one line in the console names its boards and says where they
// run, Emulate Bench; once per start, not again on its Reset. A circuit with no board (gates-circuit) says nothing of
// it. Portuguese; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const LINE = 'Try it runs the circuit\'s own parts; its boards (pico, fpga) and their designs run in Emulate Bench (the Emulate task: Bench ▸ Emulate Bench)';
const said = (page, re) => page.eval((s) => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => new RegExp(s).test(t)).length, re.source);

async function openBench(page, name, components = false) {
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  // (a multi-device project's bench opens first as its components, #6590, once its module loads, each time its project
  // opens (#7632: drawn so): Try it is the parts' view's)
  if (components) {
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn`)?.classList.contains('active'), [ED], { what: 'its components', timeout: 30000 });
    await page.click(`${ED} .circ-comp-btn`);
  }
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled && !document.querySelector(`${ed} .circ-comp-btn.active`); }, [ED], { what: 'Try it enabled', timeout: 30000 });
}
const tryIt = async (page) => { await page.click(`${ED} .circ-sim-btn`); await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar:not([hidden])`), [ED], { what: 'Try it on' }); };

uiTest('#7550 Try it on a bench with boards: the console names them and says they run in Emulate Bench, once per start; none for a circuit with no board; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryBoards', template: 'uart-fpga-pico' });
  await openBench(page, 'TryBoards', true);
  await tryIt(page);
  await page.waitFor((l) => [...document.querySelectorAll('#console-log .ln')].some((x) => x.textContent.endsWith(l)), [LINE], { what: 'the line' });
  // (stopped and started again: said again; not on a change while running)
  await page.click(`${ED} .circ-sim-btn`);
  await tryIt(page);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].filter((x) => /its boards \(pico, fpga\)/.test(x.textContent)).length === 2, [], { what: 'said again' });
  await page.click(`${ED} .circ-sim-btn`);
  // a circuit with no board: nothing said of boards
  await makeProject(env, { name: 'TryGates', template: 'gates-circuit' });
  await openBench(page, 'TryGates');
  const before = await said(page, /its boards \(/);
  await tryIt(page);
  await page.click(`${ED} .circ-sim-btn`);
  assert.equal(await said(page, /its boards \(/), before);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openBench(page, 'TryBoards', true);   // (its project opened again: its bench on its components again, #7632)
  await tryIt(page);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((x) => x.textContent.endsWith('Experimentar corre as peças do próprio circuito; as suas placas (pico, fpga) e os seus desenhos correm em Emular a Bancada (a tarefa Emular: Bancada ▸ Emular a Bancada)')), [], { what: 'the Portuguese line' });
  await page.click(`${ED} .circ-sim-btn`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
