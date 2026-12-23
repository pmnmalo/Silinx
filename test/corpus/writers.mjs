#!/usr/bin/env node
// The parts of Silinx that write expressions in another language, compared with the simulator on random designs (#9760,
// test/corpus/README.md):
//   translate   VHDL to Verilog and Verilog to VHDL (core/translate-*.js): the original and its translation simulated
//   synopsys    VHDL to Verilog again, on designs of std_logic_arith, std_logic_signed and std_logic_unsigned (#9759)
//   c-model     View C Model (core/hdl-c-*.js): a module simulated, its C compiled and run with -fsanitize=undefined
//   hls         Silinx HLS (core/c-dataflow-*.js): a C function compiled and run, in the C simulation, and as hardware
//
//   node test/corpus/writers.mjs translate|synopsys|c-model|hls [--seed N] [--count M] [--out dir] [--show]
//   (npm run test:writers -- hls --seed 1200 --count 1)
//
// Design k of a run is that of seed N + k, alone: any one runs again from its own seed. A failing design is reduced and
// printed with the values expected and got; a refusal, said with a message, is counted apart, by its reason; a fault of an
// open issue (test/corpus/writers-known.mjs) is counted with its issue's number. --show prints the design of --seed.
// The exit code is 1 when a design fails with no issue, or is not legal.
import fs from 'node:fs';
import path from 'node:path';
import { runWriter } from './writers-lib.mjs';

const WRITERS = {
  translate: async () => (await import('./writers-translate.mjs')).translate,
  synopsys: async () => (await import('./writers-synopsys.mjs')).synopsys,
  'c-model': async () => (await import('./writers-c-model.mjs')).cModel,
  hls: async () => (await import('./writers-hls.mjs')).hls,
};

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const name = args[0], seed = Number(opt('--seed', 0)), count = Number(opt('--count', 100)), out = opt('--out', null);
if (!WRITERS[name] || !Number.isSafeInteger(seed) || seed < 0 || !Number.isSafeInteger(count) || count < 1) {
  console.error(`usage: node test/corpus/writers.mjs ${Object.keys(WRITERS).join('|')} [--seed N] [--count M] [--out dir] [--show]`);
  process.exit(2);
}
const writer = await WRITERS[name]();
if (args.includes('--show')) { console.log(writer.design(seed).text); process.exit(0); }
const { results, tally, refusals, gone, ms } = await runWriter(writer, { seed, count, log: (r) => {
  if (r.status !== 'fault' && r.status !== 'invalid') return;
  console.log(`\n${name}, seed ${r.seed}: ${r.status}: ${r.reason}`);
  console.log(r.reduced ? `reduced in ${r.steps} steps:\n${r.reduced}${r.report ? `\nwith ${r.report}` : ''}` : r.text);
  console.log(`again: npm run test:writers -- ${name} --seed ${r.seed} --count 1`);
} });
const issues = new Map();
for (const r of results) if (r.issue) issues.set(r.issue, (issues.get(r.issue) || 0) + 1);
const lines = [
  `${writer.title}: seeds ${seed} to ${seed + count - 1}, ${count} designs: ${tally.pass} the same, ${tally.refused} refused (${Math.round(100 * tally.refused / count)} %), ${tally.fault} different${tally.invalid ? `, ${tally.invalid} not legal` : ''}${tally.known ? `, ${tally.known} known (${[...issues].map(([n, k]) => `#${n}: ${k}`).join(', ')})` : ''} (${(ms / 1000).toFixed(1)} s)`,
  ...refusals.slice(0, 8).map(([why, n]) => `  refused ${n}: ${why}`),
  ...gone.map((k) => `  #${k.issue} no longer fails: remove it from test/corpus/writers-known.mjs`),
];
console.log(`\n${lines.join('\n')}`);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n\n`);
if (out) {
  for (const r of results) if (r.status === 'fault' || r.status === 'invalid') {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `${name}-${r.seed}.txt`), `${r.reason}\n\n${r.reduced ? `${r.reduced}\nwith ${r.report || ''}\n\nthe whole design:\n` : ''}${r.text}`);
  }
}
if (tally.fault || tally.invalid) process.exitCode = 1;
