// UI (#6803): the oscilloscope's front panel says what each key does, as a bench scope's: each group's legend over its
// keys (HORIZONTAL, TRIG LEVEL, TRIG SOURCE, SLOPE, TRIG MODE, VERTICAL and POSITION a row a channel, #8799), each key's
// tip, its keys drawn in the
// instrument's own colours (never the page's theme: black on black in the Board Emulator), each channel's measurement
// line shown before anything is measured; while trying a 74LS14's RC oscillator each key does what its tip says (the
// time base, the scale, the trigger's source, slope, level and mode); the function generator's DUTY legend and tips;
// Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const OSC = `${ED} .circ-canvas [data-id=OSC1]`;
// (U1, a 7414, its pin 1 at (0, 3): 1A (0, 3), 1Y (1, 3), GND (6, 3), VCC (0, 0); OSC1's CH1 on 1Y, CH2 on 1A)
const CIRC = { format: 'silinx-circuit', version: 1, name: 'osc', lang: 'vhdl',
  parts: [{ id: 'P1', type: 'supply', x: -20, y: -20 }, { id: 'U1', type: '7414', x: 0, y: 3 }, { id: 'R1', type: 'resistor', x: -10, y: 10, ohms: 1000 }, { id: 'C1', type: 'capacitor', x: -10, y: 20, farads: 1e-6 },
    { id: 'OSC1', type: 'oscilloscope', x: 20, y: 30, tdiv: 0.0005, level: 1.2 }],
  wires: [{ id: 'w1', points: [[-20, -20], [0, 0]], color: 'red' }, { id: 'w2', points: [[-20, -19], [6, 3]], color: 'black' }, { id: 'w3', points: [[1, 3], [-10, 10]], color: 'blue' },
    { id: 'w4', points: [[-6, 10], [0, 3]], color: 'blue' }, { id: 'w5', points: [[-10, 20], [0, 3]], color: 'blue' }, { id: 'w6', points: [[-9, 20], [-20, -19]], color: 'black' },
    { id: 'w7', points: [[20, 30], [1, 3]], color: 'yellow' }, { id: 'w8', points: [[21, 30], [0, 3]], color: 'blue' }] };
const FG = { format: 'silinx-circuit', version: 1, name: 'fg', lang: 'vhdl', parts: [{ id: 'FG1', type: 'function-generator', x: 0, y: 0, hz: 1000, duty: 50 }], wires: [] };
const KEYS = ['scope-t-down', 'scope-t-up', 'scope-v-down', 'scope-v-up', 'scope-source', 'scope-edge', 'scope-l-down', 'scope-l-up', 'scope-mode'];
const TIPS = ['Time base: less time a division (a faster sweep)', 'Time base: more time a division (a slower sweep)',
  'CH1\'s scale: fewer volts a division (a taller trace)', 'CH1\'s scale: more volts a division (a shorter trace)',
  'Trigger source: the channel whose edge starts the screen, CH1 or CH2', 'Trigger slope: its source\'s rising (↑) or falling (↓) edge',
  'Trigger level: 0.1 V lower', 'Trigger level: 0.1 V higher',
  'Trigger mode: AUTO sweeps without a trigger, NORMAL waits for one, SINGLE keeps the first (a click arms it again)'];
