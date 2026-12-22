// silinx-riscv - the ESP32-C3's own registers (#9232), of its Technical Reference Manual (version 1.4), section 1.4: the
// performance counter (mpcer, the events counted; mpcmr, its enable and its saturation; mpccr, its count), the CPU's
// GPIO (cpu_gpio_oen, _in, _out: a part joins them to its pins), the physical memory protection and the triggers. The
// last two keep what is written and do nothing: said once when a program sets one. The debug registers (dcsr, dpc,
// dscratch0, dscratch1) are Debug Mode's, which a program is never in: an access to one is an illegal instruction.
import { EV_LOAD, EV_STORE, EV_JUMP, EV_BRANCH, EV_TAKEN } from './exec.js';

// mpcer's bits
const CYCLE = 1, INST = 2, LOAD = 1 << 5, STORE = 1 << 6, JUMP = 1 << 7, BRANCH = 1 << 8, TAKEN = 1 << 9, COMPRESSED = 1 << 10;
const NOT_COUNTED = (1 << 2) | (1 << 3) | (1 << 4);   // LD_HAZARD, JMP_HAZARD, IDLE
const COUNT_EN = 1, COUNT_SAT = 2;

/** The performance counter: count(cycles, event, compressed) after each instruction, while `on`. */
class PerfCounter {
  constructor(cpu) { this.cpu = cpu; this.reset(); }

  reset() { this.events = 0; this.mode = COUNT_EN | COUNT_SAT; this.value = 0; this.on = false; }

  update() { this.on = (this.mode & COUNT_EN) !== 0 && this.events !== 0; }

  /** Several events of one instruction count once (mpcer's note). */
  count(cycles, event, compressed) {
    const e = this.events;
    const n = e & CYCLE ? cycles
      : (e & INST) || (e & LOAD && event & EV_LOAD) || (e & STORE && event & EV_STORE) || (e & JUMP && event & EV_JUMP)
        || (e & BRANCH && event & EV_BRANCH) || (e & TAKEN && event & EV_TAKEN) || (e & COMPRESSED && compressed) ? 1 : 0;
    const v = this.value + n;
    this.value = v <= 0xffffffff ? v : this.mode & COUNT_SAT ? 0xffffffff : v % 2 ** 32;
  }
}

export function Esp32c3Csrs(csrs, cpu) {
  const perf = cpu.perf = new PerfCounter(cpu);
  csrs.define(0x7e0, 'mpcer', () => perf.events, (v) => {
    perf.events = v & 0x7ff;
    perf.update();
    if (v & NOT_COUNTED) cpu.say('mpcer: the load hazards, the jump hazards and the idle cycles are not modelled: not counted', 'mpcer');
  });
  csrs.define(0x7e1, 'mpcmr', () => perf.mode, (v) => { perf.mode = v & 3; perf.update(); });
  csrs.define(0x7e2, 'mpccr', () => perf.value | 0, (v) => { perf.value = v >>> 0; });

  csrs.store(0x803, 'cpu_gpio_oen', { mask: 0xff });
  csrs.define(0x804, 'cpu_gpio_in', () => 0);
  csrs.store(0x805, 'cpu_gpio_out', { mask: 0xff });

  const inert = (n, name, what) => {
    csrs.store(n, name);
    const c = csrs.table.get(n), set = c.set;
    c.set = (v) => { set(v); if (v) cpu.say(`${name}: ${what} not modelled: it has no effect`, what); };
  };
  for (let i = 0; i < 4; i++) inert(0x3a0 + i, `pmpcfg${i}`, 'the physical memory protection is');
  for (let i = 0; i < 16; i++) csrs.store(0x3b0 + i, `pmpaddr${i}`);
  csrs.store(0x7a0, 'tselect', { mask: 7 });
  inert(0x7a1, 'tdata1', 'the triggers are');
  csrs.store(0x7a2, 'tdata2');
  csrs.store(0x7a5, 'tcontrol');
}
