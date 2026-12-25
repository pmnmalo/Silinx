// The scheduler's windows that a node with nothing to do sleeps through (#10395, core/bench-sim.js: quietUntil(),
// pinsStamp()): the same run as with every node awake in every window (mayRest() false: each node advanced at each), on
// scripted nodes, on random benches and on an Arduino Uno's program with its circuit; what keeps every node awake; each
// engine's stamp, another whenever a pin of its begins or ceases to be only pulled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { SystemSim } from '../core/bench-sim.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';
import { CircuitNode } from '../core/bench-sim-circuit.js';
import { AvrNode, loadAvr8js } from '../core/bench-sim-avr.js';
import { stm32Contract } from '../core/bench-sim-stm32.js';
import { unoR4Contract } from '../core/bench-sim-ra4m1.js';
import { ra4m1Program } from '../core/ra4m1-compile.js';
import { stm32ClangBuild } from '../core/stm32-clang.js';
import { pic16Contract } from '../core/bench-sim-pic16.js';
import { pic24Contract } from '../core/bench-sim-pic24.js';
import { esp32c3Contract } from '../core/bench-sim-esp32c3.js';
import { rp2040CContract } from '../core/bench-sim-rp2040-c.js';
import { loadRp2040, Rp2040Node } from '../core/bench-sim-rp2040.js';
import { buildRp2040Node } from '../core/rp2040-device-build.js';
import { writeHex } from '../packages/silinx-pic24/src/pic16/index.js';
import { BrokerNode } from '../core/bench-mqtt.js';
import { ExternalNode } from '../core/bench-realtime.js';
import { StimulusNode, countPulls, engineOf } from '../core/bench-contract.js';
import { port } from '../core/bench-ports.js';
import { normalizeCircuit } from '../core/circuit.js';
import { PARTS } from '../core/circuit-parts.js';
import { seededRandom } from '../core/grade-sim.js';
import { avrAssemble, intelHex } from './avr-asm.mjs';
import { buildClang, clangRun } from './stm32-lib.mjs';
import { hexOf } from './pic24-node-lib.mjs';
import { words } from './pic24-pic16-lib.mjs';
import { image, FAST, NO_WATCHDOGS } from './esp32c3-lib.mjs';
import { cpuWith, G2553 } from './msp430-lib.mjs';

await loadAvr8js();

const US = 1e6;

// a processor: its output changes as its script says, its inputs answered 0.3 µs later on `echo`, its pin only pulled as
// `pulls` says ({ t, on }), what it says in `say`; how many times it was advanced
class Busy {
  constructor({ script = [], pulls = [], say = [], echo = null, end = Infinity } = {}) {
    Object.assign(this, { script: [...script], pulls: [...pulls], say: [...say], echo, end });
    this.inputs = ['i']; this.outputs = ['o', 'e'];
    this.vals = { i: 1, o: 1, e: 1 }; this.got = []; this.log = []; this.now = 0; this.calls = 0; this.finished = null; this.n = 0; this.weak = false;
  }
  value(p) { return this.vals[p]; }
  setPin(p, v) {
    this.vals[p] = v; this.got.push([this.now, v]);
    if (this.echo != null) { this.script.push({ t: this.now + this.echo, pin: 'e', value: v }); this.script.sort((a, b) => a.t - b.t); }
  }
  nextEventTime() { return Infinity; }
  pinsStamp() { return this.n; }
  pulled() { return this.weak; }
  advanceTo(t) {
    this.calls++;
    const out = [];
    while (this.script.length && this.script[0].t <= t) { const c = this.script.shift(); this.vals[c.pin] = c.value; out.push(c); }
    while (this.pulls.length && this.pulls[0].t <= t) { this.weak = this.pulls.shift().on; this.n++; }
    while (this.say.length && this.say[0] <= t) this.log.push({ kind: 'info', time: this.say[0], text: `at ${this.say.shift()}` });
    if (t >= this.end) this.finished = 'done';
    this.now = t;
    return out;
  }
  messages() { return this.log.splice(0); }
}

