// UI (#8799): the oscilloscope's front panel clicked as a bench scope's. On the bench, not trying it: each key an edit of
// the part's settings (the time base, a channel off, its position), its Properties showing it, Edit ▸ Undo taking it back;
// while trying the circuit: each key the run's view alone (a channel on again, the time base), at once, the part's
// settings kept and shown again once it stops; the bench's whole run (a Terminal on it, #7785): its scope recorded and
// measured, its keys the run's view; Portuguese (the new keys' tips, the POSITION legend, the Properties). No warnings.
// A probe on the FPGA's TX, which its UART's cable to a terminal takes too (#8806), and one on its RX, which the cable drives
// (#8844): its Try it runs with no error, the line read.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself } from './try-device.js';
import { oldSystemProject } from './old-system.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const OSC = `${ED} .circ-canvas [data-id=OSC1]`;
// a 50 Hz clock on CH1 (its pin at (0, 0)), CH2 free
const CIRC = { format: 'silinx-circuit', version: 1, name: 'scope', lang: 'vhdl',
  parts: [{ id: 'CLK1', type: 'clock', x: 0, y: 0, hz: 50 }, { id: 'OSC1', type: 'oscilloscope', x: 10, y: 30, tdiv: 5e-3 }],
  wires: [{ id: 'w1', points: [[0, 0], [10, 30]], color: 'yellow' }] };
const centre = (page, sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
const key = async (page, input) => page.click(await centre(page, `${OSC} [data-input="${input}"] rect`));
const part = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'OSC1'));
const texts = (page) => page.eval((o) => [...document.querySelectorAll(`${o} text.circ-scope-text`)].map((t) => t.textContent), OSC);
const lit = (page) => page.eval((o) => [1, 2].map((k) => document.querySelector(`${o} [data-input="scope-ch${k}"]`).classList.contains('on')), OSC);
const shown = (page, re) => page.waitFor((o, src) => [...document.querySelectorAll(`${o} text`)].some((t) => new RegExp(src).test(t.textContent)), [OSC, re.source], { what: String(re) });
const measured = (page, re, timeout = 15000) => page.waitFor((o, src) => new RegExp(src).test(document.querySelector(`${o} .circ-scope-meas.circ-scope-ch1`)?.textContent ?? ''), [OSC, re.source], { what: String(re), timeout });

uiTest('#8799 the oscilloscope\'s keys: on the bench its settings (undone by Edit ▸ Undo), while trying it the run\'s view alone; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ScopeKeys', start: 'circuit', top: '', files: { 'src/scope.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('ScopeKeys');
  await page.eval(() => window.SilinxApp.openFile('src/scope.circ.json'));
  await page.waitFor((o) => document.querySelector(`${o} .circ-scope-screen`), [OSC], { what: 'the scope drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.deepEqual(await texts(page), ['5 ms/div', '1.5 V', '1 V/div', '1 V/div']);
  assert.deepEqual(await lit(page), [true, true], 'both channels on, their keys lit');
  // its panel laid out as a bench scope's: no key over another, nor over a readout, every key within its case
  assert.deepEqual(await page.eval((o) => {
    const box = (e) => e.getBoundingClientRect(), over = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const keys = [...document.querySelectorAll(`${o} .circ-scope-btn`)].map((k) => [k.dataset.input, box(k.querySelector('rect'))]);
    const reads = [...document.querySelectorAll(`${o} text.circ-scope-text, ${o} .circ-scope-legend`)].map((t) => [t.textContent, box(t)]), c = box(document.querySelector(`${o} .circ-scope-case`));
    return [...keys.flatMap(([a, x], i) => keys.slice(i + 1).filter(([, y]) => over(x, y)).map(([b]) => `${a} over ${b}`)),
      ...keys.flatMap(([a, x]) => reads.filter(([, y]) => over(x, y)).map(([b]) => `${a} over '${b}'`)),
      ...keys.filter(([, x]) => x.left < c.left || x.right > c.right || x.bottom > c.bottom).map(([a]) => `${a} out of its case`)];
  }, OSC), []);
  assert.equal(await page.eval((o) => document.querySelectorAll(`${o} .circ-scope-btn`).length, OSC), 17, 'its 17 keys');
  // on the bench: each key an edit of its settings, its Properties with them
  await key(page, 'scope-t-up');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'OSC1').tdiv === 0.01, [], { what: 'its time base set' });
  await shown(page, /^10 ms\/div$/);
  await key(page, 'scope-ch2');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'OSC1').on2 === false, [], { what: 'CH2 off' });
  assert.deepEqual(await lit(page), [true, false]);
  await key(page, 'scope-p1-up');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'OSC1').pos1 === 2.5, [], { what: 'CH1 half a division up' });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-scope-in[data-prop="tdiv"]`), [ED], { what: 'OSC1 selected, its Properties' });
  assert.deepEqual(await page.eval((ed) => ['tdiv', 'on2', 'pos1'].map((k) => { const i = document.querySelector(`${ed} .circ-selection .circ-scope-in[data-prop="${k}"]`); return i.type === 'checkbox' ? i.checked : i.value; }), ED), ['0.01', false, '2.5']);
  await page.menu('Edit', 'Undo');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'OSC1').pos1 === 2, [], { what: 'undone' });
  assert.deepEqual(await part(page).then((p) => [p.tdiv, p.on2, p.pos1]), [0.01, false, 2]);
  // while trying it: the run's view alone, at once
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  // (its clock ticking in real time by the page's timers: about 50 Hz)
  await measured(page, /^CH1 f (4[5-9](\.\d+)?|5[0-5](\.\d+)?) Hz /);
  await key(page, 'scope-ch2');
  await page.waitFor((o) => document.querySelector(`${o} [data-input="scope-ch2"]`).classList.contains('on'), [OSC], { what: 'CH2 on in the view' });
  await key(page, 'scope-t-down');
  await shown(page, /^5 ms\/div$/);
  await key(page, 'scope-ch1');
  await page.waitFor((o) => !document.querySelector(`${o} .circ-scope-trace.circ-scope-ch1`) && !document.querySelector(`${o} .circ-scope-meas.circ-scope-ch1`), [OSC], { what: 'CH1 off: no trace, nothing measured' });
  assert.deepEqual(await part(page).then((p) => [p.tdiv, p.on1, p.on2]), [0.01, true, false], 'its settings kept');
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'stopped' });
  await shown(page, /^10 ms\/div$/);
  assert.deepEqual(await lit(page), [true, false], 'its own settings again');
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((o) => [...document.querySelectorAll(`${o} .circ-scope-legend`)].some((t) => t.textContent === 'POSIÇÃO'), [OSC], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((o) => ['scope-v2-down', 'scope-ch1', 'scope-p2-up'].map((k) => document.querySelector(`${o} [data-input="${k}"] title`).textContent), OSC),
    ['Escala do CH2: menos volts por divisão (um traço mais alto)', 'CH1 ligado ou desligado (aceso enquanto está ligado)', 'Posição do CH2: meia divisão mais acima']);
  assert.ok((await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field > span`)].map((l) => l.textContent), ED)).includes('Escala do CH2 (por divisão)'));
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

