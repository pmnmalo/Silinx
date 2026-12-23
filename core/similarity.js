// How alike a class's submissions are (#9244), in a teacher's run (silinx grade --similarity, silinx classroom grade
// --similarity, the MCP's grade): each design's fragments (core/similarity-fragments.js), those of the starter project and
// those most of the class has left out, compared with every other's of the same language or kind of drawing. The
// measure: the fragments two designs share, of the smaller one's. A hint to look at, never a verdict: it is kept apart
// from the students' results (core/grade.js summarize's), so no report, issue, annotation or student's copy has it.
// The threshold and the least sizes are set on test/similarity-designs.mjs: independent solutions of an exercise and
// disguised copies. Isomorphic.
import { csvRows } from './grade-report.js';

/** The least similarity listed, in percent. */
export const THRESHOLD = 60;
/** The fragments of its own that a design needs to be compared: with fewer, two right answers are often the same. */
const CODE_MIN = 100;
const LEAST = { 'state diagram': 20, 'ASM chart': 20, 'Petri net': 20, schematic: 150, circuit: 150 };
export const leastOf = kind => LEAST[kind] ?? CODE_MIN;
/** From this many submissions, what more than half of them have is the exercise's own (its obvious lines). */
const CLASS = 10;
const FILE_SHARE = 30;   // (a pair of files listed: from this similarity, in percent)
const MAX_FILES = 10;

const shared = (a, b) => { const [s, l] = a.size <= b.size ? [a, b] : [b, a]; let n = 0; for (const x of s) if (l.has(x)) n++; return n; };
const share = (n, a, b) => Math.floor(100 * n / Math.min(a.size, b.size));

/**
 * The similarity of the submissions `list` ([{ name, files: [{ path, kind, hashes }] } or { name, error }],
 * core/similarity-fragments.js fragmentsOf's): { threshold, compared, pairs, small, failed }. `starters`: the files' fragments
 * of the projects the students started from. pairs: [{ a, b, score, kind, files: [{ a, b, score }] }], the most similar
 * first (score in percent; kind the most similar one's; files: its files to look at side by side); small: the names of the
 * submissions with too little of their own to tell; failed: [{ submission, reason }], not compared.
 */
export function compareSubmissions(list, { starters = [] } = {}) {
  const given = new Set(starters.flatMap(f => f.hashes));
  const read = list.filter(s => !s.error), count = new Map();
  for (const s of read) for (const h of new Set(s.files.flatMap(f => f.hashes))) count.set(h, (count.get(h) || 0) + 1);
  const common = h => given.has(h) || (read.length >= CLASS && count.get(h) > read.length / 2);
  const designs = read.map(s => {
    const files = s.files.map(f => ({ path: f.path, kind: f.kind, own: new Set(f.hashes.filter(h => !common(h))) })).filter(f => f.own.size);
    const kinds = new Map();
    for (const f of files) { if (!kinds.has(f.kind)) kinds.set(f.kind, new Set()); for (const h of f.own) kinds.get(f.kind).add(h); }
    for (const [k, own] of kinds) if (own.size < leastOf(k)) kinds.delete(k);
    return { name: s.name, files, kinds };
  });
  const big = designs.filter(d => d.kinds.size), pairs = [];
  for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) {
    const a = big[i], b = big[j];
    let best = null;
    for (const [kind, own] of a.kinds) {
      const other = b.kinds.get(kind);
      if (!other) continue;
      const score = share(shared(own, other), own, other);
      if (score >= THRESHOLD && score > (best?.score ?? 0)) best = { kind, score };
    }
    if (best) pairs.push({ a: a.name, b: b.name, ...best, files: alikeFiles(a, b, best.kind) });
  }
  pairs.sort((p, q) => q.score - p.score);
  return { threshold: THRESHOLD, compared: big.length, pairs, small: designs.filter(d => !d.kinds.size).map(d => d.name),
    failed: list.filter(s => s.error).map(s => ({ submission: s.name, reason: s.error })) };
}

