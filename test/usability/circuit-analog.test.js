// Usability (#9253, area D): a circuit's analog side as a person goes through it (docs/user/en/circuits-reference.md,
// #5382, #5383, #5384, #5386). A Circuit project's bench: a function generator, a resistor and a capacitor placed from the
// Parts panel and wired with the Wire tool, an oscilloscope on the generator (CH1) and the capacitor (CH2); the generator
// set to 100 Hz in its Properties; Check Circuit; Try it: the capacitor's trace read off the scope's screen, its time
// constant the RC's ((1 kΩ + the generator's 50 Ω) × 1 µF, 1.05 ms) within 3 %; its measurements; the run simulated again by ngspice (its WebAssembly
// engine, eecircuit-engine, downloaded as the circuit-ngspice UI test downloads it): the capacitor's range ngspice's as
// the built-in solver's, within 0.1 V. The adc-pmod example's Try it: its potentiometer at 50 % read by the Pmod AD1 as
// 0x800 on the Basys2's displays and LEDs (⌊VIN × 4096 / VCC⌋), its + clicked: 60 %, 0x666; a second + a to-do (#9270).
// After every step the project's state, the Errors and Warnings tabs and the console's lines exactly. In Portuguese
// too (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import { setupUi, uiTest, makeProject } from '../ui/harness.js';
import { BenchSession } from './lib/bench-project.js';
import { analogActions, rcTau } from './lib/analog-actions.js';
import { SLOW } from './lib/mcu-actions.js';
import { same } from './lib/project-session.js';

const FILE = 'test/usability/circuit-analog.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALONE = (id, part) => `WARNING:Circuit - "bench.circ.json": ${id} (${part}) joins nothing`;

// the RC under the bench's breadboard: the generator FG1 (OUT, COM), R1, C1; the oscilloscope OSC1 right of the
// breadboard (its leads CH1, CH2 under its screen, its drawing above them)
const PARTS = [['function-generator', 0, 22, 'FG1', 'Function generator'], ['resistor', 4, 22, 'R1', 'Resistor'], ['capacitor', 10, 22, 'C1', 'Capacitor'], ['oscilloscope', 36, 22, 'OSC1', 'Oscilloscope']];
const WIRES = [
  ['OUT to R1', [[0, 22], [0, 20], [4, 20], [4, 22]], ['FG1', 'R1']],
  ['R1 to C1', [[8, 22], [10, 22]], ['C1']],
  ['C1 to COM', [[11, 22], [11, 26], [1, 26], [1, 22]], []],
  ['CH1 to OUT', [[36, 22], [36, 28], [-2, 28], [-2, 24], [0, 24], [0, 22]], ['OSC1']],
  ['CH2 to C1', [[37, 22], [37, 19], [10, 19], [10, 22]], []],
];
// ngspice's lines: its run, its note, each channel's range (English or Portuguese); its download said once, left out
const SPICE = '(bench\\.circ\\.json): ngspice';
const RUNNING = new RegExp(`^${SPICE}: (running bench's [\\d.]+ m?s…|a simular [\\d.]+ m?s de bench…)$`);
const DOWNLOAD = new RegExp(`^${SPICE}: (downloading|a descarregar o) eecircuit-engine `);
const RANGE = (ch) => new RegExp(`^${SPICE}: OSC1 ${ch} (from|de) (-?[\\d.]+) V (to|a) (-?[\\d.]+) V, (-?[\\d.]+) V (at the end|no fim)$`);
const NOTE = 'bench.circ.json: ngspice: one way — the digital outputs, as Silinx simulated them, drive ngspice\'s analog circuit; ngspice\'s waveforms change nothing of the digital side';