// a circuit: its input's level on its output `delay` later, a pulse of its own at each of `wakes`; when it read the other's
// pin's strength, and what it read (each change)
class Settled {
  constructor({ of = null, delay = 0.2 * US, wakes = [] } = {}) {
    Object.assign(this, { of, delay, wakes: [...wakes] });
    this.inputs = ['i']; this.outputs = ['o']; this.vals = { i: 1, o: 1 }; this.now = 0; this.queue = []; this.calls = 0; this.finished = null; this.reads = []; this.log = []; this.given = false;
  }
  value(p) { return this.vals[p]; }
  setPin(p, v) { this.vals[p] = v; this.given = true; this.queue.push({ t: this.now + this.delay, value: v }); this.log.push({ kind: 'info', time: this.now, text: `got ${v}` }); }
  nextEventTime() { return this.wakes[0] ?? Infinity; }
  quietUntil() { return this.given || this.queue.length ? this.now : this.nextEventTime(); }
  advanceTo(t, asleep = false) {
    this.calls++;
    if (!asleep && this.of && this.of.pulled() !== this.reads.at(-1)?.[1]) this.reads.push([this.now, this.of.pulled()]);
    const out = [], put = (at, value) => { if (value !== this.vals.o) { this.vals.o = value; out.push({ pin: 'o', t: at, value }); } };
    while (this.queue.length && this.queue[0].t <= t) { const e = this.queue.shift(); put(e.t, e.value); }
    while (this.wakes.length && this.wakes[0] <= t) { put(this.wakes[0], 1 - this.vals.o); this.wakes.shift(); }
    this.given = false;
    this.now = t;
    return out;
  }
  messages() { return this.log.splice(0); }
}

// all that a run did but its nodes' advances
const told = sim => ({ now: sim.now, log: sim.log, finished: sim.finished, stats: sim.stats, links: [...sim.links.values()].map(l => [l.name, l.sent, l.trace]),
  got: [...sim.nodes].map(([k, a]) => [k, engineOf(a).got ?? null, engineOf(a).reads ?? null, engineOf(a).received ?? null]) });

// the bench `make()` ({ sim, run }) run as it is and with every node awake: the same; the first's
function both(make, text) {
  const [a, b] = [false, true].map((awake) => {
    const m = make();
    if (awake) m.sim.mayRest = () => false;
    m.run ? m.run(m.sim) : m.sim.run(m.until);
    return m;
  });
  assert.deepEqual(told(a.sim), told(b.sim), text);
  assert.equal(a.sim.stats.late, 0);
  return a;
}

const bench = (nodes, links, until, more = {}) => () => {
  const sim = new SystemSim(), made = nodes(sim);
  for (const [k, n] of Object.entries(made)) sim.addNode(k, n);
  for (const [from, to, latency = US] of links) sim.link({ from, to, ...(latency == null ? {} : { latency }) });
  more.set?.(sim);
  return { sim, until, run: more.run, ...made };
};
const PAIR = [['cpu.o', 'c.i'], ['c.o', 'cpu.i']];

test('#10395 a settled circuit sleeps while a processor runs: each edge at its time, both ways; advanced some tens of times, not a thousand', () => {
  const m = both(bench(() => ({ cpu: new Busy({ script: [{ t: 300.25 * US, pin: 'o', value: 0 }, { t: 300.5 * US, pin: 'o', value: 1 }, { t: 712.75 * US, pin: 'o', value: 0 }] }), c: new Settled() }), PAIR, 1000 * US));
  assert.deepEqual(m.sim.links.get('cpu.o>c.i').trace, [0, 1, 301.25 * US, 0, 301.5 * US, 1, 713.75 * US, 0], 'a latency later');
  assert.deepEqual(m.cpu.got.slice(1), [[302.45 * US, 0], [302.7 * US, 1], [714.95 * US, 0]], 'and back');
  assert.equal(m.sim.stats.windows > 1000, true, 'the same windows');
  assert.equal(m.cpu.calls, m.sim.stats.windows, 'the processor in each');
  assert.equal(m.c.calls < 60, true, `the circuit in ${m.c.calls}`);
});

