// Usability (#9253, area D): a design's module as a chip of the bench, and an FPGA's box in Try it, as a person goes
// through them (docs/user/en/circuits-reference.md's Implement in…, docs/user/en/examples.md, #7044, #7196, #5383).
// traffic-circuit made a Circuit project through New Project: its top module, the crossing, a chip on a breadboard with
// its clocks, switches and lamps; Check Circuit; Try it: its lamps the truth table's for the phase its LEDs show at every
// look, the pedestrians' green never with the cars' green or yellow; its request on: every phase of the cycle in turn, 4 s
// each (#9276); off: the cars' green kept; its night mode: the yellow flashing alone. A Basys2 project's bench module
// made by Add Source, its chip placed from the Parts panel and wired to the board's Pmod pins, Implement in… refused while a pin is unwired,
// then done, its refusal gone: the chip off the bench, its ports in the constraints, the module in the device. The
// blinky-fpga example's Try it: its box's oscilloscope on the display's anode an(0), its time base turned up to 1 ms a
// division: 250 Hz, a quarter of the time low. After every step the project's state, the Errors and Warnings tabs and the
// console's lines exactly. In Portuguese too (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from '../ui/harness.js';
import { BenchSession } from './lib/bench-project.js';
import { NOT_SIMULATED } from './lib/not-simulated.js';
import { projectActions } from './lib/project-actions.js';
import { SLOW } from './lib/mcu-actions.js';
import { same } from './lib/project-session.js';

const FILE = 'test/usability/circuit-chips.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// traffic-circuit's lamps (examples/traffic-circuit/src/lamps.bool.json): each phase's, the blink's two halves
const LAMP_TABLE = { car_r: '00001111111100XX', car_y: '00110000000001XX', car_g: '11000000000000XX', walk_r: '11111100001100XX', walk_g: '00000011010000XX' };
const LAMPS = ['car_r', 'car_y', 'car_g', 'walk_r', 'walk_g'];
/** The lamps a phase may show: each lamp's levels over the blink's halves. */
const lampsOf = (phase) => Object.fromEntries(LAMPS.map((l) => [l, new Set([LAMP_TABLE[l][phase * 2], LAMP_TABLE[l][phase * 2 + 1]])]));
// (the bench's LEDs: D1..D3 the phase's bits, then the lamps)
const LEDS = { 'phase[0]': 'D1', 'phase[1]': 'D2', 'phase[2]': 'D3', car_r: 'D4', car_y: 'D5', car_g: 'D6', walk_r: 'D7', walk_g: 'D8' };

/** What the bench's LEDs show: { phase, car_r, … } ('1' lit). */
const shown = (page) => page.eval((ed, leds) => Object.fromEntries(Object.entries(leds).map(([k, id]) => [k, document.querySelector(`${ed} [data-id=${id}] .circ-led.lit`) ? '1' : '0'])), ED, LEDS)
  .then((x) => ({ phase: parseInt(`${x['phase[2]']}${x['phase[1]']}${x['phase[0]']}`, 2), ...Object.fromEntries(LAMPS.map((l) => [l, x[l]])) }));
/** Looks at the lamps every 100 ms for `ms`: the phases seen and when each was first (ms); an error at a look
 *  whose lamps are not its phase's, or show the pedestrians' green with the cars' green or yellow. */
async function watch(page, ms, { until = null } = {}) {
  const seen = [], since = [], yellow = new Set();
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) {
    const x = await shown(page), may = lampsOf(x.phase);
    const bad = LAMPS.filter((l) => !may[l]?.has(x[l]));
    if (x.phase > 6 || bad.length) throw new Error(`phase ${x.phase} with ${JSON.stringify(x)}: ${bad.join(', ')} not its own`);
    if (x.walk_g === '1' && (x.car_g === '1' || x.car_y === '1')) throw new Error(`the pedestrians' green with the cars' green or yellow: ${JSON.stringify(x)}`);
    if (seen.at(-1) !== x.phase) { seen.push(x.phase); since.push(Date.now()); }
    if (x.phase === 6) yellow.add(x.car_y);
    if (until?.(x, seen)) break;
  }
  return { seen, since, yellow };
}
const flip = (page, id) => page.click(`${ED} [data-id=${id}] .circ-sw-slot`);

