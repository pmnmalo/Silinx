// Every node of the System examples saved, run and restored (#6189, core/bench-kinds.js, the node contract): each
// example built as Simulate Bench builds it (server/mcp-bench-sim.js systemRun: its FPGA modules synthesised, its
// firmware assembled or read, its circuits), every node through its kind; run to the middle of its simulation time,
// each node's state saved; run to its end; each node then restored on a new node of its own engine from the middle and
// given what the run gave it after (its inputs and controls, as the node kept them): its outputs' values and its
// terminal's bytes the same as the run's at the end. An ESP32's nodes and a Zynq PS's, its C interpreted, refuse, saying why; the kinds of
// the nodes each example has, one test per example.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { SYSTEM_EXAMPLES } from '../core/project-start.js';
import { ROOT } from './examples-lib.mjs';
import { AdapterNode, ContractNode, NodeEngine } from '../core/bench-contract.js';
import { nodeKindOf } from '../core/bench-kinds.js';
import { disposeSystem } from '../core/bench-run.js';
import { exampleSystem } from './example-system.mjs';
import { psRecord } from '../core/zynq-ps-compile.js';
import { compilePs } from './zynq-ps-arm-lib.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-system-kinds-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { systemRun } = await import('../server/mcp-bench-sim.js');

// irq-zynq's PS program compiled (the browser edition's clang), as Compile PS Program leaves it, a step of its counter every 2 ms
async function compiled(ex) {
  const dir = 'zybo/ps', read = f => fs.readFileSync(path.join(P.projectDir(ex), f), 'utf8'), at = f => path.join(P.projectDir(ex), 'build/nodes/zybo/ps', f);
  const src = read(`${dir}/main.c`).replace('write_period(12500000u)', 'write_period(100000u)'), sources = [`${dir}/cnt_regs.h`, `${dir}/main.c`], irq = 'cnt_regs_irq';
  await P.writeFile(ex, `${dir}/main.c`, src);
  fs.mkdirSync(at('out'), { recursive: true });
  fs.writeFileSync(at('out/zybo.elf'), await compilePs(src, { texts: { 'ps/cnt_regs.h': read(sources[0]) }, sources: ['ps/cnt_regs.h', 'ps/main.c'], irq }));
  fs.writeFileSync(at('built-from.json'), JSON.stringify(await psRecord({ sources, irq }, async f => read(f))));
}

// the node of the contract behind a scheduler's node (a NodeEngine's ContractNode, an AdapterNode itself)
const contractOf = a => (a instanceof NodeEngine ? a.node : a);

// a new node of `c`'s engine restored to `mid` (its state then), given what `c` was given after it, run to `end`
function again(c, mid, end) {
  if (c instanceof AdapterNode) {
    const b = new AdapterNode({ make: c.make, ports: c.ports, fidelity: c.fidelity });
    for (const fn of c.setups) b.setup(fn);
    b.restore(mid);
    for (const e of end.log.slice(mid.log.length)) {
      if (e.t > b.now) b.advanceTo(e.t);
      if (e.call) b.control(e.call, ...e.args); else b.setPin(e.pin, e.value);
    }
    if (end.t > b.now) b.advanceTo(end.t);
    return b;
  }
  const b = new ContractNode({ make: c.make, ports: c.ports, lookahead: c.lookahead, fidelity: c.fidelity });
  b.restore(mid);
  b.run(end.t, end.events.slice(mid.events.length));
  return b;
}

// the kinds of the nodes of each example (the run's own: a Zynq's PS, a board's USB terminal)
const KINDS = {
  // (the examples on a bench, #6328: its circuit node, the run leaving out a bench of boards alone)
  'uart-avr': ['fpga', 'mcu:avr', 'circuit'], 'spi-avr': ['fpga', 'mcu:avr', 'circuit'], 'i2c-avr': ['fpga', 'mcu:avr', 'circuit'], 'regs-avr': ['fpga', 'mcu:avr', 'circuit'],
  'uart-fpga-pic24': ['fpga', 'mcu:pic24', 'circuit'], 'adc-pmod': ['fpga', 'circuit'], 'adc-xadc': ['fpga', 'circuit'], 'uart-fpga-pico': ['fpga', 'mcu:rp2040', 'circuit'],
  'uart-fpga-esp32': ['fpga', 'mcu:esp32', 'circuit'], 'uart-fpga-microbit': ['fpga', 'mcu:nrf52', 'circuit'], 'uart-zynq': ['fpga', 'terminal', 'circuit'], 'gpio-zynq': ['fpga', 'circuit'], 'regs-zynq': ['fpga', 'terminal', 'circuit'], 'irq-zynq': ['fpga', 'terminal', 'circuit'], 'crc-zynq': ['fpga', 'terminal', 'circuit'], 'uart-two-fpga': ['fpga', 'circuit'],   // (two FPGAs sharing Library modules, #7431)   // (migrated onto a bench of their own, #6477)
};

for (const ex of SYSTEM_EXAMPLES) {
  test(`#6189 ${ex}: every node saved mid-run and restored, the same at the end as the run`, { timeout: 600000 }, async () => {
    await P.createProject({ name: ex, template: ex });
    const file = exampleSystem(ex).file;   // (its bench, #6477)
    if (ex === 'irq-zynq') await compiled(ex);
    const r = await systemRun(ex, file);
    assert.equal(r.ready.error, undefined);
    const { sim } = r.ready;
    try {
      assert.deepEqual([...new Set(r.sys.nodes.map(n => nodeKindOf(n).id))].sort(), [...KINDS[ex]].sort());
      const end = Math.min(r.ms, 20) * 1e9, half = Math.round(end / 2);
      await sim.runAsync(half);
      const saved = new Map(), refused = [];
      for (const [id, a] of sim.nodes) {
        const c = contractOf(a);
        if (c.refusal) { assert.throws(() => c.save(), { message: c.refusal }); refused.push(id); continue; }
        saved.set(id, c.save());
      }
      await sim.runAsync(end);
      for (const [id, mid] of saved) {
        const c = contractOf(sim.nodes.get(id)), b = again(c, mid, c.save());
        for (const p of c.ports.filter(q => q.dir !== 'in')) assert.deepEqual(b.value(p.name), c.value(p.name), `${ex} ${id}.${p.name}`);
        if (c.engine.received) assert.deepEqual(b.engine.received, c.engine.received, `${ex} ${id}: its terminal's bytes`);
      }
      const ps = r.sys.nodes.filter(n => n.ps && n.psEngine !== 'arm').map(n => `${n.id}_ps`), esp = r.sys.nodes.filter(n => ['mcu:esp32', 'mcu:nrf52'].includes(nodeKindOf(n).id)).map(n => n.id);   // (the micro:bit's the ESP32's engine, #6646)
      assert.deepEqual(refused.sort(), [...ps, ...esp].sort(), 'the refusals: the engines in Workers of their own');
      assert.ok(saved.size >= 1);
    } finally { disposeSystem(r.ready); }
  });
}
