// Test helper (#11553): the English a source file's messages are made of, read from the code that makes them. partsOf(src,
// opens): for each call or property of `opens` (`err(`, `message: `, `throw new Error(`…) the texts of its expression, its
// strings (not those it compares with) and its templates' static parts, those with a word in them: [{ line, text }]. What a template interpolates is
// followed only inside the expression (`${n ? 'a' : 'b'}`), not where a variable was made.
import { templatesOf } from './js-literals.js';

/** The end of the expression that starts at `i`: at its comma or closing bracket, its strings and templates skipped. */
function endOf(src, i) {
  let depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === "'" || c === '"') { while (src[++i] !== c) if (src[i] === '\\') i++; continue; }
    if (c === '`') { i = endOfTemplate(src, i); continue; }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (!depth--) return i; }
    else if ((c === ',' || c === ';') && !depth) return i;
  }
  return i;
}
function endOfTemplate(src, i) {
  for (i++; src[i] !== '`'; i++) {
    if (src[i] === '\\') i++;
    else if (src[i] === '$' && src[i + 1] === '{') {
      i += 2;
      for (;;) { i = endOf(src, i); if (src[i] === '}') break; i++; }
    }
  }
  return i;
}

export function partsOf(src, opens) {
  const out = [];
  for (const open of opens) {
    for (let i = src.indexOf(open); i >= 0; i = src.indexOf(open, i + 1)) {
      if (/[\w.]/.test(src[i - 1] ?? '')) continue;   // (the end of a longer name)
      const from = i + open.length, expr = src.slice(from, endOf(src, from)).replace(/[!=]==\s*'[^']*'/g, ''), line = src.slice(0, i).split('\n').length;
      const { strings, templates } = templatesOf(expr);
      for (const text of [...strings, ...templates.flatMap((t) => t.parts)]) if (/[a-zA-Z]{2,}/.test(text)) out.push({ line, text });
    }
  }
  return out;
}
