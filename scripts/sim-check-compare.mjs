// The comparison of a design's run in Silinx's simulator with its run in another one (#11114): the lines printed, the reports, and the
// signals' values at the end of each instant (the order of the events inside an instant is not defined by the standards: IEEE 1800-2017
// 4.7, IEEE 1076-2008 14.7). Each gives null when they agree, or { what, at, silinx, other }: the first difference. And the check of
// what differs against the list of known differences (test/sim-check/known.json).

/** The lines a (Silinx's) and b: known: where either has an x or a z in a word of bits, nothing is compared (a simulator of two states). */
export function compareLines(what, a, b, { known = false } = {}) {
  const n = Math.max(a.length, b.length);
  for (let k = 0; k < n; k++) {
    if (a[k] === b[k] || (known && a[k] !== undefined && b[k] !== undefined && sameKnown(a[k], b[k]))) continue;
    return { what, at: k + 1, silinx: a[k] ?? '(no line)', other: b[k] ?? '(no line)' };
  }
  return null;
}
const FS = { fs: 1n, ps: 1000n, ns: 1000000n, us: 1000000000n, ms: 1000000000000n, sec: 1000000000000000n };
/** A line of VHDL as it is compared: a time in fs, which each simulator prints in a unit of its own, and std_logic's U as Silinx shows it, X. */
export const vhdlLine = l => l.replace(/\b(\d+) (fs|ps|ns|us|ms|sec)\b/g, (_, n, u) => `${BigInt(n) * FS[u]} fs`).replace(/[^\s]*U[^\s]*/g, w => (/^(?:[UX01ZWLH',.:;()"/|_=-]|true|false)+$/.test(w) ? w.replaceAll('U', 'X') : w));
const BITS = /^[01xz]+$/i;
/** Two lines equal but for the bits of a word that either has not at 0 or 1. */
function sameKnown(a, b) {
  const x = a.split(' '), y = b.split(' ');
  return x.length === y.length && x.every((w, k) => w === y[k] || (w.length === y[k].length && BITS.test(w) && BITS.test(y[k])
    && [...w].every((c, i) => c === y[k][i] || !/[01]/.test(c) || !/[01]/.test(y[k][i]))));
}

const PS = { fs: 1e-3, ps: 1, ns: 1e3, us: 1e6, ms: 1e9, s: 1e12 };
/** A VCD's signals: Map of path (lower case) -> { w, t: [times, ps], v: [values, every bit written] }, a value for each instant it changes in. */
export function readVcd(text) {
  const end = text.indexOf('$enddefinitions'), sigs = new Map(), byId = new Map(), scope = [];
  if (end < 0) return sigs;
  const [, n, unit] = /\$timescale\s+(\d+)\s*(\w+)/.exec(text) ?? [null, 1, 'ps'], scale = +n * PS[unit];
  for (const [, kind, body] of text.slice(0, end).matchAll(/\$(scope|var|upscope)\s+([^$]*)\$end/g)) {
    const w = body.trim().split(/\s+/);
    if (kind === 'scope') scope.push(w[1]);
    else if (kind === 'upscope') scope.pop();
    else if (w[0] !== 'event') {   // (a named event has no value)
      const s = byId.get(w[2]) ?? { w: +w[1], t: [], v: [] };
      byId.set(w[2], s);
      sigs.set([...scope, w[3].replace(/\[.*$/, '')].join('.').toLowerCase().replace(/\\/g, ''), s);
    }
  }
  let now = 0;
  for (const l of text.slice(text.indexOf('$end', end) + 4).split('\n')) {
    if (!l || l[0] === '$' || l[0] === 'r' || l[0] === 's') continue;   // (a real's and a string's values: not compared)
    if (l[0] === '#') { now = Math.round(+l.slice(1) * scale); continue; }
    const [v, id] = /^b/i.test(l) ? l.slice(1).trim().split(/\s+/) : [l[0], l.slice(1).trim()], s = byId.get(id);
    if (!s) continue;
    const bits = v.toLowerCase().replace(/[uw-]/g, 'x').replace(/l/g, '0').replace(/h/g, '1');
    const full = (bits[0] === '1' ? '0' : bits[0]).repeat(Math.max(0, s.w - bits.length)) + bits;
    if (s.t.at(-1) === now) s.v[s.v.length - 1] = full; else { s.t.push(now); s.v.push(full); }
  }
  return sigs;
}

/** The waves a (Silinx's) and b (readVcd's), of the signals that both have under the scopes stripA and stripB, before the instant until. */
export function compareWaves(a, b, { stripA = '', stripB = '', until = Infinity, known = false } = {}) {
  const under = (m, p) => new Map([...m].filter(([n]) => n.startsWith(p.toLowerCase())).map(([n, s]) => [n.slice(p.length), s]));
  const A = under(a, stripA), B = under(b, stripB);
  let first = null, common = 0;
  for (const [name, x] of A) {
    const y = B.get(name);
    if (!y || y.w !== x.w) continue;
    common++;
    let i = -1, j = -1;
    for (const t of [...new Set([...x.t, ...y.t])].filter(t => t < until).sort((p, q) => p - q)) {
      if (first && t >= first.at) break;
      while (x.t[i + 1] <= t) i++;
      while (y.t[j + 1] <= t) j++;
      const p = x.v[i] ?? 'x'.repeat(x.w), q = y.v[j] ?? 'x'.repeat(y.w);
      if (p !== q && !(known && sameKnown(p, q))) { first = { what: `wave of ${name}`, at: t, silinx: p, other: q }; break; }
    }
  }
  return { common, first };
}

/**
 * The results [{ id, tool, status: 'same' | 'different' | 'refused' (by the tool) | 'silinx' (refused by Silinx alone), … }] against the list
 * of known differences { differences: [{ id, kind, ref, what, designs: ['<design> <tool>'] }] }: { fresh: the differences not in it,
 * outdated: its designs that no longer differ, missing: its designs that were not run }.
 */
export function against(results, known) {
  const listed = new Map(known.differences.flatMap(d => d.designs.map(x => [x, d.id]))), by = new Map(results.map(r => [`${r.id} ${r.tool}`, r]));
  const differs = r => r.status === 'different' || r.status === 'silinx';
  return {
    fresh: results.filter(r => differs(r) && !listed.has(`${r.id} ${r.tool}`)),
    outdated: [...listed].filter(([x]) => by.has(x) && !differs(by.get(x))).map(([design, entry]) => ({ design, entry })),
    missing: [...listed].filter(([x]) => !by.has(x)).map(([design, entry]) => ({ design, entry })),
  };
}

/** The list's own mistakes: an entry with no reason, an unknown kind, a design named twice. */
export function knownProblems(known) {
  const out = [], seen = new Map(), KINDS = ['fault', 'choice', 'tool', 'undefined'];
  for (const d of known.differences) {
    if (!d.id || !d.what) out.push(`${d.id ?? '?'}: no name or no reason`);
    if (!KINDS.includes(d.kind)) out.push(`${d.id}: its kind is one of ${KINDS.join(', ')}`);
    if (d.kind === 'fault' && !/^#\d+$/.test(d.ref ?? '')) out.push(`${d.id}: a fault names its issue`);
    if (!d.designs?.length) out.push(`${d.id}: no design`);
    for (const x of d.designs ?? []) { if (seen.has(x)) out.push(`${x}: in ${seen.get(x)} and in ${d.id}`); seen.set(x, d.id); }
  }
  return out;
}
