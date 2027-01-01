// The Circuit examples (#5757's 4a, roadmap #5753: core/examples.js CIRCUIT_EXAMPLES): each made a Circuit project by the
// MCP (new_project_from_example, Circuit mode its default for a Circuit version), with no board nor constraints and no HDL
// file of its own (its drawings its sources); its design checked with no warning; its test bench simulated, every check
// passed (its own report) with no warning nor error. The listing (list_examples) says each one's start; an FPGA project
// cannot start from a Circuit version.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { generateHdl } from '../core/schdoc.js';
import { ANALOG_ORDER, CIRCUIT_EXAMPLES, CIRCUIT_ORDER, exampleStarts } from '../core/examples.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-circuit-examples-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n?\[End of untrusted[\s\S]*$/, ''), data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

// the Circuit examples with a top (#7044: the module showcase and the lock; the others their bench alone, a circuit of ICs,
// test/mcp-circuit-example-bench.test.js): its top, what its design's check counts (#8219: its drawings' HDL made in
// memory, no HDL file, no HDL test bench: its checks Try it's routines on its bench, below)
// (crossing's: phase, an output, read by lamps bit by bit, goes through phase_int, a signal and an assignment more, since
// VHDL-93 does not let an out port be connected to an instance's input: #10821)
const VERSIONS = {
  'traffic-circuit': ['crossing', '23 signals, 18 processes'],
  'lock-circuit': ['safe', '70 signals, 56 processes'],
};
const ALONE = ['gates-circuit', 'breadboard-circuit', 'blinky-circuit', 'stopwatch-circuit', ...ANALOG_ORDER];   // (the analog ones, #10947: test/analog-examples.test.js)

// (the notes of an example's drawings: their descriptions and comments, at any depth)
const notesOf = (x) => (x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => (['description', 'comment'].includes(k) && typeof v === 'string' ? [v] : notesOf(v))) : []);

test('#9457 the notes of the crossing and the lock describe their own project, not the FPGA version: its files, no board, its times', () => {
  for (const [n, seconds] of [['traffic-circuit', '4'], ['lock-circuit', '3']]) {
    const src = new URL(`../examples/${n}/src/`, import.meta.url), files = fs.readdirSync(src);
    const notes = files.flatMap((f) => notesOf(JSON.parse(fs.readFileSync(new URL(f, src), 'utf8'))).map((t) => [f, t]));
    assert.ok(notes.length > 5, `${n}: its notes read`);
    for (const [f, t] of notes) {
      for (const [name] of t.matchAll(/\b\w+(\.\w+)?\.(json|vhd|sv|v|c|cpp)\b/g)) assert.ok(files.includes(name), `${n}, ${f}: "${name}" is no file of it`);
      assert.doesNotMatch(t, /\bboard\b|\b(BTN|SW|LD)\d|\bC function\b|\bpenalty\)/, `${n}, ${f}`);
      for (const [, s] of t.matchAll(/\b(\d+) s(?:econds?)?\b/g)) assert.equal(s, seconds, `${n}, ${f}: "${t}"`);
    }
  }
});

test('#5757 #7044 the Circuit examples: four circuits of ICs alone, the crossing and the lock, the analog ones; their start', () => {
  assert.deepEqual(CIRCUIT_EXAMPLES, ['gates-circuit', 'breadboard-circuit', 'traffic-circuit', 'blinky-circuit', 'stopwatch-circuit', 'lock-circuit', 'rc-circuit', 'oscillator-circuit', 'debounce-circuit', 'pwm-circuit', 'ladder-circuit', 'nightlight-circuit']);
  assert.deepEqual(CIRCUIT_ORDER.filter((n) => !ALONE.includes(n)), Object.keys(VERSIONS));
  assert.deepEqual(CIRCUIT_EXAMPLES.map(exampleStarts), CIRCUIT_EXAMPLES.map(() => ['circuit']));
  // (each a Circuit project's as it is shipped: no board, no constraints, no HDL or C of its own; a circuit alone no source
  // at all)
  for (const n of CIRCUIT_ORDER) {
    const pj = JSON.parse(fs.readFileSync(new URL(`../examples/${n}/silinx.json`, import.meta.url), 'utf8'));
    assert.deepEqual([pj.kind, pj.board, pj.constraints, pj.trusted, pj.madeBy], ['design', null, null, undefined, undefined], n);   // (as shipped, version 1: its bench says what it is, #7925)
    if (ALONE.includes(n)) { assert.deepEqual([pj.top, pj.files], ['', []], n); continue; }
    // (#8219: the bench has no HDL: its drawings no HDL file, no test bench)
    assert.deepEqual([pj.top, pj.simTop, pj.files], [VERSIONS[n][0], '', []], n);
    const dir = new URL(`../examples/${n}/`, import.meta.url);
    assert.deepEqual(fs.readdirSync(dir, { recursive: true }).filter((f) => /\.(vhdl?|s?v)$/i.test(f)), [], `${n}: an HDL file`);
    for (const f of fs.readdirSync(new URL('src/', dir)).filter((x) => /\.json$/.test(x))) assert.equal(JSON.parse(fs.readFileSync(new URL(`src/${f}`, dir), 'utf8')).generatedFile, undefined, `${n}/src/${f}`);
  }
});

