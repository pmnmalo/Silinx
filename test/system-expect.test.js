// A stimulus file's assertions (#6555, #6541's phase 2b: core/system-expect.js, core/system-stimulus.js): each checked at its
// time as the run goes, after the controls and the text of its time; a pin's level on the board (what the node drives;
// an input with its pull-up, what reaches it), a terminal's text received by then; its result the scheduler's log,
// `assert` (as expected) or `error` (not, with what it was), exactly; the refusals (a time past the run's, no node, no
// pin, no terminal, a value not 0, 1 nor 'z'); one after the MCP's run's end warned, not checked. On a real AVR: an assembled program (D13 high, then low after a delay;
// D2 an input with its pull-up, a button pressing it), and its echo program typed to by a terminal. Then the MCP's
// simulate of an Arduino's single device project with a stimulus file that expects (its text, its errors, its assertions).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SystemSim } from '../core/system-sim.js';
import { AvrNode, loadAvr8js, CYCLE_PS } from '../core/system-sim-avr.js';
import { TerminalNode } from '../core/system-sim-terminal.js';
import { avrAssemble } from '../core/avr-asm.js';
import { expectSteps, nsText, pinLevelNow } from '../core/system-expect.js';
import { readStimulus, newStimulus, runSteps, stimulusSteps } from '../core/system-stimulus.js';
import { echoProgram } from './avr-asm.mjs';
import { scratchEnv } from './server-helpers.js';

await loadAvr8js();

// a node whose output `o` follows its script ([{ t, value }]): a button, released (1) until pressed
class Button {
  constructor(script) { this.outputs = ['o']; this.inputs = []; this.script = [...script]; this.v = 1; this.now = 0; this.finished = null; }
  value() { return this.v; }
  setPin() {}
  at() {}
  nextEventTime() { return this.script[0]?.t ?? Infinity; }
  advanceTo(t) { const out = []; while (this.script.length && this.script[0].t <= t) { const c = this.script.shift(); this.v = c.value; out.push({ pin: 'o', t: c.t, value: c.value }); } this.now = t; return out; }
  messages() { return []; }
}

const PROGRAM = ['ldi r16, 0x20', 'out 0x04, r16', 'ldi r17, 0x04', 'out 0x0B, r17', 'out 0x05, r16', 'ldi r18, 0', 'w: dec r18', 'brne w', 'ldi r16, 0', 'out 0x05, r16', 'end: rjmp end'];
function pins() {
  const sim = new SystemSim();
  sim.addNode('uno', new AvrNode({ firmware: { name: 'p.hex', data: avrAssemble(PROGRAM).hex } }));
  sim.addNode('btn', new Button([{ t: 200e6, value: 0 }, { t: 300e6, value: 1 }]));
  sim.link({ name: 'press', from: 'btn.o', to: 'uno.D2', latency: 1e6 });
  return { sim, terminals: new Map() };
}
const results = sim => sim.log.filter(m => m.node === 'stimulus').map(m => [m.kind, m.text]);

test('#6555 a pin\'s level at its time: as expected, or an error with what it was', () => {
  const run = pins();
  // D13 high from cycle 4 to 774 (10 µs is within), low at 100 µs; D2 its pull-up's 1 until the button, pressed at 201 µs
  const steps = stimulusSteps({ expect: [
    { node: 'uno', pin: 'D13', value: 1, at_ns: 10000 }, { node: 'uno', pin: 'D13', value: 0, at_ns: 100000 },
    { node: 'uno', pin: 'D2', value: 1, at_ns: 150000 }, { node: 'uno', pin: 'D2', value: 0, at_ns: 250000 },
    { node: 'uno', pin: 'D2', value: 1, at_ns: 250000 }, { node: 'uno', pin: 'D5', value: 'z', at_ns: 250000 },
    { node: 'uno', pin: 'D13', value: 1, at_ns: 400000 }] }, { nodes: run.sim.nodes, end: 500e6 });
  runSteps(run, steps, 500e6);
  assert.deepEqual(results(run.sim), [
    ['assert', 'expect[0]: uno.D13 is 1 at 10 µs, as expected'],
    ['assert', 'expect[1]: uno.D13 is 0 at 100 µs, as expected'],
    ['assert', 'expect[2]: uno.D2 is 1 at 150 µs, as expected'],
    ['assert', 'expect[3]: uno.D2 is 0 at 250 µs, as expected'],
    ['error', 'expect[4]: uno.D2 is 0 at 250 µs, not 1'],
    ['assert', 'expect[5]: uno.D5 is z at 250 µs, as expected'],
    ['error', 'expect[6]: uno.D13 is 0 at 400 µs, not 1'],
  ]);
  // (the report's: its errors and asserts, as the scheduler says them)
  assert.deepEqual(run.sim.messages('error'), ['stimulus: expect[4]: uno.D2 is 0 at 250 µs, not 1', 'stimulus: expect[6]: uno.D13 is 0 at 400 µs, not 1']);
  assert.equal(run.sim.messages('assert').length, 5);
  assert.ok(774 * CYCLE_PS < 100e6, 'D13 low before 100 µs');
  assert.equal(pinLevelNow(run.sim, 'uno', 'D2'), 1, 'released again');
});

