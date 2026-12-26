// Silinx toolchain - the pads whose I/O standard has no measured delay (#10898): timed with LVCMOS25's, which may be shorter,
// so the timing report and the console name them, and no OFFSET that counts one is said met without a word.
import { clockSources } from './timing-checks.js';

/**
 * The pads of an analysis (analyzeTiming's or analyzeTimingS6's: its pads' paths) with no measured delay the way they are used, and
 * the OFFSET constraints that count one. unmeasured(inst): the family's (padUnmeasured, padUnmeasuredS6); offsets: checkOffsets's.
 * A pad's own path counts it, and its clock's port. { pads: [{ dir: 'in' | 'out', standard, pads: [names] }], constraints: how many }.
 */
export function unmeasuredPads(design, sta, unmeasured, offsets = []) {
  const inst = new Map(design.insts.map(i => [i.name, i])), src = clockSources(design), groups = new Map(), memo = new Map();
  const has = (name, dir) => {
    const key = `${dir}\u0000${name}`;
    if (memo.has(key)) return memo.get(key);
    const u = inst.has(name) ? unmeasured(inst.get(name))?.[dir] ?? null : null;
    memo.set(key, u);
    if (u) { const g = `${dir}\u0000${u}`; (groups.get(g) ?? groups.set(g, { dir, standard: u, pads: [] }).get(g)).pads.push(name); }
    return u;
  };
  const clock = c => has(src.get(c)?.port, 'in');
  const { inputs = [], outputs = [], padToPad = [] } = sta.pads ?? {};
  for (const x of inputs) { has(x.pad, 'in'); clock(x.clock); }
  for (const x of outputs) { has(x.pad, 'out'); clock(x.clock); }
  for (const x of padToPad) { has(x.from, 'in'); has(x.to, 'out'); }
  const constraints = offsets.filter(c => !c.missing && !c.unsupported && [has(c.port, c.dir), clock(c.clock)].some(Boolean)).length;
  return { pads: [...groups.values()], constraints };
}

const NAMED = 8;   // (the pads a line names, a bus's bits among them)

/** A group's line (unmeasuredPads's pads): what has no measured delay, what stands for it, the pads. */
export const unmeasuredLine = ({ dir, standard, pads }) => `no delay measured for ${dir === 'in' ? 'an input' : 'an output'} at ${standard}, LVCMOS25's in its place: `
  + `the times at ${pads.slice(0, NAMED).join(', ')}${pads.length > NAMED ? ` and ${pads.length - NAMED} more` : ''} may be longer than said`;

/** What the verdict says of the constraints that count such a pad. */
export const metUnmeasured = n => `The constraints were met, ${n} of them with a pad whose delay was not measured.`;
