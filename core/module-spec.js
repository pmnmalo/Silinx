// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module's specification (#8707, the verification roadmap's phase 4, #8659: the AI verifies from the spec): what an
// assistant writes a test bench, assertions and a reference model from. The comments above the module (its header) and
// on its ports' and generics' lines, its ports and generics as declared, its clock and reset as their names say, the test
// benches that test it already, and the project's own texts (a lab's statement: its Markdown and text files). Its steps
// say how the work is then checked by Silinx: the bench's syntax, its run, its mutation score (core/mutation.js).
// Isomorphic: the MCP's module_spec (server/mcp-mutation.js).
//
//   moduleSpec(srcs, name, { texts })   { module, file, lang, header, ports, generics, clock, reset, benches, texts }
//   specLines(spec)                     its text, steps included

import { compile } from './compile.js';
import { benchUut } from './mutation.js';

// the project's texts given, at most this many characters in all (the first ones, by their paths' order)
const TEXTS_MAX = 6000;
const lc = s => String(s ?? '').toLowerCase();
// a clock's and a reset's names
const CLOCK_RE = /^(clk|clock|clk_in|clkin|mclk|sys_clk)$/i;
const RESET_RE = /^(rst|reset|rst_n|reset_n|nrst|areset|srst)$/i;

// a source line's comment (VHDL's `--`, Verilog's `//`), trimmed; '' for none
function commentOf(line, lang) {
  const at = line.indexOf(lang === 'vhdl' ? '--' : '//');
  return at < 0 ? '' : line.slice(at + 2).replace(/^[-=/*\s]+$/, '').trim();
}
// a declaration's own text: its line without its comment, trimmed of its separators
function declOf(line, lang) {
  let d = line.slice(0, (i => (i < 0 ? line.length : i))(line.indexOf(lang === 'vhdl' ? '--' : '//'))).trim().replace(/[;,]$/, '').replace(/^(port|generic)\s*\(\s*/i, '').trim();
  // (the list's closing parenthesis on the same line: `generic (N : natural := 9);`)
  const open = (d.match(/\(/g) || []).length, close = (d.match(/\)/g) || []).length;
  if (close > open) d = d.replace(/\)\s*$/, '').trim();
  return d;
}