test('#10395 a sleeping circuit wakes at its own time, at a change on its way and at an event of the system\'s, in the middle of a stretch', () => {
  const m = both(bench(() => ({ cpu: new Busy({ echo: 0.3 * US }), c: new Settled({ wakes: [50 * US, 333.3 * US, 700 * US] }) }), PAIR, 900 * US,
    { set: sim => { sim.at(444.4 * US, s => s.nodes.get('c').setPin('i', 0)); sim.at(600 * US, s => s.nodes.get('cpu').setPin('i', 0)); } }));
  assert.deepEqual(m.sim.links.get('c.o>cpu.i').sent, [0, 1, 50 * US, 0, 333.3 * US, 1, 444.6 * US, 0, 700 * US, 1]);
  assert.equal(m.c.calls < 80, true, `${m.c.calls}`);
});

test('#10395 a pin that only begins to be pulled, its level the same: read by a circuit in the window it was, before or after the processor in the bench', () => {
  for (const first of ['cpu', 'c']) {
    const m = both(bench(() => {
      const cpu = new Busy({ pulls: [{ t: 250.5 * US, on: true }, { t: 480.2 * US, on: false }] }), c = new Settled({ of: cpu });
      return first === 'cpu' ? { cpu, c } : { c, cpu };
    }, PAIR, 600 * US), first);
    // (the processor before it: read in the window of the change; after it: in the next one)
    assert.deepEqual(m.c.reads, first === 'cpu' ? [[0, false], [250 * US, true], [480 * US, false]] : [[0, false], [251 * US, true], [481 * US, false]]);
    assert.equal(m.c.calls < 40, true);
  }
});

test('#10395 two processors awake and a circuit asleep: what they say in the windows\' order, their ends', () => {
  const m = both(bench(() => ({ cpu: new Busy({ say: [10.5 * US, 30.5 * US, 200 * US] }), c: new Settled(), two: new Busy({ say: [10.2 * US, 20.5 * US, 199.5 * US], end: 300.5 * US }) }), PAIR, 900 * US));
  assert.deepEqual(m.sim.log.filter(x => x.node !== 'c').map(x => `${x.node} ${x.time / US}`), ['cpu 10.5', 'two 10.2', 'two 20.5', 'cpu 30.5', 'cpu 200', 'two 199.5']);
  assert.deepEqual([m.sim.finished, m.sim.now], [{ node: 'two', why: 'done' }, 301 * US], 'the run over in the window it ended');
  assert.equal(m.c.calls < 20, true);
});

