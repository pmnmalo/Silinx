// The link between the scheduler and a node's Worker (core/esp32-link.js: a MicroPython board's, a Zynq PS's): each command
// taken once and its answer read whole, also when the scheduler's wake-up of a command comes after the Worker answered it
// (#9525: the scheduler's thread held up between a command's number and its wake-up); an answer that comes just as the
// scheduler looks for it read at once, not after its time limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { esp32Buffer, hostLink } from '../core/esp32-link.js';

// an engine that answers each command it takes with its input and how many it has taken; with a `gate` (an Int32Array's
// buffer), each answer held until the gate is opened that many times
const ENGINE = `
  const { workerData } = require('node:worker_threads');
  import(workerData.url).then(({ mailbox }) => {
    const box = mailbox(workerData.sab);
    const gate = workerData.gate && new Int32Array(workerData.gate);
    let cmd = box.handOver({ vt: 0, out: [] });
    for (let taken = 1; ; taken++) {
      for (let open; gate && (open = Atomics.load(gate, 0)) < taken;) Atomics.wait(gate, 0, open);
      cmd = box.handOver({ vt: box.target(), out: [{ input: cmd.inputs[0], taken }] });
    }
  });`;

for (const late of [false, true]) test(`#9525 the link's commands, ${late ? 'each wake-up coming again after the answer' : 'as they come'}: each taken once, its own answer read`, async () => {
  const sab = esp32Buffer(), seq = new Int32Array(sab, 0, 2), { notify } = Atomics;
  const w = new Worker(ENGINE, { eval: true, workerData: { sab, url: new URL('../core/esp32-link.js', import.meta.url).href } });
  let woken = 0;
  // the wake-up late: made once the Worker has answered and waits again (it is woken: 1), what it does then given time
  if (late) Atomics.notify = (a, i, ...r) => {
    const n = notify(a, i, ...r);
    if (a.buffer !== sab || i !== 0) return n;
    const end = Date.now() + 10_000, cmd = Atomics.load(a, 0);
    while (Atomics.load(a, 1) !== cmd && Date.now() < end);
    while (notify(a, 0) !== 1) if (Date.now() > end) return n;
    woken++;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    return n;
  };
  try {
    const link = hostLink(sab), got = [];
    for (let k = 1; k <= 4; k++) got.push(link.command(k * 10, { inputs: [`c${k}`] }));
    assert.deepEqual(got, [1, 2, 3, 4].map((k) => ({ vt: k * 10, out: [{ input: `c${k}`, taken: k }] })));
    assert.equal(woken, late ? 4 : 0, 'each wake-up late');
    assert.equal(Atomics.load(seq, 1), 4);
  } finally { Atomics.notify = notify; await w.terminate(); }
});

test('#9525 the link\'s answers, each coming as the scheduler looks for it: read at once, no wait left to its limit', async () => {
  const sab = esp32Buffer(), gate = new Int32Array(new SharedArrayBuffer(4)), { load, wait } = Atomics;
  const w = new Worker(ENGINE, { eval: true, workerData: { sab, gate: gate.buffer, url: new URL('../core/esp32-link.js', import.meta.url).href } });
  const pause = (ms) => wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms), waits = [];
  let between = 0;
  // the scheduler's look finds no answer yet (held until it looked, however fast the Worker is); before it does anything
  // else, the answer comes and its wake-up goes by
  Atomics.load = (a, i) => {
    const seen = load(a, i);
    if (a.buffer !== sab || i !== 1 || seen === load(a, 0)) return seen;
    Atomics.add(gate, 0, 1);
    Atomics.notify(gate, 0);
    const end = Date.now() + 10_000;
    while (load(a, 1) !== load(a, 0) && Date.now() < end) pause(1);
    pause(50);
    between++;
    return seen;
  };
  Atomics.wait = (a, ...r) => { const how = wait(a, ...r); if (a.buffer === sab) waits.push(how); return how; };
  try {
    const link = hostLink(sab, { limit: 2000 });
    for (let k = 1; k <= 3; k++) assert.deepEqual(link.command(k * 10, { inputs: [`c${k}`] }), { vt: k * 10, out: [{ input: `c${k}`, taken: k }] });
    assert.deepEqual([between, waits], [3, ['not-equal', 'not-equal', 'not-equal']]);
  } finally { Object.assign(Atomics, { load, wait }); await w.terminate(); }
});
