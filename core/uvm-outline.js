// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The list of a project's modules when a test bench uses Accellera's UVM library (#9327): the Design pane's, the
// Simulation tab's and the MCP's project_info need each module's name, ports and instances alone, so the library is
// neither downloaded nor read for them (core/uvm-lib.js's withUvm adds it to a check or a run). Compiled without it, such
// a file has no unit at all: its macros are undefined and its classes' names unknown. Here its `uvm_… macros are blanked
// (each file's lines kept) and the names it takes from uvm_pkg declared as empty classes. Never for a check nor a run:
// what the library would say of the file is not said.
//
// Isomorphic ES module, no DOM.
import { compile, langOfPath } from './compile.js';

const PKG = 'uvm/silinx_uvm_names.sv';
const USES = /`include\s+"uvm_macros\.svh"|\bimport\s+uvm_pkg\s*::|\buvm_pkg\s*::/;
const isVerilog = s => (s.lang || langOfPath(s.path)) === 'verilog' || /\.svh?$/i.test(s.path);

// the end of the macro's arguments whose '(' is at `i` (its strings and comments skipped); the text's end when not closed
function argsEnd(text, i) {
  const token = /"(?:\\[\s\S]|[^"\\])*"|\/\/.*|\/\*[\s\S]*?\*\/|[()]/g;
  token.lastIndex = i;
  let depth = 0;
  for (let m; (m = token.exec(text));) {
    if (m[0] === '(') depth++;
    else if (m[0] === ')' && !--depth) return token.lastIndex;
  }
  return text.length;
}

/** A source's text with UVM's macros blanked, its lines kept: a `uvm_… with its arguments an empty statement, a `UVM_…
 *  value 1, uvm_macros.svh's include nothing; `own`: the macros the project defines, left. */
export function blankUvmMacros(text, own = new Set()) {
  const macro = /"(?:\\[\s\S]|[^"\\\n])*"|\/\/.*|\/\*[\s\S]*?\*\/|`((?:uvm|UVM)_\w+)/g;
  text = text.replace(/`include\s+"uvm_macros\.svh"/g, '');
  let out = '', at = 0;
  for (let m; (m = macro.exec(text));) {
    if (!m[1] || own.has(m[1])) continue;
    out += text.slice(at, m.index);
    at = macro.lastIndex;
    if (m[1] === 'uvm_file') out += '""';
    else if (m[1] === 'uvm_line' || m[1].startsWith('UVM_')) out += '1';
    else {
      const open = /^[ \t]*\(/.exec(text.slice(at));
      const end = open ? argsEnd(text, at + open[0].length - 1) : at;
      out += `;${(text.slice(at, end).match(/\\?\r?\n/g) || []).join('')}`;
      at = end;
    }
    macro.lastIndex = at;
  }
  return out + text.slice(at);
}

/** The library (core/compile.js) of the sources for a list of their modules: compile's own when none uses UVM, or when
 *  the library is among them. */
export function compileForList(srcs) {
  const used = srcs.some(s => isVerilog(s) && USES.test(s.text ?? ''));
  if (!used || srcs.some(s => /\bpackage\s+(?:automatic\s+|static\s+)?uvm_pkg\b/.test(s.text ?? '') || s.path.endsWith('/uvm_pkg.sv'))) return compile(srcs);
  const mine = srcs.filter(isVerilog), own = new Set(), names = new Set();
  for (const s of mine) {
    for (const m of String(s.text).matchAll(/`define\s+(\w+)/g)) own.add(m[1]);
    for (const m of String(s.text).matchAll(/(?<![`\w])uvm_\w+/g)) if (m[0] !== 'uvm_pkg') names.add(m[0]);
  }
  const text = `package uvm_pkg;\n${[...names].map(n => `class ${n}; endclass\n`).join('')}endpackage\n`;
  const lib = compile([{ path: PKG, lang: 'verilog', text, role: 'library' }, ...srcs.map(s => (isVerilog(s) ? { ...s, text: blankUvmMacros(String(s.text), own) } : s))]);
  // (the project's alone: not the names' package, each file's text as written)
  lib.packages.delete('uvm_pkg');
  lib.parsed = lib.parsed.filter(p => p.file !== PKG);
  const written = new Map(srcs.map(s => [s.path, s.text]));
  for (const p of lib.parsed) if (written.has(p.file)) p.text = written.get(p.file);
  return lib;
}
