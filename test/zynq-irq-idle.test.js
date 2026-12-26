// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq's PL's interrupt (#4692) in a compiled program whose waits are passed without running each of their turns (#10589):
// against the same program with every turn run (`pass: false`), the handler runs at the same clock (its read of ICCIAR), the PL
// is written at the same times, the registers and the UART's bytes are the same at the end of every window. A program that
// polls (its memory, a register of the PS), one that counts and one asleep in a wfi; the line raised in the middle of a wait, at a window's
// edge and beside it, answered or held. The same in windows shorter and longer than the interrupt's trip (PsArm's own
// stretches), and stopped by a debugger in the handler; the bench's windows at most half of the trip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PsArm } from '../core/zynq-ps-arm.js';
import { irqTrip } from '../core/bench-ps-pl.js';
import { systemPlan } from '../core/bench-build.js';
import { engineOf } from '../core/bench-contract.js';
import { disposeSystem, systemFromInputs } from '../core/bench-run.js';
import { normalizeCircuit } from '../core/circuit.js';
import { withCableLinks } from '../core/circuit-cables.js';
import { partDef } from '../core/circuit-parts.js';
import { isNodePart } from '../core/bench-doc.js';
import { compile, elaborate } from '../core/compile.js';
import { readBench } from '../core/grade-bench-format.js';
import { netlistOf } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { GIC_BASE } from '../core/zynq-ps-gic.js';
import { normalizeRegmap, readRegmap } from '../core/regmap.js';
import { regmapHeader } from '../core/regmap-c.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { compilePs } from './zynq-ps-arm-lib.mjs';

const PS = psOfBoard('zybo-z7', '20'), US = 1e6, TRIP = irqTrip(50e6), IAR = GIC_BASE + 0x10C;
const MAP = normalizeRegmap({ name: 'cnt_regs', bus: 'axi', irq: 'tick', registers: [{ name: 'ack', addr: 0, width: 1, access: 'wo', strobe: true }, { name: 'count', addr: 4, width: 16, access: 'ro' }] });

// (each wait ends by the interrupt alone; the count the handler read then sent by the UART)
const WAITS = {
  'its memory polled': 'while (calls == seen) { }',
  'the UART\'s status polled': 'while (calls == seen) { (void)U(0x2C); }',
  'a delay counted': 'while (calls == seen) { for (volatile int i = 0; i < 300; i++) { } }',
  'asleep in a wfi': '__asm__ volatile ("cpsid i"); if (calls == seen) __asm__ volatile ("wfi"); __asm__ volatile ("cpsie i"); if (calls == seen) continue;',
};
const program = (wait) => compilePs(`#include "cnt_regs.h"
#define U(o) (*(volatile uint32_t *)(0xE0001000u + (o)))
static volatile uint32_t calls, count;
void cnt_regs_irq(void) { count = cnt_regs_read_count(); calls = calls + 1u; cnt_regs_write_ack(1); }
int main(void) {
  uint32_t seen = 0;
  U(0) = 0x28; U(4) = 0x20; U(0x18) = 124; U(0x34) = 6; U(0) = 0x14;
  cnt_regs_irq_enable();
  for (;;) {
    ${wait}
    seen = calls;
    U(0x30) = 'a' + count % 26u;
  }
}
`, { texts: { 'ps/cnt_regs.h': regmapHeader(MAP).code }, sources: ['ps/cnt_regs.h', 'ps/main.c'], irq: 'cnt_regs_irq' });

/** `elf` run to `end` in windows of `step` (ps), the line raised at each time of `raise`; lowered `TRIP` after an ack when
 *  `answered` (at the ack in a longer window, which cannot end there: the line is not looked at before), else held; stopped before each instruction at `stop`, a debugger's. When ICCIAR and the PL were accessed, the
 *  UART's bytes, the stops; every window's end: its state. */
function drive(elf, { pass, step, raise, answered, end, stop = null }) {
  const log = [], states = [], falls = [], stops = [];
  const pcs = [], pl = { read: (off, t) => { pcs.push(run.cpu.pc); log.push(['read', off, t]); return BigInt(log.length); }, write: (off, v, t) => { log.push(['write', off, Number(v), t]); if (!answered) return; if (step < TRIP) falls.push(t + TRIP); else run.gic.set(false); } };
  const run = new PsArm({ ps: PS, elf, pl, pass, irq: { trip: TRIP } }), iar = run.gic.read.bind(run.gic);
  run.gic.read = (addr, t) => { const v = iar(addr, t); if (addr === IAR) log.push(['ICCIAR', v, run.cpu.cycles]); return v; };
  let over = false;   // (the instruction stopped at last, now to be run)
  const each = stop === null ? null : (cpu) => { if (cpu.pc !== stop || over) { over = false; return false; } over = true; stops.push([cpu.pc, run.time]); return true; };
  const ups = [...raise];
  for (let t = 0; t < end;) {
    // (a window ends at the next change of the line, as the scheduler's)
    const to = Math.min(t + step, end, ups[0] ?? Infinity, falls[0] ?? Infinity);
    for (let n = -1; stops.length !== n;) { n = stops.length; run.runTo(to, each, each && (() => {})); }
    t = to;
    if (falls[0] <= t) { falls.shift(); run.interrupt(false); }
    if (ups[0] <= t) { ups.shift(); run.interrupt(true); }
    const { r, pc, cpsr, cycles, instructions } = run.cpu;
    states.push({ t, r: [...r], pc, cpsr, cycles, instructions });
  }
  assert.equal(run.error, null);
  return { log, bytes: run.model.uart.bytes, states, stops, pcs, passed: run.idle?.passed ?? 0, calls: log.filter((x) => x[0] === 'ICCIAR' && x[1] === 61).length };
}