// the comment block right above line `n` (1-based): library and use clauses, `timescale and blank lines skipped
function headerAbove(lines, n, lang) {
  const out = [];
  for (let i = n - 2; i >= 0; i--) {
    const t = lines[i].trim();
    if (!t || /^(library|use)\s/i.test(t) || /^`timescale\b/.test(t)) { if (out.length && !t) out.unshift(''); continue; }
    if (!t.startsWith(lang === 'vhdl' ? '--' : '//') && !/^\/\*|^\*/.test(t)) break;
    out.unshift(t.replace(/^(--|\/\/|\/\*+|\*\/?)\s?/, '').replace(/\*\/$/, '').trimEnd());
  }
  // (rules of `=` or `-` only dropped; blank lines at its ends too)
  const kept = out.filter(l => !/^[-=*/\s]+$/.test(l) || !l.trim());
  while (kept.length && !kept[0].trim()) kept.shift();
  while (kept.length && !kept.at(-1).trim()) kept.pop();
  return kept;
}

/** The specification of module `name` in the design `srcs` ([{ path, lang, text, role }]); `texts`: the project's own
 *  texts [{ path, text }]. { module, file, lang, header (the comment lines above it), ports [{ name, dir, decl, comment }],
 *  generics [{ name, decl, comment }], clock, reset (names, or null), benches (the test benches that test it), texts
 *  (cut to 6000 characters in all) }; null when it is no module of the design. */
export function moduleSpec(srcs, name, { texts = [] } = {}) {
  const lib = compile(srcs);
  const m = lib.modules.get(name) ?? [...lib.modules.values()].find(x => lc(x.name) === lc(name));
  const src = m && srcs.find(s => s.path === m.file);
  if (!m || m.kind === 'package' || !src || src.role === 'sim') return null;
  const lines = src.text.split('\n');
  const line = n => lines[(n ?? 1) - 1] ?? '';
  const ports = (m.ports || []).map((p) => {
    const l = line(p.loc?.line);
    // (the name as written: VHDL's names come lower-cased)
    const written = (l.match(new RegExp(`\\b${p.name}\\b`, 'i')) || [p.name])[0];
    return { name: written, dir: p.dir, decl: declOf(l, src.lang), comment: commentOf(l, src.lang) };
  });
  const generics = (m.params || []).filter(g => !g.local).map((g) => {
    const l = line(g.loc?.line);
    return { name: (l.match(new RegExp(`\\b${g.name}\\b`, 'i')) || [g.name])[0], decl: declOf(l, src.lang).replace(/^parameter\s+/i, ''), comment: commentOf(l, src.lang) };
  });
  const sims = srcs.filter(s => s.role === 'sim');
  const simFiles = new Set(sims.map(s => s.path));
  const benches = [...lib.modules.values()].filter(b => simFiles.has(b.file) && !(b.ports || []).length && lc(benchUut(srcs, b.name, lib)) === lc(m.name)).map(b => b.name).sort();
  let room = TEXTS_MAX;
  const kept = [];
  for (const t of [...texts].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    if (room <= 0) break;
    const text = t.text.length > room ? `${t.text.slice(0, room)}…` : t.text;
    kept.push({ path: t.path, text });
    room -= text.length;
  }
  return {
    module: m.name, file: m.file, lang: src.lang, header: headerAbove(lines, m.loc?.line ?? 1, src.lang), ports, generics,
    clock: ports.find(p => p.dir === 'in' && CLOCK_RE.test(p.name))?.name ?? null, reset: ports.find(p => p.dir === 'in' && RESET_RE.test(p.name))?.name ?? null,
    benches, texts: kept,
  };
}

/** A specification's text: the module's header, its generics and ports with their comments, its clock and reset, its
 *  benches, the project's texts, then the steps that write a bench from it and check it. */
export function specLines(s) {
  const lines = [`Specification of ${s.module} (${s.file}, ${s.lang === 'vhdl' ? 'VHDL' : 'Verilog'}):`];
  if (s.header.length) lines.push('Its header:', ...s.header.map(l => `  ${l}`));
  else lines.push('Its header: none (no comment above it: ask for its specification, or read its code).');
  const decl = x => `  ${x.decl}${x.comment ? `   ${s.lang === 'vhdl' ? '--' : '//'} ${x.comment}` : ''}`;
  if (s.generics.length) lines.push('Its generics:', ...s.generics.map(decl));
  lines.push('Its ports:', ...(s.ports.length ? s.ports.map(decl) : ['  none']));
  lines.push(`Its clock: ${s.clock ?? 'none found (a combinational module, or a clock of another name)'}; its reset: ${s.reset ?? 'none found'}.`);
  lines.push(`Its test benches: ${s.benches.length ? s.benches.join(', ') : 'none'}.`);
  for (const t of s.texts) lines.push(`The project's ${t.path}:`, ...t.text.split('\n').map(l => `  ${l}`));
  const sim = s.lang === 'vhdl' ? 'VHDL' : 'Verilog';
  lines.push('To verify it from this specification:',
    `  1. write a self-checking test bench in ${sim} (write_file under the device's sim/): drive its inputs as the specification says, and check each output it specifies with an assertion (assert … severity error, $error), not by printing it; end it (std.env.finish, $finish) after "TEST PASSED";`,
    '  2. check_syntax, then simulate it: it must pass on the design (no error, no failed assertion); a failure is a disagreement with the specification: report it, do not change the design to make the bench pass;',
    `  3. mutation (bench, module ${s.module}): each mutant that survives is a change the bench does not check; add the checks the specification asks for until only the equivalent ones survive;`,
    '  4. record it in the verification plan (verification_plan: an item of the module, its method directed or random, its check the bench and its least mutation score), then regression.');
  return lines;
}
