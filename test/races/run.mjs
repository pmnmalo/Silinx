// The random search run by hand: node test/races/run.mjs [--mix texts|drawings|programs|files|network|everything] [--from N] [--count N]
// [--seconds S] [--seed X (one, told whole)] [--shrink]. Its summary only: the faults by kind, their seeds.
import './env.mjs';
import { parseArgs } from 'node:util';
import { play, sequence, shrink, MIXES } from './search.mjs';
import { real } from './env.mjs';

const { values: o } = parseArgs({ options: { mix: { type: 'string', default: 'all' }, from: { type: 'string', default: '1' }, count: { type: 'string', default: '50' }, seconds: { type: 'string', default: '50' }, seed: { type: 'string' }, shrink: { type: 'boolean' }, kind: { type: 'string' }, tag: { type: 'string', default: 's' } } });
const mixes = o.mix === 'all' ? Object.keys(MIXES) : [o.mix];
if (o.seed) {
  const [mix, seed] = o.seed.includes(':') ? o.seed.split(':') : [mixes[0], o.seed], opts = { mix };
  let actions = sequence(seed, opts);
  if (o.shrink) actions = await shrink(seed, actions, opts, o.kind ?? null);
  const r = await play(seed, actions, opts);
  console.log(r.done.join('\n'));
  for (const [n, l] of Object.entries(r.said)) for (const s of l) if (s.t > 0 && !/Sharing project|Editing Ana|Following Ana|edits your project|follows your|Browsing alone|is edited, checked/.test(s.text)) console.log(`  [${n}] ${(s.t / 1000).toFixed(2)} ${s.text.slice(0, 260)}`);
  for (const d of r.dialogs) if (!/^Follow/.test(d.title)) console.log(`  <${d.page}> ${(d.t / 1000).toFixed(2)} ${d.title}: ${d.answer}`);
  for (const f of r.faults) console.log(`FAULT ${f.kind}: ${f.text}`);
  console.log(`${r.actions.length} actions, ${r.overlaps} overlaps, ${r.events} events, ${r.ms} ms`);
} else {
  const t0 = real.now(), by = new Map(), why = {};
  let n = 0, overlaps = 0, bad = 0, actions = 0;
  for (let i = +o.from; i < +o.from + +o.count && real.now() - t0 < +o.seconds * 1000; i++) for (const mix of mixes) {
    const seed = `${o.tag}${i}`, r = await play(seed, null, { mix });
    n++; overlaps += r.overlaps; actions += r.actions.length;
    for (const [k, v] of Object.entries(r.why)) why[k] = (why[k] ?? 0) + v;
    if (r.faults.length) bad++;
    for (const k of new Set(r.faults.map(f => f.kind))) { if (!by.has(k)) by.set(k, []); by.get(k).push([`${mix}:${seed}`, r.faults.find(f => f.kind === k).text]); }
  }
  console.log(`${n} sequences, ${actions} actions, ${overlaps} overlaps, ${bad} with a fault, ${((real.now() - t0) / 1000).toFixed(1)} s`);
  console.log('allowed:', JSON.stringify(why));
  for (const [k, l] of by) { console.log(`${k}: ${l.length}`); for (const [s, t] of l.slice(0, 4)) console.log(`   ${s}  ${t.slice(0, 260)}`); }
}
process.exit(0);