const BAR = '.doc:not([hidden]) .try-panel';
// (a Terminal on the bench: its Try it the bench's whole run, in its worker; the project's System document of before,
// moved onto its bench when it opens, #6477)
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'emu', nodes: [
  { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 0 },
  { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [], x: 300, y: 0 }], links: [] }, null, 2);

uiTest('#8799 the bench\'s Try it: its oscilloscope recorded by the run, measured; its keys the run\'s view', E, async (page) => {
  await makeProject(env, { name: 'ScopeRun', template: 'uart-fpga', files: { 'emu.sys.json': SYS, 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  oldSystemProject(env, 'ScopeRun');
  await page.setViewport(1440, 900);
  await page.openProject('ScopeRun');
  await tryBenchItself(page);
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running', timeout: 60000 });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await measured(page, /^CH1 f 50 Hz T 20 ms D 50 %/, 60000);
  await key(page, 'scope-t-up');
  await shown(page, /^10 ms\/div$/);
  await key(page, 'scope-ch1');
  await page.waitFor((o) => !document.querySelector(`${o} .circ-scope-trace.circ-scope-ch1`), [OSC], { what: 'CH1 off in the view' });
  assert.deepEqual(await part(page).then((p) => [p.tdiv, p.on1]), [5e-3, true], 'the bench\'s settings kept');
  await page.click(`${BAR} .sysemu-run`);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });

// (#8806: the uart example's FPGA on its Basys2, its UART cabled to a terminal, and OSC1's CH1 probe on the board's JA2,
// pin A3, its tx: the cable's from the board, read by the probe too; #8844: CH2's on JA3, pin J3, its rx, the cable's to the
// board, which a net of the scope alone reads)
const FPGA_SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'emu', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: { clk: 'B8', rx: 'J3', tx: 'A3', 'btn<0>': 'C6', 'led<0>': 'C5' }, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }], x: 300, y: 0 },
  { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 0 },
  { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [], x: 300, y: 200 },
], links: [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }] }, null, 2);
const PROBE = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl',
  parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 30, label: 'fpga' }, { id: 'OSC1', type: 'oscilloscope', x: 40, y: 80, tdiv: 1e-3 }],
  wires: [{ id: 'p', points: [[1, 30], [40, 80]], color: 'blue' }, { id: 'q', points: [[2, 30], [41, 80]], color: 'green' }] };

uiTest('#8806 #8844 an oscilloscope on the FPGA\'s TX and RX, the terminal\'s cable on them too: the bench\'s Try it runs with no error, the probe reads the line, the cable still carries it', E, async (page) => {
  await makeProject(env, { name: 'ScopeTx', template: 'uart-fpga', files: { 'emu.sys.json': FPGA_SYS, 'bench.circ.json': JSON.stringify(PROBE, null, 2) } });
  oldSystemProject(env, 'ScopeTx');
  await page.setViewport(1440, 900);
  await page.openProject('ScopeTx');
  await tryBenchItself(page);
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready', timeout: 90000 });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  // (the line idle, high: 3.3 V; the RX's too, the terminal's TX at rest, CH2's)
  await measured(page, /Vpp 0 V Vavg 3\.3 V$/, 60000);
  await page.waitFor((o) => /Vpp 0 V Vavg 3\.3 V$/.test(document.querySelector(`${o} .circ-scope-meas.circ-scope-ch2`)?.textContent ?? ''), [OSC], { what: 'CH2 on the idle RX', timeout: 15000 });
  // a byte typed on the terminal T1: echoed by the FPGA through the cable
  await page.click(`${ED} [data-id=T1] [data-input=term]`);
  await page.waitFor(() => document.activeElement?.classList.contains('circ-term-line'), [], { what: 'T1\'s line open' });
  await page.type('U');
  await page.key('Enter');
  await page.waitFor(() => /^U/.test(window.Silinx.active.circuitEditor.sim().boards().T1?.text ?? ''), [], { what: 'the echo', timeout: 60000 });
  await page.click(`${BAR} .sysemu-run`);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)|already drives|both the link/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
