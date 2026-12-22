// UI (#5497): the triggers of a Simulate run set in the simulation view. An Arduino and an FPGA by UART: Triggers… lists
// none; one added on the cable's wire from the Uno (a byte that cannot be, refused beside its fields; then 'i'), kept in
// the Simulation Properties; Run stops at it, said in the console, no step offered; Run on stops at no other (the byte sent
// once); the view opened again has it from the start; an edge of a pin in place of it; removed. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { oldSystemProject } from './old-system.js';
import { intelHex, echoProgram } from '../avr-asm.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden])';
const FPGA = { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: { rx: 'J3', tx: 'A3' }, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }], x: 300, y: 0 };
const UNO = { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/echo.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 0 };
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'uart_avr', nodes: [UNO, FPGA], links: [{ id: 'serial', kind: 'uart', a: 'uno.Serial', b: 'fpga.uart' }] }, null, 2);

const kept = (page) => page.eval(() => window.SilinxApp.S.project.system?.simulate?.triggers ?? []);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
const openDialog = async (page) => { await page.click(`${ED} .sys-triggers`); await page.waitFor(() => document.querySelector('.dlg .sys-trig-dlg'), [], { what: 'the dialog', timeout: 60000 }); };
const set = (page, sel, value) => page.eval((s, v) => { const e = document.querySelector(`.dlg ${s}`); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, sel, value);
const accept = (page) => page.click('.dlg .primary');
const closed = (page) => page.waitFor(() => !document.querySelector('.dlg .sys-trig-dlg'), [], { what: 'the dialog closed' });
const openView = async (page) => {
  await page.eval(() => import('/js/bench-sim-open.js').then((m) => { m.openSystemSimulation('bench.circ.json'); }));
  await page.waitFor((ed) => window.Silinx.active?.id === 'syssim:bench.circ.json' && document.querySelector(`${ed} .sys-triggers`), [ED], { what: 'the simulation view' });
};

uiTest('#5497 a trigger on a UART cable\'s byte set in the simulation view: the run stops there and goes on; kept; an edge; removed; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'Trig', template: 'uart-fpga', files: { 'uart_avr.sys.json': SYS, 'fw/echo.hex': intelHex(echoProgram()) } });
  oldSystemProject(env, 'Trig');
  await page.openProject('Trig');
  await openView(page);
  await openDialog(page);
  assert.equal(await page.eval(() => document.querySelector('.dlg .sys-trig-none').hidden), false);
  await page.click('.dlg .sys-trig-add');
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg .sys-trig-none').hidden, document.querySelector('.dlg .sys-trig-kind').value, [...document.querySelector('.dlg .sys-trig-on').options].map((o) => o.value)]),
    [true, 'uart', ['serial', 'serial_uno', 'serial_fpga']]);
  await set(page, '.sys-trig-on', 'serial_uno');
  await set(page, '[data-field=byte]', '300');
  await accept(page);
  await page.waitFor(() => document.querySelector('.dlg .dlg-err:not([hidden])'), [], { what: 'the refusal' });
  assert.equal(await page.eval(() => document.querySelector('.dlg .dlg-err').textContent), 'triggers[0]: byte: a byte, 0 to 255');
  await set(page, '[data-field=byte]', '\'i\'');
  await accept(page);
  await closed(page);
  await page.waitFor(() => window.SilinxApp.S.project.system?.simulate?.triggers?.length === 1, [], { what: 'kept' });
  assert.deepEqual(await kept(page), [{ kind: 'uart', on: 'serial_uno', byte: 105 }]);
  // Run right after OK: stopped at the byte, said, no step (its first time, at 2 ms: the byte is sent again at 69 ms)
  await page.click(`${ED} .sys-run-for`);
  await page.waitConsole(/^Simulate Bench: stopped by the trigger serial_uno byte 0x69 'i', at [\d.]+ ms\.$/m, { timeout: 60000 });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .sys-step`).hidden, ED), true);
  const at = await page.eval(() => window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state().now);
  assert.ok(at > 1e9 && at < 3e9, String(at));
  // Run on: from there
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor((t) => { const s = window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state(); return !s.running && s.now > t; }, [at], { what: 'the run on', timeout: 60000 });
  // Restart: the trigger there from the start
  await page.click(`${ED} .sys-restart`);
  await page.waitFor(() => window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.now === 0, [], { what: 'restarted', timeout: 60000 });
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor((t) => { const s = window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state(); return s && !s.running && s.now === t; }, [at], { what: 'stopped at the same time', timeout: 60000 });
  // an edge of a pin in place of it: its kind changed, its signals the pins too
  await openDialog(page);
  assert.equal(await page.eval(() => document.querySelector('.dlg [data-field=byte]').value), '0x69');
  await set(page, '.sys-trig-kind', 'edge');
  await set(page, '.sys-trig-on', 'fpga.tx');
  await set(page, '.sys-trig-edge', 'falling');
  await accept(page);
  await closed(page);
  await page.waitFor(() => window.SilinxApp.S.project.system?.simulate?.triggers?.[0]?.kind === 'edge', [], { what: 'the edge kept' });
  assert.deepEqual(await kept(page), [{ kind: 'edge', on: 'fpga.tx', edge: 'falling' }]);
  await page.click(`${ED} .sys-run-for`);
  await page.waitConsole(/^Simulate Bench: stopped by the trigger fpga\.tx falling, at [\d.]+ ms\.$/m, { timeout: 60000 });
  // Portuguese: the button, the dialog
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-triggers`)?.textContent === 'Disparos…', [ED], { what: 'Disparos…' });
  await openDialog(page);
  await page.waitFor(() => document.querySelector('.dlg .sys-trig-add')?.textContent === 'Adicionar Disparo', [], { what: 'the dialog in Portuguese' });
  assert.deepEqual(await page.eval(() => [...document.querySelector('.dlg .sys-trig-kind').options].map((o) => o.textContent)), ['Flanco', 'Byte da UART', 'Transferência SPI', 'Transferência I²C']);
  // removed: none kept
  await page.click('.dlg .sys-trig-del');
  await accept(page);
  await closed(page);
  await page.waitFor(() => !window.SilinxApp.S.project.system?.simulate?.triggers, [], { what: 'none kept' });
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)), []);
});
