// A Zynq's PS's GPIO lines over EMIO (#9245; core/zynq-ps-map.js, core/zynq-pl-build.js): a device's `psEmio`, { line: a pin
// of its board }. Its lines, problems and summary; edit_circuit sets, merges and removes them, refused with their
// reason; check_drawing says a line on a pin of the module's. Run: the program's lines on the board's own LEDs, switches
// and buttons (Try it) and, through the bench's drawing, on a header's parts, one both ways driven and released. Its
// builds by the Silinx toolchain are test/mcp-zynq-ps-emio-build.test.js's; its bitstream found by the build plan (#9245's own bug: it looked for <module>.bit), out of date once a line changes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import '../server/zynq-ps-spawn.js';
import { builtTopName, editEmio, emioAdd, emioLines, emioPinNames, emioRenumber, psEmioProblems, psEmioSummary } from '../core/zynq-ps-map.js';
import { systemBuildPlan, buildRecord } from '../core/bench-plan.js';
import { systemPlan } from '../core/bench-build.js';
import { rewrite } from './mcp-rewrite-helper.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-zynq-ps-emio-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const N = { id: 'zybo', kind: 'fpga', module: 'leds', board: 'zybo-z7', variant: '20', lang: 'vhdl' };
const BENCH = 'bench.circ.json';
// line 0 copies line 1 (SW3); line 2 (BTN0) turns line 33 (JE1) to an output at 1, else an input, copied by line 4
const PROGRAM = `#include <stdint.h>
#define REG(a) (*(volatile uint32_t *)(0xE000A000 + (a)))
int main(void) {
  REG(0x284) = 0x11; REG(0x288) = 0x11;      /* DIRM_2, OEN_2: lines 0 and 4 outputs */
  REG(0x4C) = 2;                             /* DATA_3: line 33 at 1 */
  for (;;) {
    uint32_t in = REG(0x68), high = REG(0x6C);  /* DATA_2_RO, DATA_3_RO */
    uint32_t out = (in >> 2) & 1;
    REG(0x2C4) = out << 1; REG(0x2C8) = out << 1;
    REG(0x48) = ((in >> 1) & 1) | (((high >> 1) & 1) << 4);
  }
}
`;
const EMIO = { 0: 'led6_rgb[0]', 1: 'sw[3]', 2: 'btn[0]', 4: 'led6_rgb[1]', 33: 'je[0]' };
async function project(name) {
  await ok('new_project_from_example', { example: 'uart-zynq', name });
  await rewrite(ok, { project: name, path: 'zybo/ps/main.c', text: PROGRAM });
}
const part = (name) => JSON.parse(fs.readFileSync(path.join(P.projectDir(name), BENCH), 'utf8')).parts.find((p) => p.id === 'F1');
const edit = (name, ...operations) => call('edit_circuit', { project: name, path: BENCH, operations });
const done = (r) => assert.equal(r.isError, false, r.text);

