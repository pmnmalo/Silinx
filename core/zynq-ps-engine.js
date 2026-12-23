// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq PS's program in a Worker (#4689, part 5b of #4688): its bare-metal C run by the C interpreter on the PS's model
// (core/zynq-ps-sim.js), in lockstep with the System's scheduler through the shared buffer of core/esp32-link.js, as an
// ESP32's MicroPython is (core/esp32-engine.js). The interpreter cannot stop between two steps and go on later, so it
// runs in a Worker of its own and waits there (Atomics) each time its time reaches its target, which the node sets ahead of
// the scheduler's time (#10198): what the program did up to then (its UART's bytes, its GPIO's changes, its writes of the
// PL's registers) handed over in the pieces its checks of the time make (`segs`, each with the check before it, `since`, so
// that the node takes each in its own window), the next target awaited. A read of the PL's registers hands over too, at its
// time, and waits for its value (the node's, from the PL's simulation, once the scheduler is there: { value }, part 5c), and so
// does a read of GPIO bank 2's or 3's inputs over EMIO (`emio`: the bank, #9245). Its first command holds the program and the PS ({ program: { source, file },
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
// (what a hand-over holds at most, about: a program that drives its pins all the time does not fill the mailbox)
const MANY = 4000;

/** The engine on the shared buffer `sab`; `ready()` once it waits for its first command. */
export function runZynqPsEngine({ sab, ready = () => {} }) {
  const box = mailbox(sab);
  let m = null, vt = 0, target = 0, need = 0, sent = { bytes: 0, gpio: 0, emio: 0 }, end = null, writes = [], baud = null;
  let segs = [], many = 0, since = -1;   // (since: the time last checked; -1: none yet; need: the scheduler's time, which each answer reaches)
  // what the program did since the last piece, a piece of its own (none when it did nothing)
  const cut = () => {
    const now = m ? m.baud() : null, done = m ? { bytes: m.uart.bytes, gpio: m.gpio, emio: m.emio } : { bytes: [], gpio: [], emio: [] };
    if (done.bytes.length > sent.bytes || done.gpio.length > sent.gpio || done.emio.length > sent.emio || writes.length || end || now !== baud) {
      const seg = { since, vt, bytes: done.bytes.slice(sent.bytes), gpio: done.gpio.slice(sent.gpio), emio: done.emio.slice(sent.emio), writes, baud: now, end };
      many += seg.bytes.length + seg.gpio.length + seg.emio.length + writes.length + 1;
      segs.push(seg);
      sent = { bytes: done.bytes.length, gpio: done.gpio.length, emio: done.emio.length };
      baud = now;
      end = null;
      writes = [];
    }
  };
  const pause = (read = null) => {
    const out = { segs, ...(read && { read: { ...read, since } }) };
    segs = [];
    many = 0;
    const cmd = box.handOver({ vt, out });
    target = box.target();
    need = cmd.need;
    return cmd;
  };
  // (the PL's registers the node's: a write handed over with the next answer, a read now, its value awaited)
  const pl = {
    write: (off, value, t) => { writes.push({ off, value: Number(value), t }); },
    read: (off, t) => { vt = t; cut(); return BigInt(pause({ off, t }).value ?? 0); },
  };
  const emio = { read: (bank, t) => { vt = t; cut(); return Number(pause({ emio: bank, t }).value ?? 0); } };
  ready();
  const first = pause();
  try {
    m = psModel(first.ps, { pl: first.pl ? pl : null, emio: first.emio ? emio : null });
    const clock = { every: STEPS, fn: (steps) => {
      vt = Math.round(steps * m.cyclePs);
      cut();
      since = vt;
      while (vt >= target || (many >= MANY && vt >= need)) pause();
    } };
    const r = simulateC(String(first.program?.source ?? ''), { file: first.program?.file ?? 'main.c', program: true, mmio: m, clock, maxSteps: Infinity });
    vt = Math.max(vt, Math.round(r.steps * m.cyclePs));
    const error = m.error?.message ?? (r.error ? `${r.error.line ? `line ${r.error.line}: ` : ''}${r.error.message}` : r.ok ? null : r.diagnostics.filter((d) => d.severity === 'error').map((d) => `line ${d.line}: ${d.message}`).join('; '));
    end = error ? { error } : { exit: r.stopped ? null : r.exitCode };
  } catch (e) {
    if (!(e instanceof Stop)) end = { error: e.message };
  }
  cut();
  for (;;) { vt = Math.max(vt, target); pause(); }
}