// the files of a kind two designs share the most of, the largest share of fragments first
function alikeFiles(a, b, kind) {
  const out = [];
  for (const f of a.files) for (const g of b.files) {
    if (f.kind !== kind || g.kind !== kind) continue;
    const n = shared(f.own, g.own), score = share(n, f.own, g.own);
    if (score >= FILE_SHARE) out.push({ n, a: f.path, b: g.path, score });
  }
  return out.sort((p, q) => q.n - p.n).slice(0, MAX_FILES).map(({ n, ...f }) => f);
}

// ---------------------------------------------------------------- read back, and written
/** A run's results as its JSON file: the list of results, or { results, similarity } when the submissions were compared. */
export const resultsJson = (results, similarity = null) => `${JSON.stringify(similarity ? { results, similarity } : results, null, 2)}\n`;
/** The similarity's CSV beside the results' (grades.csv: grades.similarity.csv). */
export const similarityFile = csv => `${csv.replace(/\.csv$/i, '')}.similarity.csv`;
const MAX_PAIRS = 200000;
const isText = v => typeof v === 'string' && v.length > 0 && v.length <= 1000;
const isShare = v => Number.isInteger(v) && v >= 0 && v <= 100;
const isPair = p => !!p && typeof p === 'object' && isText(p.a) && isText(p.b) && isShare(p.score);

/** Whether `s`, of a results file (untrusted), is a similarity as compareSubmissions gives it. */
export function isSimilarity(s) {
  return !!s && typeof s === 'object' && isShare(s.threshold) && Number.isInteger(s.compared) && s.compared >= 0
    && Array.isArray(s.pairs) && s.pairs.length <= MAX_PAIRS && s.pairs.every(p => isPair(p) && isText(p.kind) && Array.isArray(p.files) && p.files.length <= MAX_FILES && p.files.every(isPair))
    && Array.isArray(s.small) && s.small.every(isText)
    && Array.isArray(s.failed) && s.failed.every(f => !!f && typeof f === 'object' && isText(f.submission) && isText(f.reason));
}

/** The similarity's CSV: a pair a row, its files after it. A file of its own: the results' CSV may go to the students. */
export const similarityCsv = s => csvRows([['submission', 'similar to', 'similarity (%)', 'compared', 'files'],
  ...s.pairs.map(p => [p.a, p.b, p.score, p.kind, p.files.map(f => `${f.a} ~ ${f.b} (${f.score}%)`).join('; ')])]);

const KIND_PT = { 'state diagram': 'diagrama de estados', 'ASM chart': 'fluxograma ASM', 'Petri net': 'rede de Petri', schematic: 'esquemático', circuit: 'circuito', assembly: 'assembly' };
const TEXT = {
  en: {
    head: 'Similar submissions: a hint to look at, not a verdict (a common source, or work done together, gives the same)',
    none: s => `  no two of the ${s.compared} submission(s) compared are ${s.threshold}% similar or more`,
    pair: p => `  ${p.a} and ${p.b}: ${p.score}% (${p.kind})`, small: 'Too small to tell', failed: 'Not compared',
  },
  pt: {
    head: 'Submissões parecidas: uma pista para ver, não um veredicto (uma fonte comum, ou trabalho feito em conjunto, dá o mesmo)',
    none: s => `  das ${s.compared} submissões comparadas, não há duas ${s.threshold}% parecidas ou mais`,
    pair: p => `  ${p.a} e ${p.b}: ${p.score}% (${KIND_PT[p.kind] || p.kind})`, small: 'Pequenas demais para dizer', failed: 'Não comparadas',
  },
};
/** The similarity as text, in `lang`: the pairs with their files, then the submissions too small to tell and those not compared. */
export function similarityText(s, lang = 'en') {
  const w = TEXT[lang] || TEXT.en;
  return `${[w.head, ...(s.pairs.length ? s.pairs.flatMap(p => [w.pair(p), ...p.files.map(f => `      ${f.a} ~ ${f.b} (${f.score}%)`)]) : [w.none(s)]),
    ...(s.small.length ? [`${w.small}: ${s.small.join(', ')}`] : []), ...s.failed.map(f => `${w.failed}: ${f.submission} (${f.reason})`)].join('\n')}\n`;
}