test('#11583 traffic-circuit: crossing\'s output phase, read by lamps, goes through phase_int in VHDL; not in Verilog', () => {
  const doc = JSON.parse(fs.readFileSync(new URL('../examples/traffic-circuit/src/crossing.sch.json', import.meta.url), 'utf8'));
  // (the lines that name phase, but the comments')
  const lines = (lang) => {
    const r = generateHdl(doc, { lang });
    assert.deepEqual(r.diagnostics, [], lang);
    return r.code.split('\n').map((l) => l.trim()).filter((l) => /\bphase/.test(l) && !/^(--|\/\/)/.test(l));
  };
  assert.deepEqual(lines('vhdl'), [
    'phase : out std_logic_vector(2 downto 0);', 'signal phase_int : std_logic_vector(2 downto 0);', 'phase <= phase_int;',
    'phase => phase_int', 'phase2 => phase_int(2),', 'phase1 => phase_int(1),', 'phase0 => phase_int(0),']);
  assert.deepEqual(lines('verilog'), ['output wire [2:0] phase,', '.phase(phase)', '.phase2(phase[2]),', '.phase1(phase[1]),', '.phase0(phase[0]),']);
});

for (const [n, [top, counts]] of Object.entries(VERSIONS)) {
  test(`#5757 #8219 ${n}: a Circuit project by default, no HDL file; its design checked from its drawings, no warning`, async () => {
    const r = await ok('new_project_from_example', { name: n, example: n });
    assert.deepEqual([r.data.top, r.data.simTop, r.data.board], [top, null, null]);
    const pj = await P.readProject(n);
    assert.deepEqual([pj.onBench, pj.board, pj.constraints, pj.files, (await ok('project_info', { project: n })).data.devices.length], [[], null, null, [], 0]);
    assert.deepEqual((await P.fileTree(n)).filter((f) => /\.(vhdl?|s?v)$/i.test(f)), []);
    const c = await ok('check_syntax', { project: n });
    assert.equal(c.text, `Process "Check Syntax" of <${top}> completed successfully (${counts}).`);
  });
}

// ---- their test benches of before (#8219, the maintainer's D2: a bench has no HDL test bench) as Try it's routines on
// their benches: the same stimuli, the same checks, each step's LEDs

// a routine: its steps (try_it's cycles) and its checks ({ at: a step's index, what, leds: { name: 0 | 1 } })
function routine() {
  const steps = [], checks = [];
  return {
    steps, checks,
    set(x) { steps.push({ ...x }); },
    // n clock cycles, `each(i)` the inputs set on the clock's falling edge of the cycle i (as the test benches' after it)
    cycles(n, each = () => ({})) { for (let i = 0; i < n; i++) steps.push({ clk: 1 }, { clk: 0, ...each(i) }); },
    check(what, leds) { checks.push({ at: steps.length - 1, what, leds }); },
  };
}
// try_it's LEDs at each step (its data's: its text shows the first steps alone): [{ name: '0' | '1' }]
async function ledsOf(project, steps) {
  const s = await ok('try_it', { project, file: 'bench.circ.json', cycles: steps });
  assert.doesNotMatch(s.text, /WARNING|ERROR/);
  assert.equal(s.data.steps.length, steps.length);
  return s.data.steps.map((x) => Object.fromEntries(Object.entries(x.leds).map(([k, v]) => [k, String(v)])));
}
const bits = (name, n, v) => Object.fromEntries(Array.from({ length: n }, (_, k) => [`${name}[${k}]`, String((v >> k) & 1)]));
const failed = (checks, leds) => checks.filter((c) => Object.entries(c.leds).some(([k, v]) => leds[c.at][k] !== String(v))).map((c) => `${c.what}: ${JSON.stringify(leds[c.at])}`);