test('#9245 the EMIO lines on a board\'s pins: their direction, their problems, their edit, their summary', () => {
  const pins = (e, b = 'zybo-z7') => { const r = emioLines(e, b, '20'); return [r.lines.map((x) => [x.line, x.name, x.dir, x.loc]), r.errors]; };
  assert.deepEqual(pins({ 33: 'JE<0>', 0: 'led[0]', 1: 'sw[3]', 63: 'btn[1]' }),
    [[[0, 'led[0]', 'out', 'M14'], [1, 'sw[3]', 'in', 'T16'], [33, 'je[0]', 'inout', 'V12'], [63, 'btn[1]', 'in', 'P16']], []]);
  assert.deepEqual(pins(undefined), [[], []]);
  assert.deepEqual(pins({ 64: 'led[0]', '-1': 'led[1]', x: 'led[2]', 0: 'led[4]', 1: 'led', 2: 'clk', 3: 'nope[0]', 4: 'sw[0]', 5: 'SW<0>' }), [[[4, 'sw[0]', 'in', 'G15']],
    ["the PS's EMIO line 0 is on led[4], no pin of the zybo-z7 (its led: led[0] to led[3])", "the PS's EMIO line 1 is on led, no pin of the zybo-z7 (its led: led[0] to led[3])",
      "the PS's EMIO line 2 is on clk, a clock of the zybo-z7", "the PS's EMIO line 3 is on nope[0], no pin of the zybo-z7", "the PS's EMIO lines 4 and 5 are both on sw[0]",
      "the PS's EMIO line 64 is not one of its GPIO's 0 to 63", "the PS's EMIO line -1 is not one of its GPIO's 0 to 63", "the PS's EMIO line x is not one of its GPIO's 0 to 63"]]);
  assert.deepEqual(psEmioProblems({ ...N, psEmio: { 0: 'led[0]', 1: 'sw[3]' }, pins: { 'led<0>': 'M14' } }), ["zybo: the PS's EMIO line 0 is on led[0] (pin M14), where its module's port led<0> is"]);
  assert.deepEqual(psEmioProblems({ ...N, board: 'basys2', variant: '250', psEmio: { 0: 'led[0]' } }), ["zybo: the board basys2 has no processing system (its PS's EMIO lines)"]);
  assert.deepEqual(psEmioProblems(N), []);
  const e = (was, x) => editEmio(was, x, 'zybo-z7', '20');
  assert.deepEqual([e({ 0: 'led[0]' }, { 1: 'SW<3>' }), e({ 0: 'led[0]', 1: 'sw[3]' }, { 0: '' }), e({ 0: 'led[0]' }, null)], [{ emio: { 0: 'led[0]', 1: 'sw[3]' } }, { emio: { 1: 'sw[3]' } }, { emio: {} }]);
  for (const x of ['led[0]', ['led[0]'], 3]) assert.deepEqual(e(null, x), { error: 'its PS\'s EMIO lines are { line: pin }, as { "0": "led[0]", "1": "sw[0]" }' });
  assert.equal(psEmioSummary({ ...N, psEmio: { 0: 'led[0]', 33: 'je[0]' } }), "its PL built as leds_zynq: the PS7 and leds; its PS's GPIO over EMIO: line 0 on led[0] (an output), line 33 on je[0] (both ways)");
  assert.equal(psEmioSummary({ ...N, psMap: 'zybo/m.regs.json', psEmio: { 1: 'sw[3]' } }), "its PS's GPIO over EMIO: line 1 on sw[3] (an input)");
  assert.equal(psEmioSummary(N), null);
  assert.deepEqual([builtTopName(N), builtTopName({ ...N, psEmio: {} }), builtTopName({ ...N, psEmio: { 0: 'led[0]' } }), builtTopName({ ...N, psMap: 'm' })], ['leds', 'leds', 'leds_zynq', 'leds_zynq']);
});

test('#9245 Properties\' choices and edits: a board\'s pins but its clocks, a line added on the first free pin, one renumbered', () => {
  const names = emioPinNames('zybo-z7', '20'), r = emioLines(Object.fromEntries(names.slice(0, 64).map((x, i) => [i, x])), 'zybo-z7', '20');
  assert.deepEqual([r.errors, r.lines.map((x) => x.name)], [[], names.slice(0, 64)]);
  for (const x of ['led[0]', 'sw[3]', 'btn[0]', 'je[7]', 'led6_rgb[2]']) assert.ok(names.includes(x), x);
  assert.ok(!names.includes('clk'));
  assert.deepEqual(emioPinNames('basys2', '250'), []);
  const add = (was, pins) => emioAdd(was, 'zybo-z7', '20', pins), first = names[0];
  assert.deepEqual(add(undefined), { 0: first });
  assert.deepEqual(add({ 0: first, 2: 'led[0]' }), { 1: names[1] });
  const loc = emioLines({ 0: first }, 'zybo-z7', '20').lines[0].loc;
  assert.deepEqual(add(undefined, { p: loc.toLowerCase() }), { 0: names[1] });
  assert.equal(add(Object.fromEntries([...Array(64).keys()].map((k) => [k, names[k]]))), null);
  assert.deepEqual([emioRenumber({ 0: 'led[0]' }, '0', '5'), emioRenumber({ 0: 'led[0]', 5: 'sw[1]' }, '0', '5')], [{ 0: null, 5: 'led[0]' }, { 0: 'sw[1]', 5: 'led[0]' }]);
});