uiTest('usability: analog circuits: an RC drawn, its oscilloscope, its time constant; ngspice against the built-in solver', E, async (page) => {
  await page.setViewport(1440, 900);
  const s = new BenchSession(page, env, { file: FILE, title: 'analog circuits: an RC' });
  await s.start();
  const c = s.a.circ, an = analogActions(page);
  await s.act('New Project: Circuit', { name: 'UsabRC' }, () => s.a.newProject({ start: 'circuit', name: 'UsabRC' }), {
    want: { rows: ['UsabRC [Circuit*]'], tree: ['bench.circ.json'], devices: [], active: 'circ:bench.circ.json' }, lines: ['Project "UsabRC" opened (no device on its bench).'],
  });
  const alone = [];
  for (const [type, x, y, id, title] of PARTS) {
    alone.push(ALONE(id, title));
    await s.act(`Place ${title}`, { at: [x, y] }, () => c.place(type, x, y), {
      lines: [], warnings: [...alone], expect: async () => same((await c.getDoc()).parts.at(-1), { ...(await c.getDoc()).parts.at(-1), id, type, x, y }, `${id} placed`),
    });
  }
  for (const [name, pts, joined] of WIRES) {
    for (const id of joined) alone.splice(alone.findIndex((w) => w.includes(`: ${id} (`)), 1);
    // (the project's state holds no wire: a wire's step checks its own; changed only when a warning goes)
    await s.act(`Wire ${name}`, { points: pts }, () => c.addWire(pts), {
      changes: joined.length > 0, lines: [], warnings: [...alone], expect: async () => same((await c.getDoc()).wires.at(-1).points, pts, 'the wire drawn'),
    });
  }
  await s.act('FG1\'s Properties: 100 Hz', { hz: '100' }, async () => {
    await c.selectPart('FG1');
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-value-in[data-prop="hz"]`), [ED], { what: 'FG1 selected' });
    await page.fill(`${ED} .circ-selection .circ-value-in[data-prop="hz"]`, '100');
    await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'FG1').hz === 100, [], { what: 'FG1 at 100 Hz' });
  }, { changes: false, lines: [], expect: async () => same((await c.getDoc()).parts.find((p) => p.id === 'FG1').hz, 100, 'FG1\'s frequency') });
  await s.act('Check Circuit', {}, () => c.check(), { changes: false, lines: ['Started : "Check Circuit" of bench.circ.json.', 'Process "Check Circuit" completed successfully'] });
  // Try it: the scope's traces; the capacitor's charge read off its screen
  let tr;
  await s.act('Try it', {}, async () => {
    await page.click(`${ED} .circ-sim-btn`);
    await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas [data-id=OSC1] .circ-scope-meas`).length === 2, [ED], { what: 'both channels measured', timeout: 60000 });
    await sleep(1500);
    tr = await an.trace('OSC1', 2, { tdiv: 1e-3, vdiv: 1 });
  }, {
    changes: false, lines: [],
    expect: async () => {
      // (the trigger, CH1's rise, a division in: the capacitor charging towards 5 V from there for half a period, 5 ms)
      const tau = rcTau(tr, 1e-3, 5, 6e-3);
      // (the RC's, the generator's 50 Ω in series with R1: (1 kΩ + 50 Ω) × 1 µF, 1.05 ms)
      const rc = (1000 + 50) * 1e-6;
      if (!(Math.abs(tau - rc) < 0.03 * rc)) throw new Error(`the RC's time constant off the scope: ${tau * 1e3} ms, not ${rc * 1e3} ms`);
      const m = await an.measures('OSC1');
      if (!/^CH1 f – T – D – Vpp 5 V Vavg 2\.5 V$/.test(m[0]) || !/^CH2 f – T – D – Vpp 4\.9\d V Vavg 2\.5 V$/.test(m[1])) throw new Error(`its measurements: ${JSON.stringify(m)}`);
    },
  });
  // ngspice: the run so far again, the capacitor's range as the built-in solver's
  let spice;
  await s.act('ngspice', {}, async () => {
    await page.click(`${ED} .circ-ngspice`);
    await page.waitFor((re) => [...document.querySelectorAll('#console-log .ln')].some((l) => new RegExp(re).test(l.textContent.trim())), [RANGE('CH2').source], { what: 'ngspice\'s CH2', timeout: 240000 });
    spice = (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => RANGE('CH2').test(l)).at(-1);
  }, {
    changes: false, lines: [RUNNING, NOTE, RANGE('CH1'), RANGE('CH2')], ignore: [DOWNLOAD],
    expect: async () => {
      const [, , lo, , hi] = RANGE('CH2').exec(spice), v = tr.v.filter(Number.isFinite);
      if (Math.abs(+hi - Math.max(...v)) > 0.1) throw new Error(`ngspice's capacitor up to ${hi} V, Silinx's ${Math.max(...v)} V`);
      if (+lo > 0.1 || +hi < 4.9) throw new Error(`ngspice's capacitor from ${lo} V to ${hi} V`);
    },
  });
  await s.act('Try it ✕', {}, async () => {
    await page.click(`${ED} .circ-simbar .try-close`);
    await page.waitFor((ed) => !document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'stopped' });
  }, { changes: false, lines: [] });
}, { timeout: 420000 });

