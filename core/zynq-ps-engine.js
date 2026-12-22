// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq PS's program in a Worker (#4689, part 5b of #4688): its bare-metal C run by the C interpreter on the PS's model
// (core/zynq-ps-sim.js), in lockstep with the System's scheduler through the shared buffer of core/esp32-link.js, as an
// ESP32's MicroPython is (core/esp32-engine.js). The interpreter cannot stop between two steps and go on later, so it
// runs in a Worker of its own and waits there (Atomics) each time its time reaches the scheduler's target: what the
// program did up to then (its UART's bytes, its GPIO's changes, its writes of the PL's registers) handed over, the next
// target awaited. A read of the PL's registers hands over too, at its time, and waits for its value (the node's, from
// the PL's simulation: { value }, part 5c), and so does a read of GPIO bank 2's or 3's inputs over EMIO (`emio`: the bank,
// #9245). Its first command holds the program and the PS ({ program: { source, file },
// ps, pl: the node simulates the PL's registers }); once the program returned or stopped, each command is answered at
// once. The Workers: web/js/zynq-ps-worker.js (a page's), server/zynq-ps-worker.js (Node's).
//
//   runZynqPsEngine({ sab, ready })   (the Worker's side; the node's: core/bench-sim-zynq.js)
//
// Isomorphic ES module, no DOM.
import { mailbox } from './esp32-link.js';
import { simulateC, Stop } from './c-interp.js';
import { psModel } from './zynq-ps-sim.js';

// (the target checked every STEPS steps of the interpreter: a 150 ns grain at 666.7 MHz)
const STEPS = 100;

/** The engine on the shared buffer `sab`; `ready()` once it waits for its first command. */
export function runZynqPsEngine({ sab, ready = () => {} }) {
  const box = mailbox(sab);
  let m = null, vt = 0, target = 0, sent = { bytes: 0, gpio: 0, emio: 0 }, end = null, writes = [];
  const answer = (extra = {}) => {
    const out = { bytes: m ? m.uart.bytes.slice(sent.bytes) : [], gpio: m ? m.gpio.slice(sent.gpio) : [], emio: m ? m.emio.slice(sent.emio) : [], writes, baud: m ? m.baud() : null, end, ...extra };
    if (m) sent = { bytes: m.uart.bytes.length, gpio: m.gpio.length, emio: m.emio.length };
    end = null;
    writes = [];
    return { vt, out };
  };
  const pause = (extra) => { const cmd = box.handOver(answer(extra)); target = box.target(); return cmd; };
  // (the PL's registers the node's: a write handed over with the next answer, a read now, its value awaited)
  const pl = {
    write: (off, value, t) => { writes.push({ off, value: Number(value), t }); },
    read: (off, t) => { vt = t; return BigInt(pause({ read: { off, t } }).value ?? 0); },
  };
  const emio = { read: (bank, t) => { vt = t; return Number(pause({ read: { emio: bank, t } }).value ?? 0); } };
  ready();
  const first = pause();
  try {
    m = psModel(first.ps, { pl: first.pl ? pl : null, emio: first.emio ? emio : null });
    const clock = { every: STEPS, fn: (steps) => { vt = Math.round(steps * m.cyclePs); while (vt >= target) pause(); } };
    const r = simulateC(String(first.program?.source ?? ''), { file: first.program?.file ?? 'main.c', program: true, mmio: m, clock, maxSteps: Infinity });
    vt = Math.max(vt, Math.round(r.steps * m.cyclePs));
    const error = m.error?.message ?? (r.error ? `${r.error.line ? `line ${r.error.line}: ` : ''}${r.error.message}` : r.ok ? null : r.diagnostics.filter((d) => d.severity === 'error').map((d) => `line ${d.line}: ${d.message}`).join('; '));
    end = error ? { error } : { exit: r.stopped ? null : r.exitCode };
  } catch (e) {
    if (!(e instanceof Stop)) end = { error: e.message };
  }
  for (;;) { vt = Math.max(vt, target); pause(); }
}