const centre = (page, sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
const panel = (page) => page.eval((o, keys) => ({
  legends: [...document.querySelectorAll(`${o} .circ-scope-legend`)].map((t) => t.textContent),
  keys: keys.map((k) => document.querySelector(`${o} [data-input="${k}"] text`)?.textContent),
  tips: keys.map((k) => document.querySelector(`${o} [data-input="${k}"] title`)?.textContent),
  screen: document.querySelector(`${o} [data-input="scope-screen"] title`)?.textContent,
  texts: [...document.querySelectorAll(`${o} text.circ-scope-text`)].map((t) => t.textContent),
}), OSC, KEYS);
const shown = (page, re) => page.waitFor((o, src) => [...document.querySelectorAll(`${o} text`)].some((t) => new RegExp(src).test(t.textContent)), [OSC, re.source], { what: String(re) });

uiTest('#6803 the oscilloscope\'s front panel: each key\'s legend and tip, its own colours; each key does its job while trying it; the generator\'s DUTY; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ScopePanel', start: 'circuit', top: '', files: { 'src/osc.circ.json': JSON.stringify(CIRC, null, 2), 'src/fg.circ.json': JSON.stringify(FG, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('ScopePanel');
  await page.eval(() => window.SilinxApp.openFile('src/osc.circ.json'));
  await page.waitFor((o) => document.querySelector(`${o} .circ-scope-screen`), [OSC], { what: 'the scope drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  // not trying it: every key labelled, its legend over it, its tip; each channel's line, nothing measured yet
  const p = await panel(page);
  assert.deepEqual(p.legends, ['HORIZONTAL', 'TRIG LEVEL', 'TRIG SOURCE', 'SLOPE', 'TRIG MODE', 'VERTICAL', 'POSITION']);
  assert.deepEqual(p.keys, ['−', '+', '−', '+', 'CH1', '↑', '−', '+', 'AUTO']);
  assert.deepEqual(p.tips, TIPS);
  assert.equal(p.screen, 'Cursors: a click on the screen sets A, then B: the time between them and each channel\'s volts at them');
  assert.deepEqual(p.texts, ['500 µs/div', '1.2 V', '1 V/div', '1 V/div']);
  assert.deepEqual(await page.eval((o) => [...document.querySelectorAll(`${o} .circ-scope-unmeasured`)].map((t) => t.textContent), OSC), ['CH1 f – T – D – Vpp – Vavg –', 'CH2 f – T – D – Vpp – Vavg –']);
  // the keys in the scope's own colours: grey keys, light labels (never the theme's, never black)
  assert.deepEqual(await page.eval((o) => { const k = document.querySelector(`${o} [data-input="scope-t-up"]`); return [getComputedStyle(k.querySelector('rect')).fill, getComputedStyle(k.querySelector('text')).fill]; }, OSC),
    ['rgb(74, 81, 92)', 'rgb(242, 244, 247)']);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [], { what: 'Check' });
  // Try it: measured; then each key, what it says
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((o) => document.querySelectorAll(`${o} .circ-scope-meas`).length === 2 && !document.querySelector(`${o} .circ-scope-unmeasured`), [OSC], { what: 'both channels measured', timeout: 15000 });
  // (the view as it was, part of it under Try it's panel, #8138: fitted again)
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  const key = async (input) => page.click(await centre(page, `${OSC} [data-input="${input}"] rect`));
  await key('scope-t-down'); await shown(page, /^200 µs\/div$/);
  await key('scope-t-up'); await shown(page, /^500 µs\/div$/);
  await key('scope-v-down'); await shown(page, /^500 mV\/div$/);
  assert.deepEqual(await page.eval((o) => [...document.querySelectorAll(`${o} text.circ-scope-text`)].map((t) => t.textContent).filter((x) => /V\/div$/.test(x)), OSC), ['500 mV/div', '1 V/div'], 'CH1\'s alone');
  await key('scope-v-up'); await shown(page, /^1 V\/div$/);
  await key('scope-l-up'); await shown(page, /^1\.3 V$/);
  await key('scope-l-down'); await shown(page, /^1\.2 V$/);
  await key('scope-source'); await shown(page, /^CH2$/);
  assert.ok(await page.eval((o) => document.querySelector(`${o} path.circ-scope-mark.circ-scope-ch2`) != null, OSC), 'the trigger\'s marks in CH2\'s colour');
  await key('scope-source'); await shown(page, /^CH1$/);
  await key('scope-edge'); await shown(page, /^↓$/);
  await key('scope-edge'); await shown(page, /^↑$/);
  await key('scope-mode'); await shown(page, /^NORMAL$/);
  await key('scope-mode'); await shown(page, /^SINGLE$/);
  await key('scope-mode'); await shown(page, /^AUTO$/);
  // in Portuguese: the legends, the tips, the mode
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((o) => document.querySelector(`${o} .circ-scope-legend`)?.textContent === 'HORIZONTAL' && [...document.querySelectorAll(`${o} .circ-scope-legend`)].some((t) => t.textContent === 'FONTE DISP.'), [OSC], { what: 'Portuguese' });
  const pt = await panel(page);
  assert.deepEqual(pt.legends, ['HORIZONTAL', 'NÍVEL DISP.', 'FONTE DISP.', 'FLANCO', 'MODO DISP.', 'VERTICAL', 'POSIÇÃO']);
  assert.deepEqual([pt.tips[0], pt.tips[4], pt.tips[8]], ['Base de tempo: menos tempo por divisão (um varrimento mais rápido)', 'Fonte do disparo: o canal cujo flanco começa o ecrã, CH1 ou CH2',
    'Modo do disparo: AUTO varre sem disparo, NORMAL espera por um, ÚNICO guarda o primeiro (um clique arma-o de novo)']);
  await key('scope-mode'); await key('scope-mode'); await shown(page, /^ÚNICO$/);
  await page.key('Escape');
  await page.waitFor((ed) => !document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'stopped' });
  // the function generator: its duty cycle's DUTY legend and its keys' tips
  await page.eval(() => window.SilinxApp.openFile('src/fg.circ.json'));
  const FG1 = `${ED} .circ-canvas [data-id=FG1]`;
  await page.waitFor((f) => document.querySelector(`${f} .circ-bench-legend`), [FG1], { what: 'the generator drawn' });
  const gen = () => page.eval((f) => [document.querySelector(`${f} .circ-bench-legend`).textContent, ...['sense-down', 'sense-up'].map((k) => document.querySelector(`${f} [data-input="${k}"] title`).textContent)], FG1);
  assert.deepEqual(await gen(), ['CICLO', 'Ciclo de trabalho: menos 5 % (um clique ao experimentar)', 'Ciclo de trabalho: mais 5 % (um clique ao experimentar)']);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  await page.waitFor((f) => document.querySelector(`${f} .circ-bench-legend`)?.textContent === 'DUTY', [FG1], { what: 'English' });
  assert.deepEqual(await gen(), ['DUTY', 'Duty cycle: 5 % less (a click while trying it)', 'Duty cycle: 5 % more (a click while trying it)']);
  assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
