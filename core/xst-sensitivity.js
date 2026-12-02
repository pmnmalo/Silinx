// XST's VHDL sources (#6869): XST 14.7, even in VHDL-200X, does not parse VHDL-2008's process(all) ("parse error,
// unexpected ALL"), which a VHDL-2008 drawing's HDL has in its combinational processes (#6820). The ISE build gives XST
// each process(all) with its sensitivity list written out: the signals the process reads (Silinx's elaboration of its
// entity, as its simulation makes the list), legal in VHDL-2008 as in VHDL-93. One line for one: XST's line numbers
// stay the source's. A process whose reads are not known (its entity not elaborated alone: a generic with no default,
// an error in it) is left as it is.

import { compile, elaborate } from './compile.js';
import { primitiveSources } from './unisim.js';

const ALL = /\bprocess\s*\(\s*all\s*\)/i;
const ALL_G = /\b(process\s*)\(\s*all\s*\)/ig;
// (comments out, their lines kept: an entity's name in a comment is none)
const uncommented = text => text.replace(/--[^\n]*/g, '');
const ARCHITECTURE = /\barchitecture\s+\w+\s+of\s+(\w+)\s+is\b/gi;

/** A project's files { path: text } as explicitSensitivity's sources: its HDL ones, their language by their extension. */
export const hdlOf = files => Object.entries(files).filter(([p]) => /\.(vhdl?|s?v)$/i.test(p))
  .map(([p, text]) => ({ path: p, lang: /\.vhdl?$/i.test(p) ? 'vhdl' : 'verilog', text: String(text) }));

/** Whether a VHDL text has a process(all) (its comments aside). */
export const hasProcessAll = text => ALL.test(uncommented(String(text ?? '')));

/**
 * The design's VHDL sources with an explicit sensitivity list in place of process(all): sources [{ path, lang, text,
 * vhdlStandard? }] (every source of the design, its components' too); a Map path -> its text for XST, the files changed
 * only.
 */
export function explicitSensitivity(sources) {
  const out = new Map();
  const todo = sources.filter(s => s.lang === 'vhdl' && hasProcessAll(s.text));
  if (!todo.length) return out;
  let lib;
  try { lib = compile([...primitiveSources(sources), ...sources]); } catch { return out; }
  const failed = d => d.severity === 'error';
  for (const s of todo) {
    if ((lib.errors || []).some(e => failed(e) && e.file === s.path)) continue;
    const lists = new Map();   // the process's line -> the names it reads, in their order
    for (const [, entity] of uncommented(s.text).matchAll(ARCHITECTURE)) {
      let des;
      try { des = elaborate(lib, entity); } catch { continue; }
      if ((des.diags || []).some(failed)) continue;
      for (const p of des.procs || []) {
        // (the entity's own processes: an instance's inside it is its own entity's, elaborated alone)
        if (p.sens !== 'all' || p.file !== s.path || String(p.inst?.path ?? '').includes('.') || !p.loc?.line) continue;
        const names = lists.get(p.loc.line) || [];
        for (const t of p.triggers || []) if (t.sig?.name && !names.some(n => n.toLowerCase() === t.sig.name.toLowerCase())) names.push(t.sig.name);
        lists.set(p.loc.line, names);
      }
    }
    const text = rewrite(s.text, lists);
    if (text !== s.text) out.set(s.path, text);
  }
  return out;
}

// each process(all) from its process's line on (a label's line, `name : process(all)`) given its list
function rewrite(text, lists) {
  const lines = text.split('\n');
  for (const [line, names] of lists) {
    if (!names.length) continue;
    for (let i = line - 1; i < lines.length && i < line + 2; i++) {
      const code = lines[i].replace(/--.*$/, '');
      if (!ALL.test(code)) continue;
      lines[i] = code.replace(ALL_G, (_, kw) => `${kw}(${names.join(', ')})`) + lines[i].slice(code.length);
      break;
    }
  }
  return lines.join('\n');
}
