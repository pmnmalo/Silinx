// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A MicroPython program's variables for a Simulate run's waves (#7070, after #6558's assembly ones and #6618's sketch's):
// its globals that change, found in its source as it is written, before it runs: a name assigned at its top level more
// than once, changed in place (`n += 1`), a top-level `for`'s variable, or declared `global` in a function (each a
// variable); a name assigned once (a constant, `led = Pin(2, Pin.OUT)`) is not one. The module's lines are its top
// level and its blocks' (a `while True:` loop's body), not a def's or a class's. Each is watched by its node as its
// program runs (core/esp32-python.js's trace: its value after each line, at its time), a wave of 1 bit when the program
// gives it only True or False, else of 32 (an int, two's complement; another type, or none yet, unknown). Isomorphic
// module, no DOM, no imports.

/** The most variables a program's waves show (its first ones, as written). */
export const PY_VARS_MAX = 32;

const NAME = '[A-Za-z_]\\w*';
// a line's assignment's targets (`a = `, `a, b = `, `a = b = `), its value after the last `=`; an augmented one (`a += `)
const ASSIGN = new RegExp(`^((?:\\(?\\s*${NAME}\\s*(?:,\\s*${NAME}\\s*)*,?\\s*\\)?\\s*=(?!=)\\s*)+)(.*)$`);
const AUGMENT = new RegExp(`^(${NAME})\\s*(?:\\+|-|\\*\\*?|//?|%|&|\\||\\^|<<|>>|@)=`);
const FOR = new RegExp(`^for\\s+\\(?\\s*(${NAME}(?:\\s*,\\s*${NAME})*)\\s*\\)?\\s+in\\b`);
const GLOBAL = new RegExp(`^global\\s+(${NAME}(?:\\s*,\\s*${NAME})*)\\s*(#.*)?$`);
const BOOL = /^(True|False)\s*(#.*)?$/;

/** The program `text`'s variables, in the order first written: [{ name, size (bytes: 1 a bool's, 4 an int's), bits (1
 *  or 32) }], at most PY_VARS_MAX; a name starting with _ left out (the node's own). */
export function pyVariables(text) {
  const seen = new Map();   // name -> { n (assignments), changed (in place, for, global), bool (only True / False so far) }
  const note = (name, { changed = false, bool = false } = {}) => {
    if (name.startsWith('_')) return;
    const s = seen.get(name) ?? { n: 0, changed: false, bool: true };
    s.n++;
    s.changed ||= changed;
    s.bool &&= bool;
    seen.set(name, s);
  };
  let depth = 0;
  const defs = [];   // (the def and class blocks the line is in: their indents)
  for (const raw of String(text).split('\n')) {
    const body = raw.trimStart(), indent = raw.length - body.length;
    if (depth === 0 && body && !body.startsWith('#')) {
      while (defs.length && indent <= defs.at(-1)) defs.pop();
      const g = GLOBAL.exec(body);
      if (g) for (const n of g[1].split(',')) note(n.trim(), { changed: true });
      else if (/^(?:async\s+)?(?:def|class)\b/.test(body)) defs.push(indent);
      // (the module's own lines: its top level and its blocks', a while's, an if's, not a function's)
      else if (!defs.length) {
        const f = FOR.exec(body), a = AUGMENT.exec(body), s = !a && ASSIGN.exec(body);
        if (f) for (const n of f[1].split(',')) note(n.trim(), { changed: true });
        else if (a) note(a[1], { changed: true });
        else if (s) for (const n of s[1].match(new RegExp(NAME, 'g'))) note(n, { bool: BOOL.test(s[2].trim()) });
      }
    }
    depth = Math.max(0, depth + (raw.replace(/#.*$/, '').match(/[([{]/g)?.length ?? 0) - (raw.replace(/#.*$/, '').match(/[)\]}]/g)?.length ?? 0));
  }
  return [...seen].filter(([, s]) => s.n > 1 || s.changed).slice(0, PY_VARS_MAX)
    .map(([name, s]) => (s.bool ? { name, size: 1, bits: 1 } : { name, size: 4, bits: 32 }));
}

/** A watched variable's value as its node says it (its decimal text, '' none or not an int) as its wave's: a number in
 *  its bits (an int's two's complement), null unknown. */
export function pyVarValue(text, bits) {
  if (text === '' || text == null || !/^-?\d+$/.test(String(text))) return null;
  return Number(BigInt.asUintN(bits, BigInt(text)));
}
