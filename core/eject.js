// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Eject (#7193, the project model #7189's phase 5): a drawing's generated HDL file becomes a source of its own, a variant no
// longer tied to the drawing. Its module is named `<module>_copy` (`_copy2`… when that name is taken: the maintainer,
// #7189), the user renaming it at will; its file beside the drawing's HDL, named after it; its text the generated one with
// its module renamed (core/rename.js) and without the line that ties it to the drawing (core/hdl-cache.js's silinx-sync),
// one line at its head saying where it came from. The drawing and its own HDL file stay as they are. A CPU node's drawing's
// C, C++ or MicroPython the same, in its own language (#7725). The interface's Eject (web/js/eject-ui.js) and the MCP's
// eject alike. Isomorphic.
import { readStamp } from './hdl-cache.js';
import { renameModuleInSource } from './rename.js';
import { escRegExp } from './escape.js';

/** The module name an ejected `module` takes: `<module>_copy`, else `_copy2`, `_copy3`… free of `taken` (the project's
 *  module names, any case). */
export function ejectName(module, taken = []) {
  const used = new Set(taken.map((t) => String(t).toLowerCase()));
  for (let i = 1; ; i++) { const n = `${module}_copy${i > 1 ? i : ''}`; if (!used.has(n.toLowerCase())) return n; }
}

/**
 * The generated HDL `text` of the module `module` (its file `path`, `lang` 'vhdl' or 'verilog': a .sv file's SystemVerilog, made from `drawing`)
 * ejected: { path (its new file, beside `path`, named after its module), module (its name), text }, or { error } (a file
 * that is no drawing's HDL: none to eject). `taken`: the project's module names; `files`: its paths (a file of that name
 * already there: the next name).
 */
export function ejectHdl({ path, text, lang, module, drawing, taken = [], files = [] }) {
  if (!path || !module || !drawing) return { error: `${path ?? '?'}: no drawing's HDL to eject` };
  const dir = String(path).includes('/') ? String(path).replace(/\/[^/]*$/, '/') : '';
  // (a CPU node's drawing's code, #7725: in its own language, its extension and its comments kept)
  const code = /\.(c|cpp|py)$/i.exec(String(path))?.[1].toLowerCase();
  if (code) return ejectCode({ path, text, code, module, drawing, dir, taken, files });
  // (a SystemVerilog drawing's .sv kept, #8034)
  const ext = lang === 'verilog' ? (/\.sv$/i.test(String(path)) ? '.sv' : '.v') : '.vhd';
  const lc = new Set(files.map((f) => String(f).toLowerCase()));
  let name = ejectName(module, taken);
  while (lc.has(`${dir}${name}${ext}`.toLowerCase())) name = ejectName(module, [...taken, name]);
  const c = lang === 'verilog' ? '//' : '--';
  const body = renameModuleInSource(readStamp(text).body, lang, module, name);
  return { path: `${dir}${name}${ext}`, module: name, text: `${c} ${name}: ejected from ${drawing}'s HDL (${path}): a source of its own, no longer made from it\n${body}` };
}

// a CPU node's drawing's code (`code` its extension: c, cpp or py) ejected (#7725): its file `<module>_copy.<ext>` beside it,
// its C's names that its module prefixes (<module>_init, <module>_tick, <module>_State) renamed, so that both build in the
// node; a MicroPython program's own (its module its file's name); without its silinx-sync line (#7647); its first line
// saying where it came from, in its language's comment
function ejectCode({ path, text, code, module, drawing, dir, taken, files }) {
  const ext = `.${code}`, lc = new Set(files.map((f) => String(f).toLowerCase()));
  let name = ejectName(module, taken);
  while (lc.has(`${dir}${name}${ext}`.toLowerCase())) name = ejectName(module, [...taken, name]);
  const c = code === 'py' ? '#' : '//';
  // (the project's RegExp escape, #4772, #7767)
  const body = readStamp(text).body, renamed = code === 'py' ? body : body.replace(new RegExp(`\\b${escRegExp(module)}_`, 'g'), `${name}_`);
  return { path: `${dir}${name}${ext}`, module: name, code: true, text: `${c} ${name}: ejected from ${drawing}'s code (${path}): a source of its own, no longer made from it\n${renamed}` };
}

/** What an Eject did, said (the interface's console and the MCP's text): `file` ejected as `r` (ejectHdl's), its module
 *  renamed by `renameHow` (Rename…, rename_module); a CPU drawing's code (#7725) its own, its names renamed. */
export const ejectedText = (file, r, drawing, renameHow) => (r.code
  ? `${file} ejected as ${r.path}: a source of its own, no longer made from ${drawing}, its names ${r.module}_… so that both build.`
  : `${file} ejected as ${r.path}: the module ${r.module}, a source of its own, no longer made from ${drawing} (${renameHow}).`);