test('#10395 random benches in uneven pieces: the same run as with every node awake', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const mk = () => {
      const next = seededRandom(seed), r = () => next() / 2 ** 32, at = n => Array.from({ length: n }, () => Math.round(r() * 800 * US)).sort((a, b) => a - b), level = () => (r() < 0.5 ? 0 : 1);
      const busy = () => new Busy({ script: at(1 + Math.floor(r() * 8)).map(t => ({ t, pin: 'o', value: level() })), pulls: at(Math.floor(r() * 4)).map(t => ({ t, on: r() < 0.5 })), say: at(Math.floor(r() * 4)), echo: r() < 0.5 ? Math.round(r() * 3 * US) : null });
      const cpu = busy(), two = busy(), c = new Settled({ of: cpu, delay: Math.round(r() * 5 * US), wakes: at(Math.floor(r() * 4)) }), d = new Settled({ of: two, delay: Math.round(r() * US) });
      const order = Object.entries({ cpu, two, c, d }).map(x => [r(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
      const sim = new SystemSim();
      for (const [k, n] of order) sim.addNode(k, n);
      const lat = () => Math.round((0.05 + r() * 1.5) * US);
      sim.link({ from: 'cpu.o', to: 'c.i', latency: lat() }); sim.link({ from: 'c.o', to: ['two.i', 'd.i'], latency: lat() }); sim.link({ from: 'd.o', to: 'cpu.i', latency: lat() });
      const cuts = at(5), presses = at(2);
      return { sim, run: (s) => { for (const t of cuts) { s.run(t); if (presses.length) d.setPin('i', presses.pop() % 2); } s.run(820 * US); } };
    };
    both(mk, `seed ${seed}`);
  }
});

test('#10395 what keeps every node awake: a link whose lag its window sets, a node that says neither, a processor debugged, a trigger', () => {
  const calls = (latency, set = () => {}) => { const m = bench(() => ({ cpu: new Busy(), c: new Settled() }), [['cpu.o', 'c.i', latency], ['c.o', 'cpu.i']], 200 * US)(); set(m); m.sim.run(200 * US); return [m.c.calls, m.cpu.calls]; };
  const [c, cpu] = calls(US);
  assert.equal(c < 10 && cpu === 200, true, `${c}, ${cpu}`);
  for (const [text, r] of Object.entries({
    'a lag of its window\'s': calls(null),
    'no stamp': calls(US, m => { m.cpu.pinsStamp = undefined; }),
    'debugged': calls(US, m => { m.cpu.debugging = () => true; }),
    'a trigger': calls(US, m => { m.sim.triggers = { check: () => [] }; }),
  })) assert.equal(r[0], r[1], text);
});

test('#10395 a run awaited (a node that runs asynchronously): the same, the circuit asleep too', async () => {
  const runs = [];
  for (const awake of [false, true]) {
    const m = bench(() => ({ cpu: new Busy({ script: [{ t: 100.5 * US, pin: 'o', value: 0 }] }), c: new Settled() }), PAIR, 0)(), go = m.cpu.advanceTo.bind(m.cpu);
    m.cpu.async = true;
    m.cpu.advanceTo = async t => go(t);
    if (awake) m.sim.mayRest = () => false;
    await m.sim.runAsync(400 * US);
    runs.push(told(m.sim));
    if (!awake) assert.equal(m.c.calls < 30, true);
  }
  assert.deepEqual(runs[0], runs[1]);
});

// ---------------------------------------------------------------- the engines

test('#10395 a terminal, a broker and a real board: until when each does nothing', () => {
  const t = new TerminalNode({ baud: 1e6 });
  t.setPin('rx', 1);
  t.advanceTo(10 * US);
  assert.equal(t.quietUntil(), Infinity);
  t.setPin('rx', 0);
  assert.equal(t.quietUntil(), 10.5 * US - 1, 'a start bit: up to its first sample');
  t.advanceTo(40 * US);
  t.send([0x41]);
  assert.equal(t.quietUntil(), 40 * US, 'a byte typed');
  const b = new BrokerNode({ clients: ['a'] });
  assert.equal(b.quietUntil(), Infinity);
  assert.equal(Number.isNaN(ExternalNode.prototype.pinsStamp()), true, 'a real board\'s bytes come when it sends them');
});

const pinOf = name => PARTS['arduino-uno'].pins.find(x => x.name === name);
// an Uno's circuit: a switch on D2, nothing on D3 and D4
const uno = () => {
  const xy = n => { const q = pinOf(n); return [q.dx, q.dy]; };
  const model = normalizeCircuit({ name: 'c', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }, { id: 'S1', type: 'logic-switch', x: 30, y: 10 }], wires: [{ id: 'w', points: [[30, 10], xy('D2')] }] });
  return new CircuitNode({ model, pins: ['D2', 'D3', 'D4'].map(n => ({ name: `A1:${n}`, part: 'A1', n: pinOf(n).n })) });
};

test('#10395 a circuit: awake while something in it changed or changes, then asleep; its clock\'s next edge', () => {
  const c = uno();
  c.advanceTo(US);
  assert.equal(c.quietUntil(), Infinity);
  c.setInput('S1', true);
  assert.equal(c.quietUntil(), US, 'a switch set');
  c.advanceTo(2 * US);
  assert.equal(c.quietUntil(), Infinity);
  let read = 0;
  c.weakWhile('A1:D3', () => { read++; return false; });
  c.setPin('A1:D3', 1);
  read = 0;
  c.advanceTo(3 * US, true);
  assert.equal(read, 0, 'asleep: its pins\' strengths as read last');
  c.advanceTo(4 * US);
  assert.equal(read, 1);
});