uiTest('usability: a module as a chip: traffic-circuit\'s crossing on the breadboard, its lamps by phase, its request and night mode', E, async (page) => {
  await page.setViewport(1440, 900);
  const s = new BenchSession(page, env, { file: FILE, title: 'a module as a chip: traffic-circuit' });
  await s.start();
  const c = s.a.circ;
  await s.act('New Project: Circuit from traffic-circuit', { name: 'UsabTraffic' }, () => s.a.newProject({ start: 'circuit', name: 'UsabTraffic', template: 'traffic-circuit' }), {
    want: { active: 'circ:bench.circ.json', devices: [] }, lines: ['Project "UsabTraffic" opened (no device on its bench).'],
    expect: async () => same((await c.getDoc()).parts.find((p) => p.id === 'U1').type, 'module:crossing', 'the crossing, a chip of the bench'),
  });
  await s.act('Check Circuit', {}, () => c.check(), { changes: false, lines: ['Started : "Check Circuit" of bench.circ.json.', 'Process "Check Circuit" completed successfully'] });
  let w;
  await s.act('Try it', {}, async () => {
    await page.click(`${ED} .circ-sim-btn`);
    await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it' });
    await page.waitFor((ed) => !!document.querySelector(`${ed} [data-id=D6] .circ-led.lit`), [ED], { what: 'the cars\' green', timeout: 30000 });
    w = await watch(page, 2000);
  }, { changes: false, lines: [], expect: () => same(w.seen, [0], 'the cars\' green, no request') });
  // (its request: the cycle, each phase in turn, to the cars' green again; #9276: the timer's tick a pulse a second, each
  // whole phase 4 s of real time, the first one cut by when the request came; a second either way for a busy computer)
  await s.act('req on', { id: 'S1' }, async () => { await flip(page, 'S1'); w = await watch(page, 45000, { until: (x, seen) => seen.length > 1 && x.phase === 0 }); }, {
    changes: false, lines: [], expect: () => {
      same(w.seen, [0, 1, 2, 3, 4, 5, 0], 'every phase of the cycle, in turn');
      const lasts = w.since.slice(2).map((t, k) => (t - w.since[k + 1]) / 1000);
      if (lasts.some((t) => Math.abs(t - 4) > 1)) throw new Error(`the phases 1 to 5 last ${lasts.join(', ')} s, not 4 s each`);
    },
  });
  // (off in the cars' green: kept past its 4 s; on a busy computer the next cycle may have started, run to its end first)
  await s.act('req off', { id: 'S1' }, async () => {
    await flip(page, 'S1');
    await watch(page, 30000, { until: (x) => x.phase === 0 });
    w = await watch(page, 6000);
  }, { changes: false, lines: [], expect: () => same(w.seen, [0], 'the cars\' green kept') });
  await s.act('night on', { id: 'S2' }, async () => {
    await flip(page, 'S2');
    await watch(page, 5000, { until: (x) => x.phase === 6 });
    w = await watch(page, 2500);
  }, { changes: false, lines: [], expect: () => same([w.seen, [...w.yellow].sort()], [[6], ['0', '1']], 'the night: the yellow flashing alone') });
  await s.act('night off', { id: 'S2' }, async () => {
    await flip(page, 'S2');
    await watch(page, 5000, { until: (x) => x.phase === 0 });
    w = await watch(page, 1500);
  }, { changes: false, lines: [], expect: () => same(w.seen, [0], 'the cars\' green') });
  await s.act('Try it ✕', {}, async () => {
    await page.click(`${ED} .circ-simbar .try-close`);
    await page.waitFor((ed) => !document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'stopped' });
  }, { changes: false, lines: [] });
}, { timeout: 300000 });

// the module g's chip (clk, rst, a; y on its top row) above the Basys2, each pin wired down to a Pmod pin (JA2..JA4, JB1)
const CHIP_WIRES = [['a to JA4', [[3, -6], [3, 0]]], ['y to JB1', [[1, -9], [1, -10], [9, -10], [9, 0]]], ['clk to JA2', [[1, -6], [1, 0]]], ['rst to JA3', [[2, -6], [2, 0]]]];