// adc-pmod's Try it: the Basys2's lines (its design checked, then the bench's run), its potentiometer read
const TRIED = ['Started : "Check Syntax".', 'Parsing VHDL file "fpga/adc_display.vhd" into library work', 'Elaborating top module <adc_display>: 16 signals, 9 processes.',
  'Process "Check Syntax" completed successfully', 'Try it: adc_display on its board', 'Try it: bench: compiling…', 'Try it: bench: fpga: Clock clk: 50 MHz on the board · not emulated: ja, tx',
  'Try it: bench: fpga, bench ready, 2 board(s).',
  'Try it: bench: fpga: the design is compiled (its netlist, by Yosys) and runs at up to the board\'s clock rate; registers without an initial value start at 0, as on the FPGA; the event-driven engine shows X values and the design\'s messages. Each display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board.'];
// (the code ⌊VIN × 4096 / VCC⌋, the wiper at 1 − pos of VCC: its + towards its end 3, GND; the LEDs its top 8 bits)
const code = (pos) => Math.floor((1 - pos / 100) * 4096);
const shows = (pos) => ({ display: code(pos).toString(16).toUpperCase().padStart(4, '0'), leds: (code(pos) >> 4).toString(2).padStart(8, '0') });

async function adcSession(page, name) {
  await page.setViewport(1440, 900);
  await makeProject(env, { name, template: 'adc-pmod' });
  const s = new BenchSession(page, env, { file: FILE, title: `analog circuits: adc-pmod (${name})` });
  s.quiet = [SLOW];
  await s.start();
  const an = analogActions(page);
  await s.act('Open Project…', { name }, () => s.a.open(name), { lines: [`Project "${name}" opened (xc3s250e-4-cp132).`] });
  let got;
  await s.act('Try it (Basys2)', {}, async () => {
    await s.a.rowMenu('Basys2', 'Try it');
    await page.waitFor(() => window.Silinx.active?.circuitEditor?.simulating?.() && window.Silinx.active.circuitEditor.sim()?.time > 0, [], { what: 'Try it running', timeout: 180000 });
    got = await an.until('F1', shows(50));
  }, { want: { active: 'circ:bench.circ.json' }, lines: TRIED, ignore: [SLOW], expect: async () => same(got, shows(50), 'the AD1\'s code at 50 %') });
  return { s, an };
}

uiTest('usability: analog circuits: adc-pmod tried, its potentiometer read by the Pmod AD1 on the Basys2\'s displays and LEDs', E, async (page) => {
  const { s, an } = await adcSession(page, 'UsabAdc');
  let got;
  await s.act('RV1\'s +', { id: 'RV1' }, async () => { await an.nudge('RV1'); got = await an.until('F1', shows(60)); }, {
    changes: false, lines: [], ignore: [SLOW], expect: async () => same(got, shows(60), 'the AD1\'s code at 60 %'),
  });
}, { timeout: 300000 });

// a second + steps from the run's 60 %, not again from the saved 50 % (#9270)
uiTest('usability: analog circuits: adc-pmod, its potentiometer\'s + twice: 70 % (#9270)', E, async (page) => {
  const { s, an } = await adcSession(page, 'UsabAdcTwice');
  let got;
  await s.act('RV1\'s + twice', { id: 'RV1' }, async () => { await an.nudge('RV1'); await an.until('F1', shows(60)); await an.nudge('RV1'); got = await an.until('F1', shows(70), 20000); }, {
    changes: false, lines: [], ignore: [SLOW], expect: async () => same(got, shows(70), 'the AD1\'s code at 70 %'),
  });
}, { timeout: 300000, todo: '#9270' });