// a program's pins watched instruction window by window: whenever which of them are only pulled changes, so does the
// stamp; each of `seen` (a pin) pulled at one time and not at another
function stamps(what, e, pins, { ms = 1, step = US, seen }) {
  const now = () => pins.filter(p => e.pulled(p)).join(' ');
  let was = now(), stamp = e.pinsStamp(), moved = 0;
  const each = [was];
  for (let t = step; t <= ms * 1e9; t += step) {
    if (e.advanceTo) e.advanceTo(t); else e.run(t);
    const is = now(), n = e.pinsStamp();
    if (is !== was) { assert.notEqual(n, stamp, `${what} at ${t / US} us: ${was} -> ${is}`); each.push(is); }
    assert.equal(n >= stamp, true, `${what}: a count, added to the other engines'`);
    if (n !== stamp) moved++;
    was = is; stamp = n;
  }
  for (const p of seen) assert.deepEqual([each.some(x => x.split(' ').includes(p)), each.some(x => !x.split(' ').includes(p))], [true, true], `${what}: ${p} in ${JSON.stringify(each)}`);
  assert.equal(moved < ms * 1e9 / step / 2, true, `${what}: the same while its pins are (${moved} of ${ms * 1e9 / step})`);
  assert.deepEqual(e.messages().filter(m => m.kind !== 'info'), [], `${what}: no warnings, no errors`);
}
const LOOP = 'for (volatile int i = 0; i < 400; i++) { }';

test('#10395 each engine\'s stamp, another whenever a pin begins or ceases to be only pulled: an AVR\'s, its USART\'s pins too', () => {
  const wait = n => [`ldi r17, 200`, `w${n}:`, 'dec r17', `brne w${n}`];
  const lines = ['ldi r16, 0x10', 'out 0x0b, r16', ...wait(1), 'out 0x0a, r16', ...wait(2), 'ldi r16, 0x02', 'out 0x0a, r1', 'out 0x0b, r16', ...wait(3), 'ldi r16, 0x08', 'sts 0xc1, r16', ...wait(4), 'sts 0xc1, r1', ...wait(5), 'end:', 'rjmp end'];
  const e = new AvrNode({ firmware: { name: 'n.hex', data: intelHex(avrAssemble(lines)) } });
  stamps('avr', e, ['D1', 'D4', 'D13'], { seen: ['D1', 'D4'] });
});

test('#10395 an STM32\'s stamp', async () => {
  const r = await buildClang('stm32f401re', { 'n/main.c': `#include "stm32.h"
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  for (;;) { GPIOA->PUPDR |= 1u << 12; ${LOOP} GPIOA->MODER |= 1u << 12; ${LOOP} GPIOA->MODER &= ~(3u << 12); ${LOOP} GPIOA->PUPDR &= ~(3u << 12); ${LOOP} }
}
` }, { dir: 'n', name: 'n' });
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  const e = stm32Contract({ part: 'stm32f401re', hse: { hz: 8e6, bypassOnly: true }, firmware: { name: 'n.elf', data: r.elf } }).engine;
  stamps('stm32', e, ['PA5', 'PA6', 'PA7'], { ms: 3, seen: ['PA6'] });
});

test('#10749 an Arduino Uno R4\'s stamp, its pins by the header\'s names: a pull-up, a direction, the UART\'s TX given its pin and taken from it', async () => {
  const c = `#include "ra4m1.h"
#define D(port, pin) R_PFS->PORT[port].PIN[pin].PmnPFS
int main(void) {
  R_PMISC->PWPR = 0;
  R_PMISC->PWPR = R_PMISC_PWPR_PFSWE_Msk;
  for (;;) {
    D(1, 5) = R_PFS_PORT_PIN_PmnPFS_PCR_Msk; ${LOOP} R_PORT1->PDR |= 1U << 5; ${LOOP} R_PORT1->PDR &= ~(1U << 5); ${LOOP} D(1, 5) = 0; ${LOOP}
    D(3, 2) = R_PFS_PORT_PIN_PmnPFS_PCR_Msk; ${LOOP} D(3, 2) = R_PFS_PORT_PIN_PmnPFS_PCR_Msk | R_PFS_PORT_PIN_PmnPFS_PMR_Msk | (4U << 24); ${LOOP}
  }
}
`;
  const r = await stm32ClangBuild(ra4m1Program(['n/main.c'], { dir: 'n', name: 'n' }), { 'n/main.c': c }, clangRun);
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  const e = unoR4Contract({ firmware: { name: 'n.elf', data: r.elf } }).engine;
  stamps('uno r4', e, ['D1', 'D2', 'D3', 'D13'], { ms: 3, seen: ['D1', 'D2'] });
});

