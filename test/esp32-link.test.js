// The link between the scheduler and a node's Worker (core/esp32-link.js: a MicroPython board's, a Zynq PS's): each command
// taken once and its answer read whole, also when the scheduler's wake-up of a command comes after the Worker answered it
// (#9525: the scheduler's thread held up between a command's number and its wake-up).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { esp32Buffer, hostLink } from '../core/esp32-link.js';

// an engine that answers each command it takes with its input and how many it has taken
const ENGINE = `
  const { workerData } = require('node:worker_threads');
  import(workerData.url).then(({ mailbox }) => {
    const box = mailbox(workerData.sab);
    let cmd = box.handOver({ vt: 0, out: [] });
    for (let taken = 1; ; taken++) cmd = box.handOver({ vt: box.target(), out: [{ input: cmd.inputs[0], taken }] });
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
