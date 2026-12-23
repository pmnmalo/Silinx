// Automatic grading of a Zynq whose processors run (#9996; core/grade-zynq.js): the examples uart-zynq (a program that prints
// and blinks a PS LED beside an independent PL), regs-zynq (a program that drives the PL through its register map) and
// gpio-zynq (a program on the board's pins over its EMIO lines) as exercises and as their submissions, right and wrong, in a
// grading process of its own; what is refused, each at its line; the starter project; what the grading process is given.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exerciseProblems, newBenchExercise } from '../core/grade-format.js';
import { projectBench, benchLanguages } from '../core/grade-bench-format.js';
import { starterProject } from '../core/grade-package.js';
import { keptFolders } from '../core/classroom-template.js';
import { readSubmission, gradeSubmission, expectedOf } from '../server/grade.js';
import { programTools } from '../server/grade-tools.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), BENCH = 'bench/bench.circ.json', MAIN = 'zybo/ps/main.c';
const load = async (example) => { const s = await readSubmission(path.join(ROOT, 'examples', example)); assert.equal(s.error, undefined); return s; };
const UART = await load('uart-zynq'), REGS = await load('regs-zynq'), GPIO = await load('gpio-zynq');
const run = (id, more) => ({ id, visible: true, points: 10, kind: 'run', ms: 2, ...more });
const exercise = (from, tests, more = {}) => ({ ...newBenchExercise('zynq', projectBench(from.files)), tests, ...more });
const but = (from, changes) => { const files = new Map(from.files); for (const [p, t] of Object.entries(changes)) if (t === null) files.delete(p); else files.set(p, t); return { ...from, files }; };
// (the submission with its Zybo's fields changed)
const withDevice = (from, fields, changes = {}) => { const c = JSON.parse(from.files.get(BENCH)); Object.assign(c.parts.find(p => p.label === 'zybo'), fields); return but(from, { [BENCH]: JSON.stringify(c), ...changes }); };
const said = r => [r.verdict, r.design.messages, r.design.warnings, r.tests.map(t => [t.verdict, ...t.messages])];
const graded = async (ex, sub) => { assert.deepEqual(exerciseProblems(ex, 'x'), []); return said(await gradeSubmission(ex, sub)); };
const HELLO = { terminal: 'term', text: 'Hello' };

