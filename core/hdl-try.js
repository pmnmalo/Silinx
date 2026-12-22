// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The module an HDL source's Try it tries (#9243, #7785): the code editor's (web/js/try-hdl.js: its RTL schematic opened with
// Try it on). Isomorphic: the MCP's try_it chooses it the same way.

/** The module of the file `path` its Try it tries, of the project's `modules` ([{ name, file, line, role }], no package): the one
 *  the line `line` is in (1-based; null: none), else the one named as the file, else the file's last (the ones it uses come
 *  before it). { module: its name } or { reason: why there is none }. */
export function moduleToTry(modules, path, line = null) {
  const file = String(path).split('/').pop(), own = modules.filter((m) => m.file === path).sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  if (!own.length) return { reason: `${file} has no module to try: a package, or a file with errors (Check Syntax says them)` };
  const at = line == null ? null : own.filter((m) => m.line != null && m.line <= line).at(-1);
  const m = at ?? own.find((x) => x.name.toLowerCase() === file.replace(/\.\w+$/, '').toLowerCase()) ?? own.at(-1);
  return m.role === 'sim' ? { reason: `${m.name} is a test bench: it is run by Simulate` } : { module: m.name };
}
