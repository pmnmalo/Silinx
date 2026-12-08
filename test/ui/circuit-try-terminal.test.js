// UI (#7785, phase 3 of its plan: the bench's Try it on its own drawing, its Terminals with it): a bench whose Terminal is
// cabled to the FPGA's UART (uart-fpga-pico's, its Pico replaced by a Terminal): on Try it, a click on the Terminal's
// screen opens a line over it; "A" and Enter sent, the FPGA echoes it, the Terminal's screen shows it and the Basys2's
// LEDs its byte (0x41: LD0 and LD6); Escape closes the line; stopped, the screen as drawn before, no line. Portuguese:
// the line's placeholder. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const BENCH = {
  format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', system: 'term_fpga', vhdlStandard: '2008', wires: [],
  cables: [{ id: 'console', a: 'term.serial', b: 'fpga.uart' }],
  parts: [
    { id: 'T1', type: 'terminal', label: 'term', x: 0, y: 10, interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] },
    { id: 'F1', type: 'fpga-basys2', label: 'fpga', x: 40, y: 0, module: 'uart', variant: '250', constraints: 'fpga/uart.ucf', lang: 'vhdl', vhdlStandard: '2008',
      interfaces: [{ name: 'uart', kind: 'uart', tx: 'JA2', rx: 'JA3', baud: 9600, frame: '8N1' }] },
  ],
};

async function tryBench(page, name) {
  await makeProject(env, { name, template: 'uart-fpga-pico', files: { 'bench.circ.json': `${JSON.stringify(BENCH, null, 2)}\n` } });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  // (a multi-device project's bench opens on its components, #6590)
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn`)?.classList.contains('active'), [ED], { what: 'its components', timeout: 30000 });
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled && !document.querySelector(`${ed} .circ-comp-btn.active`); }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((x) => /(Try it: bench|Experimentar: bancada): .* (ready|pronto\(s\)), 1 (board|placa)\(s\)\.$/.test(x.textContent)), [], { what: 'the bench ready', timeout: 120000 });
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-id="T1"] [data-input="term"]`), [ED], { what: 'the Terminal live' });
}
const openLine = (page) => page.eval((ed) => document.querySelector(`${ed} [data-id="T1"] [data-input="term"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })), ED);
const screen = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id="T1"] .circ-term-text`)].map((t) => t.textContent).join('\n'), ED);

uiTest('#7785 a bench\'s Terminal on its Try it: a line typed on its screen, sent to the FPGA, its echo shown there; the FPGA\'s LEDs its byte', E, async (page) => {
  await tryBench(page, 'TryTerm');
  await openLine(page);
  await page.waitFor(() => document.activeElement?.classList.contains('circ-term-line'), [], { what: 'the line open, focused' });
  await page.type('A');
  await page.key('Enter');
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} [data-id="T1"] .circ-term-text`)].some((t) => t.textContent.includes('A')), [ED], { what: 'the echo on the screen', timeout: 60000 });
  await page.waitFor((ed) => document.querySelectorAll(`${ed} [data-id="F1"] .circ-bd-led.circ-bd-on`).length === 2, [ED], { what: 'LD0 and LD6 lit', timeout: 30000 });
  assert.match(await screen(page), /A/);
  // (the line kept for the next one; Escape closes it)
  assert.equal(await page.eval(() => document.querySelector('.circ-term-line')?.value), '');
  await page.key('Escape');
  assert.equal(await page.eval(() => document.querySelectorAll('.circ-term-line').length), 0);
  // stopped: the Terminal drawn as before, no line
  await openLine(page);
  await page.waitFor(() => !!document.querySelector('.circ-term-line'), [], { what: 'the line open again' });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  await page.waitFor(() => !document.querySelector('.circ-term-line'), [], { what: 'the line closed' });
  assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} [data-id="T1"] [data-input="term"]`).length, ED), 0);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });

uiTest('#7785 a bench\'s Terminal\'s line in Portuguese', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await tryBench(page, 'TryTermPt');
  await openLine(page);
  await page.waitFor(() => document.querySelector('.circ-term-line')?.placeholder === 'Escreva uma linha, Enter envia-a', [], { what: 'its placeholder in Portuguese' });
  await page.key('Escape');
  await page.click(`${ED} .circ-sim-btn`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