test('#8219 traffic-circuit\'s bench, tb_crossing\'s checks: the phases in order when a pedestrian asks, their lamps; night', async () => {
  await ok('new_project_from_example', { name: 'traffic_tb', example: 'traffic-circuit' });
  const r = routine();
  // (a tick every 4 clock cycles, as the test bench's: its clock high for 2 of them, its 7474's pulse one, #9276)
  let n = 0;
  const tick = () => ({ tick: (++n % 4 < 2) ? 1 : 0 });
  const LAMPS = { cars: [0, 0, 1, 1, 0], yellow: [0, 1, 0, 1, 0], red: [1, 0, 0, 1, 0], walk: [1, 0, 0, 0, 1] };
  const lamps = (k) => Object.fromEntries(['car_r', 'car_y', 'car_g', 'walk_r', 'walk_g'].map((x, i) => [x, LAMPS[k][i]]));
  r.set({ rst: 1 }); r.cycles(3, tick); r.set({ rst: 0 }); r.cycles(1, tick);
  r.check('after reset: cars', { ...bits('phase', 3, 0), ...lamps('cars') });
  r.cycles(40, tick);
  r.check('no request: the cars keep their green', bits('phase', 3, 0));
  // (a pedestrian asks, held till the cars' yellow as the test bench's (at most 40 cycles): the phases each step, read
  // below)
  const from = r.steps.length;
  r.set({ req: 1 }); r.cycles(40, tick); r.set({ req: 0 }); r.cycles(160, tick);
  const night = r.steps.length;
  r.set({ night: 1 }); r.cycles(80, tick);
  r.check('night: its phase kept', bits('phase', 3, 6));
  r.set({ night: 0 }); r.cycles(80, tick);
  r.check('day: the cars again', { ...bits('phase', 3, 0), ...lamps('cars') });
  const leds = await ledsOf('traffic_tb', r.steps);
  assert.deepEqual(failed(r.checks, leds), []);
  // (the phases a request goes through, in order, each one's lamps)
  const phaseOf = (l) => Number(l['phase[2]']) * 4 + Number(l['phase[1]']) * 2 + Number(l['phase[0]']);
  const seen = [];
  for (const l of leds.slice(from, night)) if (seen.at(-1)?.[0] !== phaseOf(l)) seen.push([phaseOf(l), l]);
  assert.deepEqual(seen.map(([p]) => p), [0, 1, 2, 3, 4, 5, 0]);
  for (const [p, k] of [[1, 'yellow'], [2, 'red'], [3, 'walk'], [5, 'red'], [0, 'cars']]) {
    const l = seen.find(([q]) => q === p)[1];
    assert.deepEqual(Object.fromEntries(Object.keys(lamps(k)).map((x) => [x, l[x]])), Object.fromEntries(Object.entries(lamps(k)).map(([x, v]) => [x, String(v)])), `phase ${p}`);
  }
});

