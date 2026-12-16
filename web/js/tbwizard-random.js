// The Test Bench Wizard's constrained-random stimulus (#8689): the Input Vectors page's constraints on the inputs, its
// sequences (one per line: name, count and their own constraints), New Seed, and Keep as Directed Test (the vectors
// alone, no seed and no cover points); the vectors drawn by core/testbench-random.js (loaded when drawn), the bench's
// `random` and the summary's lines. The MCP's test_bench_wizard does the same (stimulus constrained, directed).
import { h } from './ui.js';
import { appLog } from './console.js';

// a sequence's line: `name count` or `name count: constraints`; the fields' examples (code: not translated)
const EXAMPLES = { constraints: 'a inside {[0:15], 255};  b != 0;', sequences: 'small 8: b < 4;\nany 24' };
const SEQ = /^\s*(\S+)\s+(\S+)\s*(?::\s*(.*))?$/;

/** The sequences of the text, one per line (blank lines skipped); an Error for a bad line. */
function parseSequences(text) {
  return String(text ?? '').split('\n').filter(l => l.trim()).map(l => {
    const m = SEQ.exec(l);
    if (!m || !/^\d+$/.test(m[2])) throw new Error('Sequences: each line a name, a count, then : and its constraints.');
    return { name: m[1], count: +m[2], constraints: (m[3] ?? '').trim() };
  });
}

/** { box, draw, random, summary } of testBenchWizard's page 3 (ins(), ios(): its current ports; st: its mode, count, seed). */
export function mountRandomFields({ ins, ios, lang, st, seedInput, changed }) {
  const constraints = h('textarea', { class: 'tbw-constraints', rows: 3, spellcheck: false, placeholder: EXAMPLES.constraints, style: { width: '100%', fontFamily: 'var(--mono, monospace)' } });
  const sequences = h('textarea', { class: 'tbw-sequences', rows: 3, spellcheck: false, placeholder: EXAMPLES.sequences, style: { width: '100%', fontFamily: 'var(--mono, monospace)' } });
  const directed = h('input', { type: 'checkbox', class: 'tbw-directed' });
  const newSeed = h('button', { class: 'btn tbw-newseed', onclick: () => { seedInput.value = String(1 + Math.floor(Math.random() * 0x7fffffff)); changed(); } }, 'New Seed');
  [constraints, sequences, directed].forEach(e => e.addEventListener('change', changed));
  let drawn = null;
  const box = h('div', { class: 'tbw-random', style: { marginTop: '8px' } },
    h('div', { class: 'hint' }, 'Constraints as SystemVerilog writes them: every vector meets them. The same seed, the same vectors.'),
    h('label', { style: { display: 'block', marginTop: '6px' } }, 'Constraints:'), constraints,
    h('label', { style: { display: 'block', marginTop: '6px' } }, 'Sequences (one per line, name count: constraints):'), sequences,
    h('div', { style: { marginTop: '6px', display: 'flex', gap: '12px', alignItems: 'center' } }, newSeed,
      h('label', {}, directed, h('span', { style: { marginLeft: '4px' } }, 'Keep as a directed test (no seed)'))));
  return {
    box,
    /** The vectors drawn (the table's rows); throws with the constraints' or the sequences' error. */
    async draw() {
      const { randomVectors } = await import('/core/testbench-random.js');
      const seqs = parseSequences(sequences.value);
      drawn = randomVectors([...ins(), ...ios()], { seed: st.seed, count: st.count, constraints: constraints.value, sequences: seqs.length ? seqs : undefined }, lang.value);
      return drawn.vectors.map(v => ({ in: { ...v.in }, drv: {}, exp: {} }));
    },
    /** The bench's `random` (null: not constrained, or kept as a directed test). */
    random: () => (st.mode === 'constrained' && !directed.checked ? drawn?.random ?? null : null),
    directed: () => st.mode === 'constrained' && directed.checked,
    /** The Console's line of the bench written. */
    log: () => { const r = st.mode === 'constrained' && !directed.checked && drawn?.random; if (r) appLog(`Test Bench Wizard: constrained-random vectors of seed ${r.seed}; the same seed gives the same vectors.`, 'info'); },
    /** The summary's lines of the random stimulus. */
    summary() {
      const r = drawn?.random;
      if (st.mode !== 'constrained' || !r) return [];
      if (directed.checked) return [`Seed ${r.seed}: its vectors kept as a directed test (no seed, no cover points)`];
      return [`Seed ${r.seed}: the same seed gives the same vectors; the first mismatch is reported with its cycle and the seed`,
        ...r.phases.map(ph => `Sequence ${ph.name}: vectors ${ph.from} to ${ph.from + ph.count - 1}${ph.constraints ? `, ${ph.constraints}` : ''}`),
        `Cover points: ${[...r.bins.map(b => b.name), ...(r.phases.length > 1 ? r.phases.map(ph => `sequence_${ph.name}`) : [])].join(', ') || 'none'}`];
    },
  };
}
