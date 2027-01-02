// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A source's symbols (#6518), for the text editor's Go to Definition and Go to Symbol: C's and C++'s (an Arduino
// sketch's too) functions, global variables, #define, struct, enum, union and typedef names at the file's top level; an
// assembly's labels and its .equ, .set and .def names; Python's def, class and global variables. Read line by line, as
// the editor shows them (not a compiler's parse): enough for a student's file. Isomorphic module, no imports.
//
//   symbolsOf(text, syntax)   // [{ name, kind, line, col }], in the file's order

const C_WORDS = new Set(['if', 'else', 'while', 'for', 'switch', 'return', 'do', 'case', 'sizeof', 'typedef', 'struct', 'enum', 'union']);

// the text with C's comments, strings and GCC's attributes (XC16's interrupts': __attribute__((interrupt))) blanked
// (their length kept: lines and columns stay)
function blankC(text) {
  return text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|__attribute__\s*\(\([^\n]*?\)\)/g, (m) => m.replace(/[^\n]/g, ' '));
}

function cSymbols(text) {
  const out = [], src = blankC(text), lines = src.split('\n');
  let depth = 0;
  lines.forEach((line, i) => {
    const n = i + 1, top = depth === 0;
    let m;
    if ((m = /^\s*#\s*define\s+([A-Za-z_]\w*)/.exec(text.split('\n')[i] ?? ''))) out.push({ name: m[1], kind: 'macro', line: n, col: m.index + m[0].length - m[1].length + 1 });
    else if (top && (m = /^\s*(?:typedef\s+)?(struct|enum|union)\s+([A-Za-z_]\w*)/.exec(line))) out.push({ name: m[2], kind: m[1], line: n, col: line.indexOf(m[2]) + 1 });
    else if (top && (m = /^\s*typedef\b[^;]*?\b([A-Za-z_]\w*)\s*;/.exec(line))) out.push({ name: m[1], kind: 'type', line: n, col: line.lastIndexOf(m[1]) + 1 });
    else if (top && (m = /^\s*(?:[A-Za-z_][\w:<>]*[\s*&]+)+?([A-Za-z_]\w*)\s*\(/.exec(line)) && !C_WORDS.has(m[1]) && !/^\s*(return|else)\b/.test(line)) {
      // (a definition: its parameters' ')' then its body's '{', on this line or the next ones; a prototype's ';' not)
      const after = [line.slice(m.index + m[0].length), ...lines.slice(i + 1, i + 4)].join('\n');
      let open = 1, j = 0;
      for (; j < after.length && open; j++) open += after[j] === '(' ? 1 : after[j] === ')' ? -1 : 0;
      if (!open && /^\s*(const\s*)?\{/.test(after.slice(j))) out.push({ name: m[1], kind: 'function', line: n, col: line.indexOf(m[1]) + 1 });
    } else if (top && (m = /^\s*(?:(?:static|volatile|const|extern|unsigned|signed)\s+)*[A-Za-z_]\w*[\s*]+([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*(?:=|;|,)/.exec(line)) && !C_WORDS.has(m[1]) && !/^\s*(return|else|typedef)\b/.test(line)) {
      out.push({ name: m[1], kind: 'variable', line: n, col: line.indexOf(m[1], line.search(/\S/)) + 1 });
    }
    for (const ch of line) depth += ch === '{' ? 1 : ch === '}' ? -1 : 0;
    if (depth < 0) depth = 0;
  });
  return out;
}

function asmSymbols(text) {
  const out = [];
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/;.*$/, ''), n = i + 1;
    let m;
    if ((m = /^\s*([A-Za-z_.$][\w.$]*):/.exec(line))) out.push({ name: m[1], kind: 'label', line: n, col: line.indexOf(m[1]) + 1 });
    if ((m = /^\s*\.(equ|set|def)\s+([A-Za-z_][\w.$]*)\s*[=,]/i.exec(line))) out.push({ name: m[2], kind: m[1].toLowerCase() === 'def' ? 'register' : 'constant', line: n, col: line.indexOf(m[2]) + 1 });
  });
  return out;
}

function pythonSymbols(text) {
  const out = [];
  text.split('\n').forEach((line, i) => {
    const n = i + 1;
    let m;
    if ((m = /^(\s*)(?:async\s+)?def\s+([A-Za-z_]\w*)/.exec(line))) out.push({ name: m[2], kind: m[1] ? 'method' : 'function', line: n, col: line.indexOf(m[2]) + 1 });
    else if ((m = /^(\s*)class\s+([A-Za-z_]\w*)/.exec(line))) out.push({ name: m[2], kind: 'class', line: n, col: line.indexOf(m[2]) + 1 });
    else if ((m = /^([A-Za-z_]\w*)(?:\s*,\s*[A-Za-z_]\w*)*\s*=(?!=)/.exec(line))) {
      for (const name of line.slice(0, line.indexOf('=')).split(',').map((s) => s.trim())) out.push({ name, kind: 'variable', line: n, col: line.indexOf(name) + 1 });
    }
  });
  return out;
}

const READERS = { c: cSymbols, cpp: cSymbols, arduino: cSymbols, 'asm-avr': asmSymbols, 'asm-avr-gnu': asmSymbols, 'asm-pic24': asmSymbols, 'asm-msp430': asmSymbols, 'asm-mips': (text) => asmSymbols(text.replace(/#.*$/gm, '')), python: pythonSymbols };

/** Whether the language `syntax` (core/editor-langs.js's) has symbols here. */
export const hasSymbols = (syntax) => Object.hasOwn(READERS, syntax);

/** The symbols of the source `text` in the language `syntax`: [{ name, kind, line, col }] (1-based), in the file's
 *  order, the first of a name repeated kept first; [] for a language with none here. */
export function symbolsOf(text, syntax) {
  return hasSymbols(syntax) ? READERS[syntax](String(text ?? '').replace(/\r\n?/g, '\n')) : [];
}
