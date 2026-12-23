// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The compiled program of a Zynq's PS (#4690) never runs ahead of its bench, as its C does (#10198): on #10198's random programs,
// beside its stub of the PL and its Arduino whose interrupt answers them, with and without a breakpoint in its routine, the run
// is, every pin's changes and times, the terminal's bytes, the messages, the stops, the one of a reference that hands over
// after each instruction, whatever ZynqPsNode.ahead is; and no instruction that starts at a window's end or after has run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loopBench, randomProgram } from './zynq-run-ahead-lib.mjs';
import { compilePs } from './zynq-ps-arm-lib.mjs';
import { ZynqPsArmNode } from '../core/bench-sim-zynq-arm.js';
import { ZynqPsNode } from '../core/bench-sim-zynq.js';
import { psOfBoard } from '../core/zynq-ps.js';

// the reference: a window run one instruction at a time, what each did given to the pins at once
class EachInstruction extends ZynqPsArmNode {
  engineTo(t) {
    const cyc = this.run.model.cyclePs;
    while (!this.run.error && this.run.cpu.cycles * cyc < t) {
      const at = this.run.cpu.cycles;
      this.run.runTo((at + 0.5) * cyc);
      if (!this.run.error) assert.equal(this.run.cpu.cycles, at + 1, 'one instruction');
      this.engineAt = this.run.time;
      for (const x of this.run.messages()) this.log.push({ kind: 'warning', time: x.time, text: `its program: ${x.text}` });
      this.take(t, this.run.error ? { error: this.run.error } : null);
    }
    return null;
  }
}
const changes = (r) => Object.values(r.levels).reduce((n, l) => n + l.length / 3 - 1, 0);

test('#4690 random programs, a bench whose interrupt answers them, with a breakpoint in its routine: the run of each instruction handed over, whatever the C\'s run ahead', { timeout: 300000 }, async () => {
  const seen = { stops: 0, error: 0, warning: 0, changes: 0, received: 0 };
  for (let seed = 1; seed <= 12; seed++) {
    // (what the compiler would say: a function a program leaves unused, an end with no return)
    const src = randomProgram(seed).replace(/static void/g, 'static __attribute__((unused)) void').replace('R(0xF8000000u) = 1;', '$& return 0;'), elf = await compilePs(src), o = { name: 'out/zybo.elf' };
    for (const breaks of [false, true]) {
      const one = await loopBench(elf, 3e9, { ...o, breaks, make: (q) => new EachInstruction(q) });
      for (const ahead of [0, undefined]) assert.deepEqual(await loopBench(elf, 3e9, { ...o, breaks, ahead, make: (q) => new ZynqPsArmNode(q) }), one, `seed ${seed}, ahead ${ahead ?? 'as it is'}${breaks ? ', a breakpoint' : ''}\n${src}`);
      seen.stops += one.stops.length;
      seen.changes += changes(one);
      seen.received += one.received.length;
      for (const m of one.log) seen[m.kind]++;
    }
  }
  // (the programs do what is to be proved)
  for (const [k, n] of Object.entries(seen)) assert.ok(n > 0, k);
});

test('#4690 a window runs the instructions that start in it, none after its end', async () => {
  const node = new ZynqPsArmNode({ id: 'ps', ps: psOfBoard('zybo-z7', '20'), program: { name: 'a.elf', data: await compilePs('int main(void) { for (;;) { } }\n') } });
  const cyc = node.run.model.cyclePs;
  assert.ok(ZynqPsNode.ahead > 1e6);
  for (const t of [1, cyc, cyc + 1, 7.3e4, 1e6, 1e6 + 1]) {
    node.advanceTo(t);
    assert.equal(node.run.cpu.cycles, Math.ceil(t / cyc), `${t} ps`);
  }
});