test('#9245 the run\'s plan: the PS\'s node\'s lines; none with no program, a plan as before with no line', () => {
  const ports = { leds: [{ name: 'clk', dir: 'in', width: 1 }] }, plan = (x) => systemPlan({ name: 's', nodes: [{ ...N, interfaces: [], ...x }], links: [] }, { ports }).ps;
  assert.deepEqual(plan({ ps: 'zybo/ps/main.c', psEmio: { 1: 'sw[3]', 0: 'led[0]' } }), [{ id: 'zybo_ps', node: 'zybo', program: 'zybo/ps/main.c', emio: [{ line: 0, dir: 'out' }, { line: 1, dir: 'in' }] }]);
  assert.deepEqual(plan({ psEmio: { 0: 'led[0]' } }), []);
  assert.deepEqual(plan({ ps: 'zybo/ps/main.c' }), [{ id: 'zybo_ps', node: 'zybo', program: 'zybo/ps/main.c' }]);
});

test('#9245 the build plan: a device built from Silinx\'s top has its bitstream\'s name, with its register map too; out of date once its lines change', () => {
  const plan = (n, records = {}, have = []) => systemBuildPlan({ nodes: [{ ...N, pins: { a: 'M14' }, interfaces: [], ...n }], links: [] }, { files: [], hashes: {}, records, exists: new Set(have), sketch: () => null }).nodes[0];
  const bit = (t) => `build/nodes/zybo/build/${t}.bit`;
  assert.deepEqual([plan({}).image, plan({ psMap: 'zybo/m.regs.json' }).image, plan({ psEmio: { 0: 'led[1]' } }).image], [bit('leds'), bit('leds_zynq'), bit('leds_zynq')]);
  const was = { zybo: buildRecord({ ...N, psEmio: { 0: 'led[1]' } }, []) }, have = [bit('leds_zynq')];
  assert.equal(plan({ psEmio: { 0: 'led[1]' } }, was, have).state, 'up to date');
  const now = plan({ psEmio: { 0: 'led[2]' } }, was, have);
  assert.deepEqual([now.state, now.reason], ['out of date', "its PS's EMIO lines changed since its last build"]);
});