test('#6555 a terminal\'s text received by a time (an AVR echoing what it typed, each byte the next: "ok" back as "pl")', () => {
  const sim = new SystemSim();
  sim.addNode('uno', new AvrNode({ firmware: { program: echoProgram() } }));
  const term = new TerminalNode({ baud: 9600 });
  sim.addNode('term', term);
  sim.link({ name: 'tx', from: 'uno.D1', to: 'term.rx', kind: 'uart', baud: 9600, latency: 1e6 });
  sim.link({ name: 'rx', from: 'term.tx', to: 'uno.D0', kind: 'uart', baud: 9600, latency: 1e6 });
  const run = { sim, terminals: new Map([['term', term]]) };
  const steps = stimulusSteps({ type: [{ terminal: 'term', text: 'ok', at_ns: 5e6 }], expect: [
    { terminal: 'term', text: 'Hi', at_ns: 4e6 }, { terminal: 'term', text: 'pl', at_ns: 5e6 }, { terminal: 'term', text: 'pl', at_ns: 20e6 }] },
  { terminals: ['term'], nodes: sim.nodes, end: 30e9 });
  runSteps(run, steps, 30e9);
  assert.deepEqual(results(sim), [
    ['assert', 'expect[0]: terminal term has received "Hi" by 4 ms, as expected'],
    ['error', 'expect[1]: terminal term has not received "pl" by 5 ms (it has "Hi")'],
    ['assert', 'expect[2]: terminal term has received "pl" by 20 ms, as expected'],
  ]);
});

test('#6555 the assertions refused: a time past the run\'s, no node, no pin, no terminal, a value not 0, 1 nor z', () => {
  const { sim } = pins(), o = { nodes: sim.nodes, terminals: ['term'], end: 1e9 };
  const refused = (x, message) => assert.throws(() => expectSteps([x], o), { message });
  refused({ node: 'uno', pin: 'D13', value: 1, at_ns: 2e6 }, 'expect[0]: at_ns from 0 to the run\'s time');
  refused({ node: 'pic', pin: 'RA0', value: 1 }, 'expect[0]: no node \'pic\' in the run (uno, btn)');
  refused({ node: 'uno', pin: 'D20', value: 1 }, 'expect[0]: no pin \'D20\' of uno (D0, D1, D2, D3, D4, D5, D6, D7, D8, D9, D10, D11…)');
  refused({ node: 'uno', pin: 'D13', value: 2 }, 'expect[0]: its value, 0, 1 or \'z\'');
  refused({ terminal: 'pc', text: 'x' }, 'expect[0]: no terminal \'pc\' in the System (term)');
  refused({ terminal: 'term', text: '' }, 'expect[0]: its text, a string');
  assert.throws(() => expectSteps({}, o), { message: 'expect: a list' });
  // (the file: its list read; a new file's empty)
  assert.deepEqual(readStimulus(newStimulus()), { stimulus: { controls: [], type: [], expect: [] } });
  assert.deepEqual(readStimulus('{"format":"silinx-stimulus","version":1,"expect":{}}'), { error: 'expect: a list' });
  assert.deepEqual([nsText(250), nsText(1500), nsText(2e6), nsText(1234567)], ['250 ns', '1.5 µs', '2 ms', '1.235 ms']);
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-expect-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6555 the MCP\'s simulate of an Arduino\'s single device project with a stimulus that expects: its lines, its errors, its assertions', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'ex', board: 'arduino-uno' })).isError, false);
  // (its starter: D13 an output, high from its first toggle for a quarter second; D2 held at 1 from 100 µs)
  await P.writeFile('ex', 'check.stim.json', JSON.stringify({ format: 'silinx-stimulus', version: 1,
    controls: [{ node: 'uno', control: 'D2', value: 1, at_ns: 100000 }],
    expect: [{ node: 'uno', pin: 'D13', value: 1, at_ns: 500000 }, { node: 'uno', pin: 'D2', value: 1, at_ns: 500000 }, { node: 'uno', pin: 'D13', value: 0, at_ns: 600000 }] }));
  await P.updateProject('ex', pj => ({ ...pj, system: { ...pj.system, simulate: { ...pj.system?.simulate, stimulus: 'check.stim.json' } } }));
  const r = await call('simulate', { project: 'ex', time_ns: 1e6 });
  assert.equal(r.isError, false, r.content[0].text);
  const d = r.structuredContent;
  assert.deepEqual(d.errors, ['stimulus: expect[2]: uno.D13 is 1 at 600 µs, not 0']);
  assert.deepEqual(d.assertions, { passed: ['stimulus: expect[0]: uno.D13 is 1 at 500 µs, as expected', 'stimulus: expect[1]: uno.D2 is 1 at 500 µs, as expected'], failed: ['stimulus: expect[2]: uno.D13 is 1 at 600 µs, not 0'] });
  const text = r.content[0].text.split('\n');
  assert.ok(text.includes('stimulus: expect[0]: uno.D13 is 1 at 500 µs, as expected'), r.content[0].text);
  assert.ok(text.includes('ERROR: stimulus: expect[2]: uno.D13 is 1 at 600 µs, not 0'), r.content[0].text);
  // (an assertion after the run's end: not checked, warned; as a control there, not reached)
  await P.writeFile('ex', 'check.stim.json', JSON.stringify({ format: 'silinx-stimulus', version: 1, expect: [{ node: 'uno', pin: 'D13', value: 0, at_ns: 5e6 }] }));
  const late = await call('simulate', { project: 'ex', time_ns: 1e6 });
  assert.equal(late.isError, false, late.content[0].text);
  assert.deepEqual(late.structuredContent.warnings, ['WARNING: Simulate Bench: stimulus: expect[0] at 5 ms, after the run\'s end: not checked']);
  assert.deepEqual(late.structuredContent.assertions, { passed: [], failed: [] });
});
