// silinx-pic24/pic16-cc - C's tokens (#10325): { k (id, num, chr, str, p), t (its text), file, line, first (the first of its
// line), space (a space before it) }. Comments are spaces; a line ending in \ goes on in the next.

const PUNCTUATION = ['...', '<<=', '>>=', '##', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='];
const TOKEN = /([A-Za-z_]\w*)|(\.?\d(?:[eEpP][+-]|[\w.])*)|('(?:[^'\\\n]|\\.)*')|("(?:[^"\\\n]|\\.)*")/y;

export function tokens(text, file, report) {
  const out = [], n = text.length;
  let i = 0, line = 1, first = true, space = false;
  const at = () => ({ file, line });
  while (i < n) {
    const c = text[i];
    if (c === '\n') { line++; i++; first = true; space = false; continue; }
    const splice = /\\[ \t]*\r?\n/y;
    splice.lastIndex = i;
    if (c === '\\' && splice.test(text)) { line++; i = splice.lastIndex; space = true; continue; }
    if (/\s/.test(c)) { i++; space = true; continue; }
    if (text.startsWith('//', i)) { while (i < n && text[i] !== '\n') i++; continue; }
    if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) { report.error(at(), 'this comment has no end: */ is missing'); break; }
      for (; i < end + 2; i++) if (text[i] === '\n') { line++; first = true; }
      space = true;
      continue;
    }
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(text);
    let k, t;
    if (m) { k = m[1] ? 'id' : m[2] ? 'num' : m[3] ? 'chr' : 'str'; t = m[0]; }
    else { k = 'p'; t = PUNCTUATION.find((p) => text.startsWith(p, i)) ?? c; }
    if (k === 'p' && !/^[-+*/%&|^~!<>=?:;,.(){}[\]#]+$/.test(t)) {
      report.error(at(), t === '"' || t === '\'' ? `this ${t} has no end on its line` : `'${t}' is no character of C`);
      if (t === '"' || t === '\'') while (i < n && text[i] !== '\n') i++;
      else i++;
      continue;
    }
    out.push({ k, t, file, line, first, space });
    i += t.length;
    first = false; space = false;
  }
  return out;
}

const ESCAPES = { n: 10, t: 9, r: 13, a: 7, b: 8, f: 12, v: 11, '\\': 92, '\'': 39, '"': 34, '?': 63 };
/** A character constant's value, or null when it is none. */
export function charValue(t) {
  const s = t.slice(1, -1), m = /^\\(?:x([0-9a-fA-F]{1,2})|([0-7]{1,3})|(.))$/.exec(s);
  if (m) return m[1] ? parseInt(m[1], 16) : m[2] ? parseInt(m[2], 8) & 0xff : ESCAPES[m[3]] ?? null;
  return s.length === 1 && s !== '\\' && s.charCodeAt(0) < 256 ? s.charCodeAt(0) : null;
}

/** A string's characters' codes (UTF-8 past ASCII, as in the source's file), or null when it is none. */
export function stringValue(t) {
  const out = [];
  for (const m of t.slice(1, -1).matchAll(/\\(?:x([0-9a-fA-F]{1,2})|([0-7]{1,3})|([^]))|[^\\]+/g)) {
    if (m[1] || m[2]) out.push(parseInt(m[1] ?? m[2], m[1] ? 16 : 8) & 0xff);
    else if (m[3]) { if (!Object.hasOwn(ESCAPES, m[3])) return null; out.push(ESCAPES[m[3]]); } else out.push(...new TextEncoder().encode(m[0]));
  }
  return out;
}

/** An integer constant: { v, base10, unsigned, long }, { wrong } (why it is none). */
export function intValue(t) {
  if (/^0[xX]/.test(t) ? false : /[.eEpP]/.test(t) && !/^0[bB]/.test(t)) return { wrong: 'floating point is not supported: work in a smaller unit, millivolts for volts' };
  const m = /^(?:0[xX]([0-9a-fA-F]+)|0[bB]([01]+)|(\d+))([uUlL]*)$/.exec(t);
  if (!m || (m[3] && /^0[0-7]*[89]/.test(m[3])) || !/^(u?l?|lu)$/i.test(m[4])) {
    return { wrong: /l.*l/i.test(m?.[4] ?? '') ? 'long long is not supported' : `'${t}' is no number of C` };
  }
  const v = m[1] ? parseInt(m[1], 16) : m[2] ? parseInt(m[2], 2) : parseInt(m[3], m[3][0] === '0' ? 8 : 10);
  if (v > 0xffffffff) return { wrong: `${t} is over 32 bits` };
  return { v, base10: Boolean(m[3]) && m[3][0] !== '0', unsigned: /u/i.test(m[4]), long: /l/i.test(m[4]) };
}
