// #5491: a .hex run in silinx-pic24's emulator (the Explorer 16/32's PIC24FJ1024GB610): its RA0..RA7 outputs over
// <seconds>, the changes printed (time, LATA's low byte), and the emulator's log (warnings, traps)
//   usage: node run-emu.mjs <silinx repo> <prog.hex> [seconds]
import { readFileSync } from 'node:fs';
const [repo, file, secs = '1'] = process.argv.slice(2);
const { Pic24Node } = await import(`${repo}/packages/silinx-pic24/src/index.js`);
const node = new Pic24Node({ hex: readFileSync(file, 'utf8') });
const pins = Array.from({ length: 8 }, (_, i) => `RA${i}`);
const level = new Map(pins.map((p) => [p, 0]));
const steps = [];
const { outputs } = node.run(Number(secs) * 1e12, []);
for (const o of outputs) if (level.has(o.pin)) { level.set(o.pin, o.value); steps.push([o.t, pins.map((p) => level.get(p)).reverse().join('')]); }
const merged = steps.filter((s, i) => i === steps.length - 1 || steps[i + 1][0] !== s[0]);
console.log(merged.slice(0, 12).map(([t, v]) => `${(t / 1e9).toFixed(1)} ms ${v}`).join('\n'));
console.log(`${merged.length} changes; log:`, node.log.slice(0, 5).map((l) => `${l.kind}: ${l.text}`).join(' | ') || 'none');