uiTest('usability: a module as a chip: Implement in… of a bench module\'s chip into the Basys2', E, async (page) => {
  await page.setViewport(1440, 900);
  const s = new BenchSession(page, env, { file: FILE, title: 'a module as a chip: Implement in…' });
  await s.start();
  const c = s.a.circ;
  await s.act('New Project: Basys2', { name: 'UsabImpl' }, () => projectActions(page, env).newProject({ name: 'UsabImpl', board: 'basys2' }), {
    want: { devices: ['basys2:fpga-basys2'], rows: ['UsabImpl [Circuit*]', '  Basys2 [VHDL-93] (xc3s250e-4-cp132)'] }, lines: ['Project "UsabImpl" opened (xc3s250e-4-cp132).'],
  });
  // (a module of the bench: the project row's Add Source, its file in the root's src/)
  await s.act('Add Source: a bench module', { name: 'g' }, () => s.a.newSource({ type: 'Module (HDL)', name: 'g', lang: 'vhdl', ports: [['a', 'in'], ['y', 'out']], bench: true, file: 'src/g.vhd' }), {
    want: { tree: ['bench.circ.json', 'src/g.vhd'], files: ['src/g.vhd:design'] }, lines: ["Created Module (HDL) (VHDL-93) 'src/g.vhd'."],
  });
  await s.act('Open the bench', {}, () => s.a.openBench(), { want: { active: 'circ:bench.circ.json' }, lines: [] });
  await s.act('Place g\'s chip', { at: [1, -6] }, () => c.place('module:g', 1, -6), {
    want: { rows: ['UsabImpl [Circuit*]', '  Basys2 [VHDL-93] (xc3s250e-4-cp132)', '  U1 : g [VHDL-93*]'] }, lines: [],
    expect: async () => same((await c.getDoc()).parts.at(-1), { ...(await c.getDoc()).parts.at(-1), id: 'U1', type: 'module:g', x: 1, y: -6 }, 'its chip placed'),
  });
  const wire = (name, pts, errors = []) => s.act(`Wire ${name}`, { points: pts }, () => c.addWire(pts), {
    changes: false, lines: [], errors, expect: async () => same((await c.getDoc()).wires.at(-1).points, pts, 'the wire drawn'),
  });
  for (const [name, pts] of CHIP_WIRES.slice(0, 2)) await wire(name, pts);
  const implement = async () => {
    await c.selectPart('U1');
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-implement-in`), [ED], { what: 'its Implement in' });
    const n = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
    await page.click(`${ED} .circ-implement-go`);
    // (what it says waited for: on a busy computer it takes longer than a step's settling)
    await page.waitFor((k) => document.querySelectorAll('#console-log .ln').length > k, [n], { what: 'Implement in done or refused', timeout: 30000 });
  };
  // (refused, naming the pins wired to none; the error in the Errors tab until the chip is implemented, #9277)
  // (the command's name and what it says, each translated on its own)
  const REFUSED = (await s.trs(['Implement in', 'U1 (g): clk, rst reach no pin of basys2: wire each to one of its pins first'])).join(': ');
  const UNWIRED = [`ERROR:Silinx - ${REFUSED}`];
  await s.act('Implement in Basys2 (clk, rst unwired)', {}, implement, { errors: UNWIRED, lines: [`ERROR: ${REFUSED}`] });
  for (const [name, pts] of CHIP_WIRES.slice(2)) await wire(name, pts, UNWIRED);
  // (the chip off the bench with its 4 wires, g moved into the device's folder, its ports on the pins of the board's
  // JA2, JA3, JA4 and JB1; its earlier refusal cleared from the Errors tab, #9277)
  await s.act('Implement in Basys2', {}, async () => {
    await implement();
    await page.waitFor((ed) => document.querySelector(ed) && !document.querySelector(`${ed} [data-id=U1]`), [ED], { what: 'the chip off the bench', timeout: 30000 });
  }, {
    errors: [],
    want: { tree: ['basys2/constraints/top.ucf', 'basys2/src/g.vhd', 'bench.circ.json'], files: ['basys2/src/g.vhd:design'], rows: ['UsabImpl [Circuit*]', '  Basys2 [VHDL-93] (xc3s250e-4-cp132)', '    g [VHDL-93*]'] },
    lines: ["U1 (g) implemented in basys2: removed from the bench with 4 wire(s); instantiate g in basys2's top to use it", 'Move to basys2: g (src/g.vhd → basys2/src/g.vhd).', 'basys2/constraints/top.ucf: clk on A3, rst on J3, a on B5, y on C6'],
    expect: async () => {
      same((await c.getDoc()).parts.map((p) => p.id), ['F1'], 'the bench: the board alone');
      const ucf = await fsp.readFile(path.join(env.server.workspace, 'UsabImpl', 'basys2', 'constraints', 'top.ucf'), 'utf8');
      same([...ucf.matchAll(/NET\s+"(\w+)"\s+LOC\s*=\s*"(\w+)"/g)].map((m) => `${m[1]}:${m[2]}`).sort(), ['a:B5', 'clk:A3', 'rst:J3', 'y:C6'], 'its constraints');
    },
  });
}, { timeout: 300000 });

// blinky-fpga's display scan: each digit lit 1 ms in turn (its anode low), four of them
const SCOPE = '.doc:not([hidden]) .try-panel .emu-scope';
// (its Try it's lines: its design checked, then the bench's run on the compiled engine)
const TRIED = ['Started : "Check Syntax".', 'Analyzing Verilog file "basys2/src/counter.v" into library work', 'Parsing VHDL file "basys2/src/knight.vhd" into library work',
  'Parsing VHDL file "basys2/src/speed_ctrl.vhd" into library work', 'Parsing VHDL file "basys2/src/bcd_counter.vhd" into library work', 'Analyzing Verilog file "basys2/src/sevenseg.v" into library work',
  'Parsing VHDL file "basys2/src/top.vhd" into library work', 'Elaborating top module <top>: 53 signals, 26 processes.', 'Process "Check Syntax" completed successfully', 'Try it: top on its board',
  'Try it: basys2: compiling…', NOT_SIMULATED.compiled('basys2'), 'Try it: basys2: basys2: Clock clk: 50 MHz on the board', 'Try it: basys2: basys2 ready, 1 board(s).',
  'Try it: basys2: basys2: the design is compiled (its netlist, by Yosys) and runs at up to the board\'s clock rate; registers without an initial value start at 0, as on the FPGA; the event-driven engine shows X values and the design\'s messages. Each display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board.'];
uiTest('usability: an FPGA\'s box in Try it: its oscilloscope on blinky-fpga\'s display scan', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabBlinkyScope', template: 'blinky-fpga' });
  const s = new BenchSession(page, env, { file: FILE, title: 'an FPGA\'s box: its oscilloscope' });
  s.quiet = [SLOW];
  await s.start();
  await s.act('Open Project…', { name: 'UsabBlinkyScope' }, () => s.a.open('UsabBlinkyScope'), { lines: ['Project "UsabBlinkyScope" opened (xc3s250e-4-cp132).'] });
  await s.act('Try it (Basys2)', {}, async () => {
    await s.a.rowMenu('Basys2', 'Try it');
    await page.waitFor((d) => document.querySelector(d), [SCOPE], { what: 'the scope box', timeout: 180000 });
  }, { want: { active: 'circ:bench.circ.json' }, lines: TRIED, ignore: [SLOW] });
  // (CH1's signal picked from its list by its name: its option's value an index)
  await s.act('CH1: an(0)', {}, async () => {
    const v = await page.eval((d) => [...document.querySelector(`${d} .emu-scope-ch1`).options].find((o) => o.textContent === 'an(0)')?.value, SCOPE);
    await page.fill(`${SCOPE} .emu-scope-ch1`, v);
  }, { changes: false, lines: [], ignore: [SLOW], expect: async () => same(await page.eval((d) => document.querySelector(`${d} .emu-scope-ch1`).selectedOptions[0].textContent, SCOPE), 'an(0)', 'CH1\'s signal') });
  // (its time base from 1 µs a division up to 1 ms, nine steps: a digit's anode low 1 ms in 4, its mean over the screen's
  // two and a half periods)
  let m;
  await s.act('Time base + nine times: 1 ms/div', {}, async () => {
    for (let k = 0; k < 9; k++) await page.click(`${SCOPE} [data-input="scope-t-up"] rect`);
    await page.waitFor((d) => [...document.querySelectorAll(`${d} svg text`)].some((t) => t.textContent === '1 ms/div'), [SCOPE], { what: '1 ms/div' });
    await page.waitFor((d) => /^CH1 f 250 Hz/.test(document.querySelector(`${d} .circ-scope-meas`)?.textContent ?? ''), [SCOPE], { what: '250 Hz', timeout: 60000 });
    m = await page.eval((d) => [...document.querySelectorAll(`${d} .circ-scope-meas, ${d} .circ-scope-unmeasured`)].map((t) => t.textContent), SCOPE);
  }, {
    changes: false, lines: [], ignore: [SLOW],
    expect: () => { if (!/^CH1 f 250 Hz T 4 ms D 75 % Vpp 3\.3 V Vavg 2\.\d+ V$/.test(m[0]) || m[1] !== 'CH2 f – T – D – Vpp – Vavg –') throw new Error(`its measurements: ${JSON.stringify(m)}`); },
  });
}, { timeout: 400000 });