test('#9245 edit_circuit sets a device\'s EMIO lines, merges and removes them, refused with their reason; check_drawing describes them, and says one on its module\'s pin', async () => {
  await project('e');
  const set = (psEmio) => edit('e', { op: 'set', id: 'F1', psEmio });
  done(await set({ 0: 'LED6_RGB<0>', 1: 'sw[3]' }));
  assert.deepEqual(part('e').psEmio, { 0: 'led6_rgb[0]', 1: 'sw[3]' });
  assert.match((await set({ 2: 'led[7]' })).text, /zybo: the PS's EMIO line 2 is on led\[7\], no pin of the zybo-z7 \(its led: led\[0\] to led\[3\]\)/);
  assert.match((await set({ 2: 'sw[3]' })).text, /zybo: the PS's EMIO lines 1 and 2 are both on sw\[3\]/);
  assert.deepEqual(part('e').psEmio, { 0: 'led6_rgb[0]', 1: 'sw[3]' }, 'a refused edit changes nothing');
  let c = await ok('check_drawing', { project: 'e', file: BENCH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  assert.match(c.text, /its PL built as leds_zynq: the PS7 and leds; its PS's GPIO over EMIO: line 0 on led6_rgb\[0\] \(an output\), line 1 on sw\[3\] \(an input\)/);
  // (led[0] is the module's)
  done(await set({ 0: 'led[0]', 1: null }));
  c = await ok('check_drawing', { project: 'e', file: BENCH });
  assert.deepEqual(c.data.errors.map((x) => x.message), ["zybo: the PS's EMIO line 0 is on led[0] (pin M14), where its module's port led<0> is"]);
  done(await set(null));
  assert.equal('psEmio' in part('e'), false);
  assert.deepEqual((await ok('check_drawing', { project: 'e', file: BENCH })).data.errors, []);
});

test('#9245 Try it: the program\'s lines on the board\'s LEDs, its switch and its button, with its module\'s own', async () => {
  await project('t');
  done(await edit('t', { op: 'set', id: 'F1', psEmio: EMIO }));
  const run = async (controls) => { const r = await ok('try_it', { project: 't', bench: true, time_ns: 60000, controls }); return { r, leds: r.data.boards.zybo.leds.map((v) => (v > 0.5 ? 1 : 0)) }; };
  // (LD0 to LD3 the module's: SW0 to SW2, its blink; LD6 the lines 0 and 4)
  const off = await run([]);
  assert.deepEqual(off.leds.slice(0, 6), [0, 0, 0, 0, 0, 0], off.r.text);
  const on = await run([{ node: 'zybo', control: 'sw3', on: true, at_ns: 1000 }, { node: 'zybo', control: 'sw1', on: true, at_ns: 1000 }]);
  assert.deepEqual(on.leds.slice(0, 6), [0, 1, 0, 0, 1, 0], on.r.text);
  // (line 33 driven while BTN0 is held, read back on line 4; released and floating, 0)
  const held = await run([{ node: 'zybo', control: 'btn0', on: true, at_ns: 1000 }]);
  assert.deepEqual(held.leds.slice(0, 6), [0, 0, 0, 0, 0, 1], held.r.text);
  const letGo = await run([{ node: 'zybo', control: 'btn0', on: true, at_ns: 1000 }, { node: 'zybo', control: 'btn0', on: false, at_ns: 20000 }, { node: 'zybo', control: 'sw3', on: true, at_ns: 1000 }, { node: 'zybo', control: 'sw3', on: false, at_ns: 20000 }]);
  assert.deepEqual(letGo.leds.slice(0, 6), [0, 0, 0, 0, 0, 0], letGo.r.text);
  const bad = await call('try_it', { project: 't', bench: true, time_ns: 1000, controls: [{ node: 'zybo', control: 'btn1', on: true }] });
  assert.match(bad.text, /no switch or button 'btn1' of zybo's board linked to its module/);
});

test('#9245 the bench\'s drawing: a header\'s pin on an EMIO line joined to the parts wired to it, both ways: a switch read, an LED driven; with no PS program, said', async () => {
  // (line 33, JE1, an input with a switch on it; line 34, JE2, an output with an LED; line 4, LD6, copies line 33)
  const text = PROGRAM.replace(/  REG\(0x284\)[\s\S]*for/, '  REG(0x284) = 0x11; REG(0x288) = 0x11; REG(0x2C4) = 4; REG(0x2C8) = 4;\n  for')
    .replace(/    uint32_t out[^\n]*\n    REG\(0x2C4\)[^\n]*\n/, '    REG(0x4C) = (high & 2) << 1;\n');
  assert.match(text, /REG\(0x4C\) = \(high & 2\) << 1;/);
  await project('w');
  await rewrite(ok, { project: 'w', path: 'zybo/ps/main.c', text });
  done(await edit('w', { op: 'set', id: 'F1', psEmio: { 4: 'led6_rgb[1]', 33: 'je[0]', 34: 'je[1]' } }));
  done(await edit('w', { op: 'add', type: 'logic-switch', at: [70, 30] }, { op: 'add', type: 'led', at: [70, 40] }));
  const parts = JSON.parse(fs.readFileSync(path.join(P.projectDir('w'), BENCH), 'utf8')).parts, sw = parts.find((p) => p.type === 'logic-switch').id, led = parts.find((p) => p.type === 'led').id;
  done(await edit('w', { op: 'wire', from: `${sw}.1`, to: 'F1.JE1' }, { op: 'wire', from: `${led}.A`, to: 'F1.JE2' }, { op: 'wire', from: `${led}.K`, to: 'F1.GND' }));
  const c = await ok('check_drawing', { project: 'w', file: BENCH });
  assert.deepEqual(c.data.errors, []);
  assert.deepEqual(c.data.warnings.filter((x) => /EMIO|JE1|JE2/.test(x.message)), []);
  const run = async (on) => ok('try_it', { project: 'w', bench: true, time_ns: 60000, controls: on ? [{ node: 'bench', control: sw, on: true, at_ns: 1000 }] : [] });
  for (const on of [false, true]) {
    const r = await run(on), b = r.data.boards;
    assert.equal(b.zybo.leds[5] > 0.5, on, r.text);
    assert.equal(b.bench.lit.includes(led), on, r.text);
  }
  // (the device with no PS program: its lines not simulated, said; its LEDs its module's)
  done(await edit('w', { op: 'set', id: 'F1', ps: '' }));
  const none = (await ok('check_drawing', { project: 'w', file: BENCH })).data.warnings.map((x) => x.message).filter((x) => /EMIO/.test(x));
  assert.deepEqual(none.sort(), ["bench: zybo JE1 (pin V12) is zybo's PS's EMIO line 33, but it has no PS program: not simulated", "bench: zybo JE2 (pin W16) is zybo's PS's EMIO line 34, but it has no PS program: not simulated"]);
});
