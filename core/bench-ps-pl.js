// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq node's PS–PL registers in a System's run (#4689, part 5c of #4688): the node's register map (its psMap,
// core/zynq-ps-map.js) between its PS (core/bench-sim-zynq.js, `<id>_ps`) and its PL's module, transaction by
// transaction, as the PL's top wires them (core/zynq-pl-top.js plTopWiring): the PS node holds the map's AXI4-Lite slave's
// registers, each written register's bits a wire to the module's input of its name (a strobe's <name>_wr too), each ro
// register's bits a wire from the module's output back to the PS node. The module's clk is FCLK_CLK0, as the top gives it.
// The plan's part (core/bench-build.js systemPlan). And a function of the PS's program in the PL (#9246): its registers and
// its hardware in the PS node itself (PlFunction, below). Isomorphic ES module, no DOM.
//
// A map's interrupt (#4692) is a wire of its own, from the module's output to the PS node's IRQ_PIN.
//
//   const r = psPlPlan(n, map, ports, psId)
//   r -> { wires: [{ name, link, kind, from, to }], reads: [module's output pins], fclkHz, regs, irq, errors }
import { lookahead } from './bench-links.js';
import { plTopWiring } from './zynq-pl-top.js';
import { fnErrors, unfinished } from './zynq-pl-slaves.js';
import { ps7Init } from './zynq-ps7.js';
import { nodePs } from './zynq-ps-clocks.js';
import { psAloneName } from './project-devices.js';

/** A register's signal's pins (the slave's port, or a module's): its name alone at 1 bit, name[i] each bit else. */
export const sigPins = (name, width) => (width === 1 ? [name] : Array.from({ length: width }, (_, i) => `${name}[${i}]`));

/** The PS node's input of its map's interrupt. */
export const IRQ_PIN = 'IRQ_F2P[0]';
/** The time from a write of the program's to the interrupt's level that answers it (ps): the write's wire there and the interrupt's back, each of a
 *  wire's fixed latency (core/bench-links.js), and two clocks of the module at `fclkHz`. */
export const irqTrip = (fclkHz) => 2 * lookahead() + Math.round(2e12 / fclkHz);

/** The wires of FPGA node `n`'s map `map` (null: none; its module's ports `ports`) between its PS node `psId` and its module;
 *  `fn` its program's function in the PL (core/zynq-pl-fn.js), checked beside them. */
export function psPlPlan(n, map, ports, psId, fn = null) {
  const module = n.module ? { name: n.module, ports } : { name: psAloneName(n), ports: [], none: true };   // (no module: its function alone, #9657)
  const w = plTopWiring(module, map, n.pins ?? {});
  const errors = [...w.errors, ...(fn ? fnErrors(fn, module, map) : [])].map((e) => `${n.id}: ${e}`);
  const wires = [], reads = [];
  const widthOf = (sig) => (map.registers.find((r) => r.name === sig)?.width ?? 1);
  for (const [sig, port] of w.slave) {
    const reg = map.registers.find((r) => r.name === sig), out = reg?.access === 'ro';
    const ps = sigPins(sig, widthOf(sig)), pl = sigPins(port, widthOf(sig));
    ps.forEach((p, i) => {
      const [from, to] = out ? [`${n.id}.${pl[i]}`, `${psId}.${p}`] : [`${psId}.${p}`, `${n.id}.${pl[i]}`];
      wires.push({ name: `${n.id}_regs_${p.replace(/\[(\d+)\]$/, '_$1')}`, link: `${n.id}.regs`, kind: 'wire', from, to });
      if (out) reads.push(pl[i]);
    });
  }
  if (w.irq) {
    wires.push({ name: `${n.id}_irq_f2p`, link: `${n.id}.regs`, kind: 'wire', from: `${n.id}.${w.irq}`, to: `${psId}.${IRQ_PIN}` });
    reads.push(w.irq);
  }
  const fclkHz = w.fclk || fn ? ps7Init(nodePs(n)).clocks.fclk0 : null;
  return { wires, reads, fclk: w.fclk, fclkHz, regs: map?.registers ?? [], irq: !!w.irq, errors };
}

/** The registers of a function in the PL (Silinx HLS's s_axilite: ap_start and ap_done at 0, ap_return, the arguments) and
 *  its hardware, `node`: the module of core/zynq-pl-fn.js's runHdl in the compiled engine, cycle by cycle at FCLK0. A write or
 *  a read of the program's (`off` in its window, `t` its time, in ps) is answered at once, the hardware run up to t: the
 *  transfers on AXI take no time. ap_done and ap_ready are cleared by the read, as the slave's (core/c-axi-lite.js). */
export class PlFunction {
  constructor({ name, base, regs }, node) {
    Object.assign(this, { name, base, node, words: new Map(), seen: { fin: 0, rdy: 0 }, last: [], longest: 0 });
    for (const r of regs) for (let k = 0; k < r.words; k++) this.words.set(r.off + 4 * k, { port: r.ret ? 'ret' : `r${r.off}`, out: !!r.ret, at: 32 * k, w: Math.min(32, r.w - 32 * k), value: 0 });
  }

  run(t) { this.node.advanceTo(Math.max(t, this.node.now)); }

  /** Whether it has a register at `off`. */
  has(off) { return off === 0 || this.words.has(off); }

  write(off, value, t) {
    this.run(t);
    const x = this.words.get(off), v = Number(value);
    if (off === 0) {
      if (!(v & 1)) return;
      // (ap_start set at the clock's next edge)
      this.last = [{ op: 'write', off: this.base - 0x40000000, value, t }];
      this.node.setPin('start', 1);
      this.run((Math.floor(this.node.now / this.node.period) + 1) * this.node.period);
      this.node.setPin('start', 0);
    } else if (x && !x.out) {
      x.value = v;
      for (let i = 0; i < x.w; i++) this.node.setPin(`${x.port}[${x.at + i}]`, Math.floor(v / 2 ** i) % 2);
    }
  }

  read(off, t) {
    this.run(t);
    const x = this.words.get(off);
    if (off !== 0) {
      if (!x?.out) return x?.value ?? 0;
      let v = 0;
      for (let i = 0; i < x.w; i++) v += this.node.value(`${x.port}[${x.at + i}]`) * 2 ** i;
      return v;
    }
    const flag = (k) => { const v = this.node.value(k), is = v !== this.seen[k]; this.seen[k] = v; return is ? 1 : 0; };
    const value = this.node.value('st') | (flag('fin') << 1) | (this.node.value('idle') << 2) | (flag('rdy') << 3);
    if (value & 2 && this.last[0]) this.longest = Math.max(this.longest, t - this.last[0].t);
    this.last = [this.last[0], { op: 'read', off: this.base - 0x40000000, value, t }].filter(Boolean);
    return value;
  }

  /** The message of a call still waited for, or null: no call, or one that has not waited more than a finished one did (a
   *  program that calls it over and over, its run ended in a call). */
  waitedFor() { return this.last.length === 2 && this.last[1].t - this.last[0].t <= this.longest ? null : unfinished(this.last, { name: this.name, base: this.base }); }
}
