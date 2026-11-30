// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A data file's check (#6475): a JSON file's and a TOML file's syntax (CircuitPython's settings.toml), with the same
// messages in every browser and in Node (JSON.parse's differ between engines): their errors by line and column, a key set
// twice warned; in a settings.toml, what CircuitPython does not read (a table's keys, a triple-quoted string) warned. The
// editor's live check, Check Syntax and the MCP server's check_syntax of the file. Isomorphic module.

/** The data format of `path`: 'json', 'toml', or null. */
export const dataOf = (path) => (/\.json$/i.test(String(path ?? '')) ? 'json' : /\.toml$/i.test(String(path ?? '')) ? 'toml' : null);
/** Its name, as Check Syntax says it: "Analyzing JSON file …". */
export const dataName = (kind) => ({ json: 'JSON', toml: 'TOML' })[kind];

// a position's line and column (1-based) in `text`
function where(text, pos) {
  const before = text.slice(0, pos), line = (before.match(/\n/g) || []).length + 1;
  return { line, col: pos - before.lastIndexOf('\n') };
}
const shown = (c) => (c === undefined ? 'the end of the file' : `'${c}'`);

// ------------------------------------------------------------------ JSON (RFC 8259)
function jsonDiagnostics(text, file) {
  const out = [];
  let i = 0;
  const fail = (message, at = i) => { throw Object.assign(new Error(message), { at }); };
  const warn = (message, at) => out.push({ file, ...where(text, at), message, severity: 'warning' });
  const space = () => { while (/[ \t\r\n]/.test(text[i] ?? '')) i++; };
  const string = () => {
    const at = i++;
    let s = '';
    for (;;) {
      const c = text[i];
      if (c === undefined || c === '\n') fail('a string not closed: its \'"\' missing', at);
      if (c === '"') { i++; return s; }
      if (c === '\\') {
        const e = text[i + 1];
        if (e === 'u' ? !/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6)) : !'"\\/bfnrt'.includes(e ?? 'x')) fail(`not an escape of JSON: '\\${e ?? ''}'`);
        s += e === 'u' ? String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16)) : e;
        i += e === 'u' ? 6 : 2;
        continue;
      }
      if (c < ' ') fail('a control character in a string: write it as an escape (\\n, \\t)');
      s += c; i++;
    }
  };
  const value = () => {
    space();
    const c = text[i];
    if (c === '{') {
      i++; space();
      const keys = new Map();
      if (text[i] === '}') { i++; return; }
      for (;;) {
        space();
        if (text[i] !== '"') fail(text[i] === '}' ? 'a \',\' before \'}\': JSON has no trailing comma' : `a key (a string in double quotes) expected, not ${shown(text[i])}`);
        const at = i, k = string();
        if (keys.has(k)) warn(`the key '${k}' set twice (first at line ${where(text, keys.get(k)).line}): the last one is read`, at);
        else keys.set(k, at);
        space();
        if (text[i] !== ':') fail(`':' expected after the key '${k}', not ${shown(text[i])}`);
        i++; value(); space();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === '}') { i++; return; }
        fail(`',' or '}' expected, not ${shown(text[i])}`);
      }
    }
    if (c === '[') {
      i++; space();
      if (text[i] === ']') { i++; return; }
      for (;;) {
        space();
        if (text[i] === ']') fail('a \',\' before \']\': JSON has no trailing comma');
        value(); space();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === ']') { i++; return; }
        fail(`',' or ']' expected, not ${shown(text[i])}`);
      }
    }
    if (c === '"') { string(); return; }
    const m = /^(-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?|true|false|null)(?![\w.])/.exec(text.slice(i));
    if (m) { i += m[0].length; return; }
    if (c === "'") fail('a string in single quotes: JSON\'s are in double quotes');
    fail(c === undefined ? 'a value expected, not the end of the file' : `a value expected (a string, a number, an object, an array, true, false or null), not ${shown(c)}`);
  };
  try {
    space();
    if (i >= text.length) return out;   // (an empty file: nothing to check)
    value(); space();
    if (i < text.length) fail(`the file goes on after its value: ${shown(text[i])}`);
  } catch (e) {
    if (e.at === undefined) throw e;
    out.unshift({ file, ...where(text, e.at), message: e.message, severity: 'error' });
  }
  return out;
}

// ------------------------------------------------------------------ TOML (the key = value lines CircuitPython reads)
const BARE = /^[A-Za-z0-9_-]+$/;
const TOML_VALUE = /^("(?:[^"\\]|\\.)*"|'[^']*'|[+-]?(?:0x[0-9a-fA-F_]+|0o[0-7_]+|0b[01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?|inf|nan)|true|false|\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?|\[.*\]|\{.*\})$/;

function tomlDiagnostics(text, file) {
  const out = [], settings = /(^|\/)settings\.toml$/i.test(file), keys = new Map();
  const at = (severity, line, col, message) => out.push({ file, line, col, message, severity });
  let table = '', multi = null;   // (multi: a multi-line string's delimiter, while it is open)
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = n + 1, col = 1 + Math.max(0, raw.search(/\S/));
    if (multi) { if (raw.includes(multi)) multi = null; return; }
    const s = raw.replace(/^\s+/, '');
    if (!s || s.startsWith('#')) return;
    const head = /^\[\s*([^\]]+?)\s*\]\s*(#.*)?$/.exec(s);
    if (head) {
      table = head[1];
      if (settings) at('warning', line, col, `CircuitPython reads only the keys before the first table: those under [${table}] are not read`);
      return;
    }
    if (s.startsWith('[')) { at('error', line, col, 'a table\'s name not closed: its \']\' missing'); return; }
    const eq = s.indexOf('=');
    if (eq < 0) { at('error', line, col, 'not a line of TOML: a key = value, a [table] or a # comment'); return; }
    const key = s.slice(0, eq).trim(), rest = s.slice(eq + 1).trim();
    if (!key || !(BARE.test(key) || /^"[^"]*"$/.test(key) || /^[A-Za-z0-9_."-]+$/.test(key))) { at('error', line, col, `not a key: '${key}'`); return; }
    const full = table ? `${table}.${key}` : key;
    if (keys.has(full)) at('error', line, col, `the key '${key}' set twice (first at line ${keys.get(full)})`);
    else keys.set(full, line);
    // (the value, without a comment after it)
    const v = rest.replace(/^("(?:[^"\\]|\\.)*"|'[^']*'|[^#]*?)\s*(#.*)?$/, '$1').trim();
    if (!v) { at('error', line, col, `a value expected after '${key} ='`); return; }
    if (/^("""|''')/.test(rest)) {
      if (!rest.slice(3).includes(rest.slice(0, 3))) multi = rest.slice(0, 3);   // (closed on a later line)
      if (settings) at('warning', line, col, 'CircuitPython reads no triple-quoted string: write it on one line in "…"');
      return;
    }
    if (/^["']/.test(v) && !TOML_VALUE.test(v)) { at('error', line, col, `a string not closed: its ${v[0]} missing`); return; }
    if (!TOML_VALUE.test(v)) at('error', line, col, `not a value of TOML: ${v} (a string is in quotes)`);
  });
  return out;
}

/** The diagnostics of the data file `text` (the file `file`, of dataOf's kind `kind`): [{ file, line, col, message,
 *  severity }], in the file's order. */
export function checkData(text, file, kind) {
  const src = String(text ?? '');
  return kind === 'json' ? jsonDiagnostics(src, file) : tomlDiagnostics(src, file);
}
