// #5491: two .hex files run in silinx-pic24's emulator with the same inputs (the Explorer 16/32's buttons S3 RD6,
// S4 RD13, S6 RD7 pressed in turn), their output pins' changes compared: the same changes in the same order, and the
// largest time difference between them (the two runtimes' start-ups differ by a few cycles)
//   usage: node tracecmp.mjs <silinx repo> <a.hex> <b.hex> [seconds]
import { readFileSync } from 'node:fs';
const [repo, a, b, secs = '3'] = process.argv.slice(2);
const { Pic24Node } = await import(`${repo}/packages/silinx-pic24/src/index.js`);
const ms = 1e9;
const inputs = [['RD6', 500, 700], ['RD13', 1200, 1400], ['RD7', 1800, 2000], ['RD6', 2300, 2350]]
  .flatMap(([pin, d, u]) => [{ t: d * ms, pin, value: 0 }, { t: u * ms, pin, value: 1 }]);
function trace(file) {
  const node = new Pic24Node({ hex: readFileSync(file, 'utf8') });
  for (const p of ['RD6', 'RD7', 'RD13', 'RA7']) node.setInput(p, 1);
  const { outputs } = node.run(Number(secs) * 1e12, inputs);
  return { out: outputs.filter((o) => o.t > 1e6), log: node.log.filter((l) => l.kind !== 'info').length };
}
const [x, y] = [trace(a), trace(b)];
let same = x.out.length === y.out.length, dt = 0;
for (let i = 0; same && i < x.out.length; i++) {
  if (x.out[i].pin !== y.out[i].pin || x.out[i].value !== y.out[i].value) same = false;
  dt = Math.max(dt, Math.abs(x.out[i].t - y.out[i].t));
}
console.log(`${same ? 'same' : 'DIFFERENT'} changes (${x.out.length} / ${y.out.length}), largest time difference ${(dt / 1e6).toFixed(1)} µs, log ${x.log} / ${y.log}`);