test('#10395 a PIC16\'s, a PIC24\'s and an ESP32-C3\'s stamps', () => {
  const wait = [['MOVLW', 200], ['MOVWF', 0x20], ['DECFSZ', 0x20, 1]];
  const lines = [['BSF', 3, 5], ['BCF', 1, 7], ['BCF', 3, 5]];
  const pause = () => { lines.push(...wait); lines.push(['GOTO', lines.length - 1]); };
  pause();
  lines.push(['BSF', 3, 5], ['BCF', 6, 1], ['BCF', 3, 5]); pause();
  lines.push(['BSF', 3, 5], ['BSF', 1, 7], ['BCF', 3, 5]); pause();
  lines.push(['GOTO', lines.length]);
  const p16 = pic16Contract({ firmware: { name: 'n.hex', data: writeHex({ 0: words(lines), 0x2007: [0x3f3a] }) } }).engine;
  stamps('pic16', p16, ['RB0', 'RB1'], { ms: 40, step: 20 * US, seen: ['RB0', 'RB1'] });

  const w = n => ['mov #400, w3', `w${n}: dec w3, w3`, 'btss 0x0042, #1', `bra w${n}`];
  const p24 = pic24Contract({ firmware: { name: 'n.hex', data: hexOf(['clr 0x066a', 'loop: bset 0x0672, #2', ...w(1), 'bclr 0x0662, #2', ...w(2), 'bset 0x0662, #2', ...w(3), 'bclr 0x0672, #2', ...w(4), 'bra loop']) } }).engine;
  stamps('pic24', p24, ['RA2', 'RA3'], { ms: 10, step: 10 * US, seen: ['RA2'] });

  const c3 = esp32c3Contract({ image: image(`${NO_WATCHDOGS}${FAST} li s0, 0x60009018
 1: li t1, 0x1b00\n sw t1, 0(s0)\n li t2, 2000\n 2: addi t2, t2, -1\n bnez t2, 2b
 li t1, 0x1a00\n sw t1, 0(s0)\n li t2, 2000\n 3: addi t2, t2, -1\n bnez t2, 3b\n j 1b`) }).engine;
  stamps('esp32c3', c3, ['GPIO4', 'GPIO5', 'GPIO9'], { seen: ['GPIO5'] });
});

test('#10395 an MSP430\'s ports: their count of pulls', () => {
  const { cpu } = cpuWith(G2553, ['loop: bis.b #8, &0x21', 'bis.b #8, &0x27', 'nop', 'bis.b #8, &0x22', 'nop', 'bic.b #8, &0x22', 'nop', 'bic.b #8, &0x27', 'jmp loop'].map(x => (x.startsWith('loop:') ? `loop:\n\t${x.slice(6)}` : `\t${x}`)).join('\n'));
  let was = cpu.ports.pulled('P1.3'), n = cpu.ports.pulls, changes = 0, same = 0;
  for (let i = 0; i < 90; i++) {
    cpu.step();
    const is = cpu.ports.pulled('P1.3');
    if (is !== was) { assert.notEqual(cpu.ports.pulls, n, `step ${i}`); changes++; } else if (cpu.ports.pulls === n) same++;
    was = is; n = cpu.ports.pulls;
  }
  assert.equal(changes >= 30 && same >= 40, true, `${changes}, ${same}`);
  cpu.ports.setInput('P1.3', 0);
  assert.equal(cpu.ports.pulled('P1.3'), false);
});

test('#10395 a Raspberry Pi Pico\'s stamp, its program in C', async () => {
  process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
  await import('../server/rp2040-firmware.js');
  await loadRp2040([]);
  const text = `#include "pico.h"
int main(void) {
  gpio_init(14); gpio_set_dir(14, GPIO_IN);
  for (;;) { gpio_pull_up(14); sleep_us(100); gpio_set_dir(14, GPIO_OUT); sleep_us(100); gpio_set_dir(14, GPIO_IN); sleep_us(100); gpio_disable_pulls(14); sleep_us(100); }
}
`;
  const r = await buildRp2040Node({ id: 'pico', kind: 'mcu', board: 'pico', lang: 'c' }, { part: 'rp2040', sources: ['pico/main.c'], hex: 'pico/build/pico.hex', led: 25 }, async () => text, clangRun);
  assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
  stamps('rp2040', rp2040CContract({ board: 'pico', program: { name: 'pico/build/pico.hex', data: r.hex } }).engine, ['GP13', 'GP14'], { ms: 2, seen: ['GP14'] });
});