// (inside a window, at its edge, 1 ps and one clock beside it, and one soon after the answer of the last)
const RAISE = [60.4 * US, 90 * US, 120 * US - 1, 150 * US + 1, 180 * US + 1500, 210 * US - 1500, 240.37 * US, 240.37 * US + 2 * TRIP];
const ANSWERED = { raise: RAISE, answered: true, end: 300 * US }, HELD = { raise: [60.4 * US], answered: false, end: 120 * US };

for (const [what, wait] of Object.entries(WAITS)) test(`#4692 #10589 ${what}: the interrupt at the same clocks with the waits passed and with every turn run, whatever the windows`, async () => {
  const elf = await program(wait);
  for (const [line, o] of [['answered', ANSWERED], ['held', HELD]]) {
    const ref = drive(elf, { ...o, step: US, pass: false });
    // (a call for each request; never answered: over and over, once its answer could be back)
    if (o.answered) assert.equal(ref.calls, RAISE.length); else assert.ok(ref.calls > 20 && ref.calls <= 60 * US / TRIP + 1, `${ref.calls} calls`);
    for (const step of [0.7 * US, US, 50 * US]) {
      const said = `${line}, windows of ${step / US} µs`, every = drive(elf, { ...o, step, pass: false }), passed = drive(elf, { ...o, step, pass: true });
      for (const [r, how] of [[every, 'every turn run'], [passed, 'the waits passed']]) {
        assert.deepEqual(r.log, ref.log, `${said}, ${how}: ICCIAR and the PL`);
        assert.deepEqual(r.bytes, ref.bytes, `${said}, ${how}: the bytes`);
      }
      assert.deepEqual(passed.states, every.states, `${said}: the windows' ends`);
      if (o.answered && what !== 'asleep in a wfi') assert.ok(passed.passed > 100, `${passed.passed} turns passed`);
    }
  }
});

test('#4692 a debugger stops in the handler in the middle of a window, at each call, and changes no time', async () => {
  const elf = await program(WAITS['its memory polled']), free = drive(elf, { ...HELD, step: US, pass: false }), [stop] = free.pcs;
  const r = drive(elf, { ...HELD, step: 50 * US, pass: true, stop });
  assert.deepEqual([r.stops.length, r.stops.every(([pc]) => pc === stop)], [free.pcs.length, true]);
  assert.ok(new Set(r.stops.map(([, t]) => Math.floor(t / (50 * US)))).size < r.stops.length / 4, 'many in one window');
  assert.deepEqual([r.log, r.bytes], [free.log, free.bytes]);
});

test('#4692 a controller with no trip (PsGic\'s default) runs to its end', async () => {
  const run = new PsArm({ ps: PS, elf: await program(WAITS['asleep in a wfi']), pl: { read: () => 0n, write: () => {} }, irq: {} });
  run.runTo(50 * US);
  assert.deepEqual([run.error, run.time >= 50 * US, run.time < 50 * US + 2000], [null, true, true]);
});

test('#4692 irq-zynq\'s bench: no window of its PS longer than half of the interrupt\'s trip', async () => {
  const at = (f) => fs.readFileSync(new URL(`../examples/irq-zynq/${f}`, import.meta.url), 'utf8'), bench = 'bench/bench.circ.json', text = at(bench);
  // (its cable to the terminal a link, as systemInputs makes it)
  const circuits = { bench: normalizeCircuit(JSON.parse(text)) }, system = withCableLinks(readBench(text, bench, new Map([[bench, text]])).system, circuits, { isBoard: (t) => isNodePart(partDef(t)) });
  const map = readRegmap(at('zybo/cnt_regs.regs.json')).regmap, d = elaborate(compile([{ path: 'counter.vhd', lang: 'vhdl', text: at('zybo/counter.vhd') }]), 'counter');
  const plan = systemPlan(system, { ports: { counter: d.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w })) }, psMaps: { zybo: map }, circuits });
  assert.deepEqual(plan.errors, []);
  const data = await compilePs(at('zybo/ps/main.c').replace('12500000u', '500u'), { texts: { 'ps/cnt_regs.h': at('zybo/ps/cnt_regs.h') }, sources: ['ps/cnt_regs.h', 'ps/main.c'], irq: 'cnt_regs_irq' });
  const r = systemFromInputs(system, { plan, netlists: { zybo: await netlistOf(d, { run: yosysNode }) }, firmware: { zybo_ps: { name: 'zybo.elf', data } } });
  assert.equal(r.error, undefined);
  const ps = engineOf(r.sim.nodes.get('zybo_ps')), { trip } = ps.run.gic, to = ps.advanceTo.bind(ps);
  let last = 0, longest = 0;
  ps.advanceTo = (t, ...a) => { longest = Math.max(longest, t - last); last = t; return to(t, ...a); };
  r.sim.run(8000 * US);
  const said = String.fromCharCode(...r.terminals.get('term').received.map((b) => b.byte));
  disposeSystem(r);
  assert.equal(trip, TRIP);
  assert.ok(last >= 8000 * US && longest > 0 && longest <= trip / 2, `a window of ${longest} ps, the trip ${trip}`);
  assert.match(said, /Zybo Z7\r\ncount: \d+\r\n/, 'its interrupt taken');
});
