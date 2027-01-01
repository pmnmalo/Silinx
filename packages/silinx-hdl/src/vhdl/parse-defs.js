// The VHDL parser's shared definitions (#405: out of parser.js): the parse error, the small IR helpers (a block, a
// waveform's assignments), the logic types, keywords, severities and libraries it knows.

export class ParseError extends Error {}

// --- small IR helpers --------------------------------------------------------

export const block = (stmts, loc) => ({ kind: 'block', label: null, decls: [], stmts, loc });
// One nonblocking assignment per waveform element. The first carries the delay mechanism
// (`mech`: 'transport' | { reject } | absent = inertial); the others only append (`waveCont`).
export function waveAssigns(wave, target, mech, loc) {
  const out = [];
  wave.forEach((w, k) => {
    if (w.unaffected) return;
    const a = { kind: 'assign', target, value: w.value, nonblocking: true, delay: w.delay, loc };
    if (mech) a.mech = mech;
    if (k > 0) a.waveCont = true;
    out.push(a);
  });
  return out;
}

/** The branches [{ wave, cond }] of a conditional assignment as an if, as the standard writes it (IEEE 1076-2008 11.6), where a value chosen
 *  by the conditions does not say them: one that says nothing (no last else, or unaffected) makes no transaction, and leaves the one that
 *  waits (#12148); one of several elements makes one for each. null for the others, a value each. */
export function waveBranches(branches, target, mech, loc) {
  if (!branches.at(-1).cond && branches.every(b => b.wave.length === 1 && !b.wave[0].unaffected)) return null;
  const then = b => block(waveAssigns(b.wave, target, mech, loc), loc);
  return branches.reduceRight((rest, b) => (b.cond ? { kind: 'if', cond: b.cond, then: then(b), else: rest, loc } : then(b)), null);
}

export const SCALAR_LOGIC = new Set(['std_logic', 'std_ulogic', 'bit']);
export const VECTOR_LOGIC = new Set(['std_logic_vector', 'std_ulogic_vector', 'bit_vector', 'unsigned', 'signed',
  'unresolved_unsigned', 'unresolved_signed', 'u_unsigned', 'u_signed']);
export const INT_MAX = '2147483647';
export const SEVERITIES = new Set(['note', 'warning', 'error', 'failure']);
export const DECL_KWS = new Set(['signal', 'constant', 'variable', 'shared', 'type', 'subtype', 'component',
  'function', 'procedure', 'pure', 'impure', 'attribute', 'alias', 'file', 'use', 'group', 'disconnect']);
// (the VHDL-2008 matching operators ?= ?/= carry a non-enumerable `match` flag: '-' matches anything)
export const STD_LIBS = new Set(['ieee', 'std']);
