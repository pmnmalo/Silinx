// UI (#8049): a device with no board (gates-fpga made with no evaluation board, #6898: its own chip on its bench, switches
// and LEDs wired to the pins its constraints place its ports on) is tried as its chip on its bench, from the Design pane's
// device row and from the bench's own Try it alike: the bench's drawing opened, its Try it on, the chip running its top
// (core/bench-circuit.js: its package's pins its ports'); every switch off, its LEDs dark (0 is no prime); sw[1] clicked
// on the drawing (2), both lit; stopped, dark. The console's lines named Try it; Portuguese; no warnings. Its bench gone: its
// Try it refused, one message, the MCP's too (core/project-bench-model.js bareChipRefusal).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const lit = (page) => page.eval((ed) => ['D1', 'D2'].filter((x) => document.querySelector(`${ed} [data-kind="part"][data-id="${x}"] .circ-led.lit`)), ED);
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
const said = (page, re) => page.waitFor((s) => [...document.querySelectorAll('#console-log .ln')].some((l) => new RegExp(s).test(l.textContent)), [re.source], { what: re.source, timeout: 120000 });

async function chipProject(page, name) {
  await makeProject(env, { name, template: 'gates-fpga', board: null });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.Silinx.project.board), null);
}
// the bench's run ready, sw[1] (S2) clicked on the drawing: both LEDs lit; Try it stopped: dark
async function checkRun(page, run) {
  await said(page, new RegExp(`^Try it: ${run}: xc3s250e, bench ready, 1 board\\(s\\)\\.$`));
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-kind="part"][data-id="S2"]`), [ED], { what: 'its switches' });
  assert.deepEqual(await lit(page), []);
  await page.eval((ed) => document.querySelector(`${ed} [data-kind="part"][data-id="S2"] .circ-sw-knob`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })), ED);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} [data-kind="part"] .circ-led.lit`).length === 2, [ED], { what: 'led[0] and led[1] lit', timeout: 30000 });
  assert.deepEqual(await lit(page), ['D1', 'D2']);
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.deepEqual(await lit(page), []);
}

uiTest('#8049 a device with no board: its Design pane row\'s Try it runs its chip on its bench; sw[1] clicked, both LEDs lit', E, async (page) => {
  await chipProject(page, 'ChipTryRow');
  await page.rightClick('#hier .row .lbl', { text: 'xc3s250e-4-cp132' });
  await page.waitFor(() => [...document.querySelectorAll('body > .menu-popup .mi')].some((i) => i.textContent.trim() === 'Try it'), [], { what: 'Try it' });
  await page.click('body > .menu-popup .mi', { text: 'Try it' });
  await said(page, /^Try it: xc3s250e on its bench$/);
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench opened' });
  await checkRun(page, 'xc3s250e');   // (its lines the device's, #10766)
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#8049 a device with no board: the bench\'s own Try it runs its chip the same; Portuguese', E, async (page) => {
  await chipProject(page, 'ChipTryBench');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await checkRun(page, 'bench');
  // (in Portuguese: Experimentar: bancada)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.click(`${ED} .circ-sim-btn`);
  await said(page, /^Experimentar: bancada: xc3s250e, bench pronto\(s\), 1 placa\(s\)\.$/);
  await page.click(`${ED} .circ-sim-btn`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#8049 a device with no board whose bench holds no chip of it: its Try it refused, one message (the MCP\'s), Portuguese', E, async (page) => {
  // (its bench gone: no device row, a project being what its bench holds; its Try it called as the row's would)
  await makeProject(env, { name: 'ChipTryNone', template: 'gates-fpga', board: null });
  // (a project of before: its file removed on disk, as the MCP's test does; the server's Delete refuses a bench holding the
  // project's device, #7923, #8434)
  fs.rmSync(path.join(env.server.workspace, 'ChipTryNone/bench.circ.json'));
  await page.openProject('ChipTryNone');
  const tryChip = () => page.eval(async () => (await import('/js/circuit-try-bench.js')).tryChipBench('xc3s250e'));
  assert.equal(await tryChip(), false);
  assert.deepEqual(await bad(page), ['ERROR: Try it: xc3s250e: a device with no board is tried as its chip on its bench, with the circuit around it, and its bench holds no chip of it: place its chip on the bench, or choose its board (Design Properties)']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.equal(await tryChip(), false);
  assert.equal((await bad(page)).at(-1), 'ERROR: Experimentar: xc3s250e: um dispositivo sem placa é experimentado como o seu chip na sua bancada, com o circuito à sua volta, e a sua bancada não tem nenhum chip dele: coloque o seu chip na bancada, ou escolha a sua placa (Propriedades do Desenho)');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
}, { timeout: 240000 });
