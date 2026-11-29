// A string a regular expression of the translations' patterns matches (#6273, test/web-i18n.test.js): its literal
// characters, a class's first member, each quantified atom once, the branch `alt` of each alternation (the last when it
// has fewer); lookarounds left out. A sampler for the patterns' kind of source (anchored, no back-references), not any
// regular expression's: a sample its own pattern does not match is no sample.
export function regexSample(src, alt = 0) {
  let i = 0;
  const CLASS = { d: '1', s: ' ', w: 'a', S: 'x', D: 'x', W: ' ', b: '', n: '\n' };
  function seq(stop) {
    const out = [];
    while (i < src.length && !stop.includes(src[i])) {
      let atom;
      const c = src[i];
      if (c === '^' || c === '$') { i++; continue; }
      if (c === '(') {
        i++;
        if (src[i] === '?') {
          i++;
          if (src[i] === ':') i++;
          else if (src[i] === '<' && src[i + 1] !== '=' && src[i + 1] !== '!') { while (src[i] !== '>') i++; i++; }
          else { if (src[i] === '<') i++; i++; branches(); i++; continue; }   // (a lookaround: no characters)
        }
        atom = branches();
        i++;
      } else if (c === '[') {
        const j = i + 1, neg = src[j] === '^', k = neg ? j + 1 : j;
        const first = src[k] === '\\' ? CLASS[src[k + 1]] ?? src[k + 1] : src[k];
        while (src[i] !== ']') { if (src[i] === '\\') i++; i++; }
        i++;
        atom = neg ? 'q' : first;
      } else if (c === '\\') { atom = CLASS[src[i + 1]] ?? src[i + 1]; i += 2; }
      else if (c === '.') { atom = 'x'; i++; }
      else { atom = c; i++; }
      // (its quantifier: once, or its least count)
      if (src[i] === '+' || src[i] === '*' || src[i] === '?') { i++; if (src[i] === '?') i++; }
      else if (src[i] === '{') { const m = /^\{(\d+)(?:,(\d*))?\}/.exec(src.slice(i)); atom = atom.repeat(Number(m[1]) || 1); i += m[0].length; if (src[i] === '?') i++; }
      out.push(atom);
    }
    return out.join('');
  }
  function branches() {
    const alts = [seq('|)')];
    while (src[i] === '|') { i++; alts.push(seq('|)')); }
    return alts[Math.min(alt, alts.length - 1)];
  }
  return branches();
}
