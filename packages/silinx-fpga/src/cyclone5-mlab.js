// Silinx toolchain - the start values of the Cyclone V's small memories (#10492). An MLAB (32 words of 20 bits) starts at 0:
// nextpnr-mistral writes its contents so, whatever the design's. Yosys's rules know nothing of it (lutram_mlab.txt, `init 0`)
// and make flip-flops of every array with start values. Here an array whose start values are all 0 (or unknown) goes into
// MLABs as one with none, and one that starts otherwise, which would have fitted them, stays in flip-flops with a warning.
// Isomorphic ES module.

// intel_alm's rules of the MLAB, but taking start values: only of the memories the script names
const RULES_FILE = 'mlab_start.txt';
const RULES = `bram MISTRAL_MLAB
    init   1
    abits  5
    dbits  1
    groups 2
    ports  1 1
    wrmode 1 0
    enable 1 0
    transp 0 0
    clocks 1 0
    clkpol 1 1
endbram
match MISTRAL_MLAB
    min efficiency 5
    make_outreg
endmatch
`;
const ATTR = 'silinx_start', KEPT_FILE = 'mlab_kept.txt';
// (M10K's rule, `min efficiency 5` of its 10240 bits: a smaller array is not put in one, however it is read)
const M10K_LEAST = 512;

/** The synthesis input's text with each array that has start values marked, (* silinx_start = "zero" *) or "other", on its
 *  declaration's line: { text, arrays: Map(name -> { start, bits, at }) }, at the place of its process (a variable's). */
export function markStarts(text) {
  const lines = text.split('\n'), starts = new Map();
  for (const l of lines) {
    const m = l.match(/^\s+(\\\S+ |\w+)\[\d+\] = \d+'([hb])([0-9a-fxz]+);$/);
    if (m) starts.set(m[1].trim(), starts.get(m[1].trim()) === 'other' || /[1-9a-f]/.test(m[3]) ? 'other' : 'zero');
  }
  const arrays = new Map();
  const out = lines.map((l, i) => {
    const m = l.match(/^(\s+)((?:\(\* .* \*\) )?(?:logic|reg) (?:signed )?\[(\d+):0\] (\\\S+ |\w+) ?\[0:(\d+)\];)$/), start = m && starts.get(m[4].trim());
    if (!start) return l;
    const variable = /^p\d+_v\d+$/.test(m[4]) && lines.slice(i).find(x => /^\s*\/\/ \S+ \(.*\)$/.test(x));
    arrays.set(m[4].trim().replace(/^\\/, ''), { start, bits: (Number(m[3]) + 1) * (Number(m[5]) + 1), at: variable ? variable.match(/\((.*)\)$/)[1] : null });
    return `${m[1]}(* ${ATTR} = "${start}" *) ${m[2]}`;
  });
  return { text: out.join('\n'), arrays };
}

/** The Yosys commands of synth (synth_intel_alm with its options, no -run) that put the arrays marked "zero" in MLABs, and
 *  write in KEPT_FILE the MLABs that those marked "other" would have taken. */
export function mlabScript(synth, arrays) {
  const has = start => [...arrays.values()].some(a => a.start === start);
  if (!arrays.size) return synth;
  return [`${synth} -run begin:map_lutram`,
    ...(has('other') ? ['design -save silinx_start', `memory_bram -rules ${RULES_FILE} a:${ATTR}=other`, `tee -q -o ${KEPT_FILE} select -list t:MISTRAL_MLAB`, 'design -load silinx_start'] : []),
    ...(has('zero') ? [`memory_bram -rules ${RULES_FILE} a:${ATTR}=zero`, 'setparam -unset INIT t:MISTRAL_MLAB'] : []),
    `${synth} -run map_lutram:`].join('; ');
}
// the warnings of the arrays in flip-flops for their start values: kept, KEPT_FILE's text (top/name.0.0.0, a line each)
function keptWarnings(kept, top, arrays) {
  const names = new Set(kept.split('\n').map(l => l.trim().slice(top.length + 1).replace(/(\.\d+){3}$/, '')).filter(n => arrays.has(n)));
  return [...names].map(n => {
    const { bits, at } = arrays.get(n), what = at ? `a variable's array (${at})` : `the array ${n}`;
    return `${what}, ${bits} bits, is made of flip-flops because of its start values, not of MLABs, which start at 0: start it at 0, or with no value `
      + `(elements of std_logic_vector)${bits >= M10K_LEAST ? ', or read it into a register on the clock edge' : ''}`;
  });
}

/** The Cyclone V's synthesis: scripted(script), a synthesis of the script(top, opts) given (scriptSynthesis's), with the
 *  arrays' start values as above. synth(top): synth_intel_alm with its options. */
export function mlabSynthesis(scripted, synth) {
  const run = scripted({ script: (top, { arrays }) => mlabScript(synth(top), arrays), files: { [RULES_FILE]: RULES } });
  return async (input, opts = {}) => {
    const { text, arrays } = markStarts(input.text);
    let kept = '';
    const r = await run({ ...input, text }, { ...opts, arrays, run: async (...a) => {
      const out = await opts.run(...a), f = out[KEPT_FILE];
      kept = f == null ? '' : typeof f === 'string' ? f : new TextDecoder().decode(f);
      return out;
    } });
    return { ...r, warnings: [...r.warnings, ...keptWarnings(kept, input.top, arrays)] };
  };
}
