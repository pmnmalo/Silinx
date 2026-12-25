// A Zynq PS's interrupt controller in the simulation (#4692, core/zynq-ps-gic.js): the shared interrupt 61 alone, its registers
// UG585's. What each of them must hold for the CPU to be asked; acknowledged, ended, spurious; a level and an edge; a
// write of the PL and its answer's time; what it has not refused. Its wire in a System's plan (core/bench-ps-pl.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GIC_BASE, PsGic } from '../core/zynq-ps-gic.js';
import { IRQ_PIN, irqTrip, psPlPlan } from '../core/bench-ps-pl.js';
import { normalizeRegmap } from '../core/regmap.js';

const A = { cicr: 0x100, pmr: 0x104, iar: 0x10C, eoir: 0x110, dcr: 0x1000, iser1: 0x1104, icer1: 0x1184, iptr15: 0x183C, icfr3: 0x1C0C };
const B29 = 0x20000000;
// (as the map's header's _irq_enable sets it, core/regmap-c.js; `but`: a register's value in place of its own)
const ON = { icfr3: 0x55555555, iptr15: 0x100, iser1: B29, pmr: 0xff, cicr: 1, dcr: 1 };
const gic = (but = {}, trip = 0) => {
  const g = new PsGic({ trip });
  for (const [r, v] of Object.entries({ ...ON, ...but })) assert.equal(g.write(GIC_BASE + A[r], v), true, r);
  return g;
};
const read = (g, r, t = 0) => g.read(GIC_BASE + A[r], t);

test('#4692 the CPU is asked only with every register set; at a reset, none', () => {
  const at = (but) => { const g = gic(but); g.set(true); return g.asks(0); };
  assert.equal(at({}), true);
  for (const [r, v] of [['iptr15', 0], ['iptr15', 0x200], ['iser1', 0], ['pmr', 0], ['cicr', 0], ['dcr', 0]]) assert.equal(at({ [r]: v }), false, `${r} ${v}`);
  const g = new PsGic();
  g.set(true);
  assert.deepEqual([g.asks(0), read(g, 'iar'), read(g, 'icfr3'), read(g, 'pmr'), read(g, 'iser1')], [false, 1023, 0x55555555, 0, 0]);
});

test('#4692 acknowledged once, asked again after its end while the line is high; spurious with none; an edge asked once', () => {
  const g = gic();
  assert.equal(read(g, 'iar'), 1023);
  g.set(true);
  assert.deepEqual([read(g, 'iar'), g.asks(0), read(g, 'iar')], [61, false, 1023]);
  g.write(GIC_BASE + A.eoir, 1023);
  assert.equal(g.asks(0), false, 'another\'s end ends nothing');
  g.write(GIC_BASE + A.eoir, 61);
  assert.equal(g.asks(0), true);
  g.set(false);
  assert.equal(g.asks(0), false);
  g.set(true);
  g.write(GIC_BASE + A.icer1, B29);
  assert.deepEqual([g.asks(0), read(g, 'iser1')], [false, 0]);
  const e = gic({ icfr3: 0x5D555555 });
  e.set(true);
  assert.equal(read(e, 'iar'), 61);
  e.write(GIC_BASE + A.eoir, 61);
  assert.equal(e.asks(0), false, 'an edge, taken');
  e.set(false); e.set(true); e.set(false);
  assert.equal(e.asks(0), true, 'an edge, its line low again');
});

test('#4692 after a write of the PL made in the handler, or with the interrupts off, the line is looked at once its answer can be back; any other write waits for nothing', () => {
  const g = gic({}, 100);
  g.set(true);
  g.wrote(5, false);
  assert.equal(g.asks(5), true);
  read(g, 'iar', 5);
  g.wrote(10, false);
  g.write(GIC_BASE + A.eoir, 61);
  assert.deepEqual([g.asks(109), g.asks(110)], [false, true]);
  g.wrote(200, true);
  assert.deepEqual([g.asks(299), g.asks(300)], [false, true]);
  assert.equal(irqTrip(50e6), 2 * 1e6 + 40000);
});

test('#4692 what it has not is refused: another register, another interrupt turned on, a FIQ', () => {
  const g = gic();
  assert.deepEqual([g.read(GIC_BASE + 0x1C08, 0), g.write(GIC_BASE + 0x1C08, 0), g.write(GIC_BASE + A.iser1, 1), g.write(GIC_BASE + A.cicr, 9)], [null, false, false, false]);
  g.set(true);
  assert.equal(g.asks(0), true, 'nothing of it written');
});

test('#4692 the interrupt\'s wire: from the module\'s output to the PS node, kept with the module\'s pins read; none without it', () => {
  const ports = [['clk', 'in', 1], ['ack', 'in', 1], ['ack_wr', 'in', 1], ['tick', 'out', 1]].map(([name, dir, width]) => ({ name, dir, width }));
  const map = (more) => normalizeRegmap({ name: 'cnt_regs', bus: 'axi', ...more, registers: [{ name: 'ack', addr: 0, width: 1, access: 'wo', strobe: true }] });
  const node = { id: 'zybo', kind: 'fpga', board: 'zybo-z7', variant: '20', module: 'ticker', ps: 'zybo/ps/main.c' };
  const r = psPlPlan(node, map({ irq: 'tick' }), ports, 'zybo_ps'), none = psPlPlan(node, map({}), ports, 'zybo_ps');
  assert.deepEqual([r.errors, r.irq, r.reads, r.wires.at(-1)], [[], true, ['tick'], { name: 'zybo_irq_f2p', link: 'zybo.regs', kind: 'wire', from: 'zybo.tick', to: `zybo_ps.${IRQ_PIN}` }]);
  assert.deepEqual([none.errors, none.irq, none.reads, none.wires], [[], false, [], r.wires.slice(0, -1)]);
});