test('#10395 a Raspberry Pi Pico\'s stamp, register by register: a pad, the SIO\'s, a PIO\'s and a PWM\'s directions, an override, an SPI, an I²C and a UART turned on and off', async () => {
  process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
  await import('../server/rp2040-firmware.js');
  await loadRp2040(['micropython']);
  const node = new Rp2040Node({ program: { name: 'main.py', data: 'pass\n' } }), { mcu } = node;
  const PAD = gp => 0x4001c004 + 4 * gp, CTRL = gp => 0x40014004 + 8 * gp, PIO = 0x50200000;
  // [the pin, a write, its value, whether the pin is only pulled from then on]
  const writes = [
    ['GP2', PAD(2), 0x52, false], ['GP2', PAD(2), 0x5a, true], ['GP2', PAD(2), 0x5e, false], ['GP2', PAD(2), 0x56, true],
    ['GP2', CTRL(2), 5, true], ['GP2', 0xd0000024, 1 << 2, false], ['GP2', 0xd0000028, 1 << 2, true],
    ['GP2', CTRL(2), 5 | (3 << 12), false], ['GP2', CTRL(2), 6, true],
    // (PIO 0's state machine 0: SET's pins GP2 alone; set pindirs, 1 then 0)
    ['GP2', PIO + 0xdc, (1 << 26) | (2 << 5), true], ['GP2', PIO + 0xd8, 0xe081, false], ['GP2', PIO + 0xd8, 0xe080, true],
    // (SPI 0's SCK: driven by a master, SSPCR1's MS 0, enabled or not)
    ['GP2', CTRL(2), 1, false], ['GP2', 0x4003c004, 4, true], ['GP2', 0x4003c004, 0, false], ['GP2', CTRL(2), 0x1f, true],
    // (I²C 0's SDA: IC_ENABLE)
    ['GP4', CTRL(4), 3, true], ['GP4', 0x4004406c, 1, false], ['GP4', 0x4004406c, 0, true],
    // (UART 1's TX: its function; then PWM 2's channel A, an output while it has the pin)
    ['GP4', CTRL(4), 2, false], ['GP4', CTRL(4), 0x1f, true], ['GP4', CTRL(4), 4, null], ['GP4', 0x40050028, 1, null], ['GP4', 0x40050028, 0, null], ['GP4', CTRL(4), 0x1f, true],
  ];
  const pins = ['GP2', 'GP3', 'GP4'], now = () => pins.filter(p => node.pulled(p)).join(' ');
  let was = now(), stamp = node.pinsStamp(), changes = 0, still = 0, t = 0;
  const window = what => {
    node.advanceTo(t += US);
    const is = now(), n = node.pinsStamp();
    assert.equal(n >= stamp, true, `${what}: a count, added to the other engines'`);
    if (is !== was) { assert.notEqual(n, stamp, `${what}: ${was} -> ${is}`); changes++; } else if (n === stamp) still++;
    was = is; stamp = n;
  };
  for (const [pin, address, value, pulled] of writes) {
    mcu.writeUint32(address, value);
    const what = `${pin}, ${address.toString(16)} = ${value.toString(16)}`;
    window(what);
    if (pulled !== null) assert.equal(node.pulled(pin), pulled, what);
    for (let i = 0; i < 5; i++) window(`after ${what}`);
  }
  assert.equal(changes >= 16, true, `${changes} changes`);
  assert.equal(still >= writes.length * 5, true, `the same while its pins are: ${still} windows`);
});

test('#10395 a core\'s pulls counted: one on since the reset, first turned off; not a change that leaves it', () => {
  const on = new Set(['a']), core = { set(p, v) { if (v) on.add(p); else on.delete(p); return v; } };
  const count = countPulls(core, 'set', p => [p], p => on.has(p)), counts = [];
  for (const [p, v] of [['a', false], ['a', false], ['a', true], ['a', true], ['b', true], ['b', false]]) { assert.equal(core.set(p, v), v); counts.push(count.n); }
  assert.deepEqual(counts, [1, 1, 2, 2, 3, 4]);
});