test('#9996 a Zynq\'s program and its PL graded on the terminal, a PS LED and the board\'s LEDs and switches, right and wrong; no warning', { timeout: 300000 }, async () => {
  const controls = [{ node: 'zybo', control: 'sw0', value: 1, at_ms: 1 }];
  const ex = exercise(UART, [run('right', { controls, expect: [HELLO, { node: 'zybo', pin: 'LED0', value: 0, at_ms: 0.5 }, { node: 'zybo', pin: 'led0', value: 1 }, { node: 'zybo', pin: 'LD4', value: 0, at_ms: 0.001 }] }),
    run('text', { expect: [{ terminal: 'term', text: 'Goodbye' }] }), run('led', { expect: [{ node: 'zybo', pin: 'LD4', value: 1, at_ms: 0.001 }] })]);
  const r = await graded(ex, UART);
  assert.deepEqual(r.slice(0, 3), ['WA', [], []]);
  assert.deepEqual([r[3][0], r[3][1][0], r[3][2]], [['AC'], 'WA', ['WA', 'at 1 µs: zybo.LD4 is 0, expected 1']]);
  assert.match(r[3][1][1], /^at 2 ms: the terminal term has not received "Goodbye" \(it has received "Hello from/);
});

test('#9996 a program that drives the PL through its register map: right, a register written wrong; the map and the module that do not fit', { timeout: 300000 }, async () => {
  // (the counter's period short, so that its LEDs change within the test)
  const main = REGS.files.get(MAIN), fast = main.replace('CNT_PERIOD = 12500000u;', 'CNT_PERIOD = 100000u;');
  assert.notEqual(fast, main);
  const ex = exercise(REGS, [run('count', { ms: 5, expect: [{ node: 'zybo', pin: 'LED0', value: 0, at_ms: 1 }, { node: 'zybo', pin: 'LED0', value: 1, at_ms: 3 }, { node: 'zybo', pin: 'LED1', value: 1 }] })]);
  const right = await graded(ex, but(REGS, { [MAIN]: fast }));
  assert.deepEqual(right, ['AC', [], [], [['AC']]]);
  assert.deepEqual(await graded(ex, REGS), ['WA', [], [], [['WA', 'at 3 ms: zybo.LED0 is 0, expected 1']]]);
  const map = JSON.parse(REGS.files.get('zybo/cnt_regs.regs.json'));
  map.registers.find(r => r.name === 'enable').name = 'go';
  const [verdict, messages, , [[first, why]]] = await graded(ex, but(REGS, { 'zybo/cnt_regs.regs.json': JSON.stringify(map) }));
  assert.deepEqual([verdict, messages, first], ['IE', [], 'IE']);
  assert.match(why, /^the bench cannot run: zybo: .*\bgo\b/);
});

test('#9996 a board\'s pins on the PS\'s EMIO lines (gpio-zynq, no terminal): a switch the program reads, a LED it drives, beside the module\'s LED; the lines left out, crossed', { timeout: 300000 }, async () => {
  const test = run('follow', { ms: 1, controls: [{ node: 'zybo', control: 'sw0', value: 1, at_ms: 0.5 }], expect: [{ node: 'zybo', pin: 'LED0', value: 0, at_ms: 0.4 }, { node: 'zybo', pin: 'LED0', value: 1 }, { node: 'zybo', pin: 'LED3', value: 0 }] });
  const ex = exercise(GPIO, [test]);
  assert.deepEqual(await graded(ex, GPIO), ['AC', [], [], [['AC']]]);
  // (the program right, its device's line on another LED: the board's LED0 not driven)
  assert.deepEqual(await graded(ex, withDevice(GPIO, { psEmio: { 0: 'led[1]', 1: 'sw[0]' } })), ['WA', [], [], [['WA', 'at 400 µs: zybo.LED0 is z, expected 0']]]);
  const [verdict, , , [[first, why]]] = await graded(ex, withDevice(GPIO, { psEmio: { 0: 'led[0]' } }));
  assert.deepEqual([verdict, first], ['IE', 'IE']);
  assert.match(why, /^the test cannot run on the bench: controls\[0\]: no switch or button 'sw0' of zybo's board/);
  const clash = await graded(ex, withDevice(GPIO, { psEmio: { 0: 'led[3]', 1: 'sw[0]' } }));
  assert.deepEqual([clash[0], clash[1]], ['CE', ['zybo: the PS\'s EMIO line 0 is on led[3] (pin D18), where its module\'s port led is']]);
});

test('#9996 what a Zynq\'s submission must be: its program there, right C, C allowed; an address the model has not a Runtime Error', { timeout: 300000 }, async () => {
  const ex = exercise(UART, [run('hello', { expect: [HELLO] })]), one = async (s, e = ex) => (await graded(e, s)).slice(0, 3);
  assert.deepEqual(await one(withDevice(UART, { ps: undefined })), ['IE', ['zybo: no program of its processing system, which this exercise\'s device runs'], []]);
  assert.deepEqual(await one(but(UART, { [MAIN]: null })), ['CE', ['zybo: no PS\'s program zybo/ps/main.c in the project'], []]);
  assert.deepEqual(await one(but(UART, { [MAIN]: 'int main(void) {\n  int a = 1\n  return a;\n}\n' })), ['CE', ['zybo/ps/main.c:3:3: \';\' expected after a declaration, not \'return\''], []]);
  assert.deepEqual(await one(UART, { ...ex, allow: { languages: ['vhdl'] } }), ['IE', ['C is not allowed in this exercise'], []]);
  const [verdict, , , [[first, why]]] = await graded(ex, but(UART, { [MAIN]: '#include <stdint.h>\nint main(void) {\n  *(volatile uint32_t *)0xF8000000u = 1;\n  return 0;\n}\n' }));
  assert.deepEqual([verdict, first], ['RE', 'RE']);
  assert.match(why, /the program writes 0xF8000000, where the PS's model has no register/);
});

test('#9996 a Zynq\'s exercise: made of a bench of one device, its languages, its starter project, its expected levels filled, what its grading process is given', { timeout: 300000 }, async () => {
  const bench = projectBench(REGS.files), made = newBenchExercise('zynq', bench);
  assert.deepEqual([bench.devices.map(n => n.id), benchLanguages(bench.devices).languages, made.tests[0].ms], [['zybo'], ['vhdl', 'verilog', 'c'], 20]);
  assert.equal(projectBench(withDevice(UART, { ps: undefined }).files), null, 'its processors not run: its top module is graded');
  const ex = exercise(REGS, [run('r', { expect: [{ node: 'zybo', pin: 'LED0', value: 1 }] })]);
  const files = starterProject(ex), node = JSON.parse(files.get('bench.circ.json')).parts.find(p => p.label === 'zybo');
  assert.deepEqual([[...files.keys()], node.ps, node.psMap], [['silinx.json', 'bench.circ.json', 'zybo/counter.vhd', 'zybo/counter.xdc', MAIN], MAIN, undefined]);
  assert.deepEqual(await graded(ex, { name: 's', project: JSON.parse(files.get('silinx.json')), files }), ['WA', [], [], [['WA', 'at 2 ms: zybo.LED0 is z, expected 1']]]);
  const filled = await expectedOf(ex, { ...ex.tests[0], expect: [{ node: 'zybo', pin: 'LED0' }, { node: 'zybo', pin: 'LD4' }] }, REGS);
  assert.deepEqual(filled, { expect: [{ node: 'zybo', pin: 'LED0', value: 0 }, { node: 'zybo', pin: 'LD4', value: 0 }], pins: 2, unmet: [], problems: [] });
  assert.deepEqual([await programTools(ex), keptFolders(ex)], [{ compilers: {}, firmware: null, worker: true }, []]);
  assert.deepEqual((await programTools({ ...ex, bench: { circuit: projectBench(REGS.files).circuit } })).worker, true);
});

test('#9996 a Zynq\'s run longer than its test\'s time limit: how much of it was simulated is said, in the grading process too', { timeout: 120000 }, async () => {
  const ex = exercise(UART, [run('long', { ms: 5000, limits: { seconds: 3 }, expect: [HELLO] }), run('next', { expect: [HELLO] })]);
  const [verdict, , , [[first, why], next]] = await graded(ex, UART), m = /^the test took more than 3 s: by then ([\d.]+) ms of its 5000 ms had been simulated \(a shorter run is needed, or a longer time limit\)$/.exec(why);
  assert.deepEqual([verdict, first, next], ['TLE', 'TLE', ['AC']]);
  assert.ok(m && +m[1] > 0 && +m[1] < 5000, why);
});

test('#10308 a Zynq and an FPGA of one bench, each with a top and a module of one name: the register map on the Zynq\'s own top, each graded on its own code; no warning', { timeout: 300000 }, async () => {
  // (level: the Zybo's own, 1; the Library's, the Basys 2's, 0; both tops named counter, their ports not the same)
  const level = (v) => `library ieee;\nuse ieee.std_logic_1164.all;\nentity level is\n  port (q : out std_logic);\nend entity;\narchitecture rtl of level is\nbegin\n  q <= '${v}';\nend architecture;\n`;
  const main = REGS.files.get(MAIN).replace('CNT_PERIOD = 12500000u;', 'CNT_PERIOD = 100000u;'), counter = REGS.files.get('zybo/counter.vhd');
  const own = counter.replace('begin\n  process (clk)', 'begin\n  u : entity work.level port map (q => led(3));\n  process (clk)').replace('led <= std_logic_vector(c(3 downto 0));', 'led(2 downto 0) <= std_logic_vector(c(2 downto 0));');
  assert.equal(own.match(/entity work\.level|led\(2 downto 0\)/g).length, 2);
  const other = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity counter is\n  port (mclk : in std_logic; low, high : out std_logic);\nend entity;\narchitecture rtl of counter is\n  signal q : std_logic;\n  signal r : std_logic := \'0\';\nbegin\n  u : entity work.level port map (q => q);\n  process (mclk) begin if rising_edge(mclk) then r <= not q; end if; end process;\n  low <= q;\n  high <= r;\nend architecture;\n';
  const c = JSON.parse(REGS.files.get(BENCH));
  c.parts.push({ id: 'F2', type: 'fpga-basys2', x: 500, y: 29, label: 'fb', module: 'counter', constraints: 'fb/counter.ucf' });
  const added = { [BENCH]: JSON.stringify(c), [MAIN]: main, 'zybo/counter.vhd': own, 'zybo/level.vhd': level(1), 'lib/level.vhd': level(0), 'fb/counter.vhd': other, 'fb/counter.ucf': 'NET "mclk" LOC = "B8";\nNET "low" LOC = "M5";\nNET "high" LOC = "M11";\n' };
  const files = [...REGS.project.files, ...['zybo/level.vhd', 'lib/level.vhd', 'fb/counter.vhd'].map(p => ({ path: p, lang: 'vhdl', role: 'design' }))];
  const sub = { ...but(REGS, added), project: { ...REGS.project, files } };
  const at = (node, pin, value, at_ms) => ({ node, pin, value, at_ms });
  const ex = exercise(sub, [run('own', { ms: 4, expect: [at('zybo', 'LED0', 0, 1), at('zybo', 'LED0', 1, 3), at('zybo', 'LED3', 1, 3), at('fb', 'LED0', 0, 3), at('fb', 'LED1', 1, 3)] })]);
  assert.deepEqual(await graded(ex, sub), ['AC', [], [], [['AC']]]);
});

test('#4690 a Zynq whose program Simulate Bench runs compiled (its psEngine) is graded by the C interpreter, with no compiler: the exercise\'s, the submission\'s; its starter project has none', { timeout: 120000 }, async () => {
  const arm = withDevice(UART, { psEngine: 'arm' }), right = ['AC', [], [], [['AC']]];
  for (const [from, sub] of [[arm, UART], [UART, arm], [arm, arm]]) assert.deepEqual(await graded(exercise(from, [run('hello', { expect: [HELLO] })]), sub), right);
  const node = JSON.parse(starterProject(exercise(arm, [run('hello', { expect: [HELLO] })])).get('bench.circ.json')).parts.find(p => p.label === 'zybo');
  assert.deepEqual([node.ps, node.psEngine], [MAIN, undefined]);
});
