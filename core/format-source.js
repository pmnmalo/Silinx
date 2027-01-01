// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Format Document (#6536): a source's indentation and spaces set right, its code itself never rewritten: C's and C++'s
// (an Arduino sketch's too) lines reindented by their braces (a preprocessor's line at the margin, a block comment's
// lines kept as they are); an assembly's labels at the margin, its statements one indentation in; Python's tabs made
// spaces (its indentation is its code: nothing else moved); JSON written again with the indentation (when it reads);
// every language's spaces at a line's end removed, its tabs (but a Makefile's) made spaces, one line end at the end.
// The editor's Format Document and the MCP server's format_file, the same function. Isomorphic module, no imports.

// a line's text with C's comments and strings blanked (their braces not counted), `inBlock` whether it starts in a
// block comment: { code, inBlock } (inBlock: whether the next line starts in one)
function cCode(line, inBlock) {
  let out = '', i = 0;
  while (i < line.length) {
    if (inBlock) { const e = line.indexOf('*/', i); if (e < 0) return { code: out, inBlock: true }; i = e + 2; inBlock = false; continue; }
    const c = line[i];
    if (c === '/' && line[i + 1] === '/') break;
    if (c === '/' && line[i + 1] === '*') { inBlock = true; i += 2; continue; }
    if (c === '"' || c === "'") { const m = new RegExp(`^${c}(?:[^${c}\\\\]|\\\\.)*${c}?`).exec(line.slice(i)); i += m[0].length; out += ' '; continue; }
    out += c; i++;
  }
  return { code: out, inBlock };
}

function formatC(lines, unit) {
  let depth = 0, inBlock = false;
  return lines.map((raw) => {
    const startsInBlock = inBlock, { code, inBlock: after } = cCode(raw, inBlock);
    inBlock = after;
    const text = raw.trim();
    if (startsInBlock || !text) return startsInBlock ? raw : '';   // (a block comment's line as it is)
    const lead = (code.trim().match(/^[}\]]+/) ?? [''])[0].length;
    const at = /^#/.test(text) ? 0 : Math.max(0, depth - lead);
    for (const ch of code) depth += '{['.includes(ch) ? 1 : '}]'.includes(ch) ? -1 : 0;
    if (depth < 0) depth = 0;
    return unit.repeat(at) + text;
  });
}

function formatAsm(lines, unit) {
  return lines.map((raw) => {
    const text = raw.trim();
    if (!text) return '';
    // (a label at the margin, with what follows it as it is; a comment's line where it was: the margin or in)
    if (/^[A-Za-z_.$][\w.$]*:/.test(text)) return text;
    if (/^[;#@]/.test(text) || /^\/\//.test(text)) return /^\s/.test(raw) ? unit + text : text;
    return unit + text;
  });
}

/** The source `text` of the language `syntax` (core/editor-langs.js's) formatted, `indent` its indentation (2, 4, or
 *  'tab'): its text, as it was when nothing changed (its line ends kept: CRLF stays CRLF). */
export function formatSource(text, syntax, { indent = 2 } = {}) {
  const src = String(text ?? ''), crlf = /\r\n/.test(src), unit = indent === 'tab' ? '\t' : ' '.repeat(indent);
  let lines = src.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  const tabs = (l) => l.replace(/^\t+/, (t) => unit.repeat(t.length));
  if (syntax === 'json') {
    try { return (JSON.stringify(JSON.parse(src), null, indent === 'tab' ? '\t' : indent) + '\n').replace(/\n/g, crlf ? '\r\n' : '\n'); } catch { /* not JSON: its spaces only */ }
  }
  if (syntax !== 'makefile') lines = lines.map(tabs);
  lines = lines.map((l) => l.replace(/[ \t]+$/, ''));
  if (['c', 'cpp', 'arduino'].includes(syntax)) lines = formatC(lines, unit);
  else if (['asm-avr', 'asm-avr-gnu', 'asm-pic24', 'asm-msp430', 'asm-mips', 'asm-arm'].includes(syntax)) lines = formatAsm(lines, unit);
  const out = src ? `${lines.join('\n')}\n` : '';
  return crlf ? out.replace(/\n/g, '\r\n') : out;
}