test('#8219 lock-circuit\'s bench, tb_safe\'s checks: the code opens it, Clear closes it, wrong digits lock it out, the alarm', async () => {
  await ok('new_project_from_example', { name: 'lock_tb', example: 'lock-circuit' });
  const r = routine();
  const state = (o, l, a, f, s) => ({ opened: o, locked: l, alarm: a, ...bits('fails', 2, f), ...bits('left', 4, s) });
  const digit = (d) => { r.set(bits('sw', 4, d)); r.cycles(3); r.set({ enter: 1 }); r.cycles(1); r.set({ enter: 0 }); r.cycles(2); };
  const seconds = (n) => { for (let i = 0; i < n; i++) { r.set({ tick: 1 }); r.cycles(3); r.set({ tick: 0 }); r.cycles(1); } };
  r.set({ rst: 1 }); r.cycles(3); r.set({ rst: 0 }); r.cycles(2);
  r.check('after reset', state(0, 0, 0, 0, 0));
  digit(2); digit(0); digit(2);
  r.check('three digits of the code', state(0, 0, 0, 0, 0));
  digit(6);
  r.check('the code 2 0 2 6', state(1, 0, 0, 0, 0));
  r.set({ clear: 1 }); r.cycles(1); r.set({ clear: 0 }); r.cycles(2);
  r.check('Clear', state(0, 0, 0, 0, 0));
  digit(5);
  r.check('a wrong digit', state(0, 1, 0, 1, 3));
  seconds(1); r.check('1 s', state(0, 1, 0, 1, 2));
  seconds(1); r.check('2 s', state(0, 1, 0, 1, 1));
  seconds(1); r.check('3 s: open to a digit again', state(0, 0, 0, 1, 0));
  digit(1);
  r.check('a second wrong digit', state(0, 1, 0, 2, 3));
  seconds(3);
  digit(1);
  r.check('a third: the alarm', state(0, 1, 1, 3, 3));
  seconds(5);
  r.check('the alarm kept', { alarm: 1 });
  r.set({ rst: 1 }); r.cycles(1); r.set({ rst: 0 }); r.cycles(2);
  r.check('reset: the alarm off', state(0, 0, 0, 0, 0));
  assert.deepEqual(failed(r.checks, await ledsOf('lock_tb', r.steps)), []);
});

test('#5757 list_examples: the Circuit versions said, after the FPGA examples; an FPGA project of one refused', async () => {
  const l = await ok('list_examples', {});
  const names = l.data.examples.map(e => e.name);
  assert.deepEqual(names.filter(x => CIRCUIT_ORDER.includes(x)), CIRCUIT_ORDER);
  assert.ok(names.indexOf('lock') < names.indexOf('traffic-circuit') && names.indexOf('lock-circuit') < names.indexOf('uart-avr'), names.join());
  assert.equal(l.text.split('\n').find(x => x.startsWith('traffic-circuit:')), 'traffic-circuit: a Circuit example (drawings, no board), top crossing, 0 file(s)');
  assert.deepEqual(l.data.examples.find(e => e.name === 'lock-circuit'), { name: 'lock-circuit', starts: ['circuit'], circuitType: 'digital', boardType: null, top: 'safe', simTop: null, board: null, device: null, files: 0 });
  const f = await call('new_project_from_example', { name: 'tf', example: 'traffic-circuit', start: 'single' });
  assert.deepEqual([f.isError, f.text], [true, 'new_project_from_example: traffic-circuit is not a single example (it starts with circuit)']);
});

// every drawing of a Circuit example checked as its editor's Check does (the MCP's check_drawing), with its exact warnings
// (#8608: lock-circuit's lock-out constant was named wait, a reserved word of VHDL and Verilog); the lock's state diagram's
// is ALARM's (its transitions exclusive since #8618), its alarm's Petri net's its deadlock (the alarm until a reset)
test('#8608 the Circuit examples\' drawings checked: their exact warnings', async () => {
  const expected = {
    'lock-circuit/src/alarm.pn.json': ['the net can reach a deadlock, no transition able to fire: after fail1, fail2, fail3'],
    'lock-circuit/src/lock.fsm.json': ['State ALARM has no exit: once there, the machine stays in it until a reset'],
  };
  const got = {};
  for (const n of CIRCUIT_ORDER) {
    const p = `dc_${n.replace(/-/g, '_')}`;
    await ok('new_project_from_example', { name: p, example: n });
    const files = (await P.fileTree(p)).filter((f) => /\.(asm|fsm|pn|regs|sch|circ)\.json$/.test(f));
    for (const f of files) {
      const r = await ok('check_drawing', { project: p, file: f });
      const w = r.text.split('\n').filter((l) => /^(WARNING|ERROR): /.test(l)).map((l) => l.replace(/^WARNING: /, ''));
      if (w.length) got[`${n}/${f}`] = w;
    }
  }
  assert.deepEqual(got, expected);
});
