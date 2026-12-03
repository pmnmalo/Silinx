// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
//
// A VHDL source written as XST takes it (#6738), for the comparison with ISE's projects (run.mjs --sizes, built by
// both flows): an out port the architecture reads (VHDL-2008; HDLParsers:1401 "Object o_TX_Ready of mode OUT can not
// be read" in XST's VHDL-93) becomes a signal of the architecture, `<port>_xst`, which the port is driven from. A source
// whose architectures read no out port is returned as it is.
// A design's own library (#6892: neorv32's `library neorv32; use neorv32.neorv32_package.all;`, `entity neorv32.x`)
// becomes `work`, where ISE's project puts every source (HDLParsers:3317 "Library neorv32 cannot be found").

// the text with its comments (-- …, not in a string) blanked, the offsets kept
const mask = text => text.replace(/"[^"\n]*"|--[^\n]*/g, s => (s[0] === '"' ? s : ' '.repeat(s.length)));

/** An entity's out ports: [{ name, type }] (the type's text as declared). */
function outPorts(m, text, entity) {
  const head = m.slice(entity.index).match(/\bport\s*\(/i);
  if (!head) return [];
  const open = entity.index + head.index + head[0].length - 1;
  let depth = 0, close = -1;
  for (let i = open; i < m.length; i++) {
    if (m[i] === '(') depth++;
    else if (m[i] === ')' && --depth === 0) { close = i; break; }
  }
  const ports = [];
  let start = open + 1;
  depth = 0;
  for (let i = open + 1; i <= close; i++) {
    if (m[i] === '(') depth++;
    else if (m[i] === ')' && i < close) depth--;
    else if ((m[i] === ';' && depth === 0) || i === close) {
      const decl = m.slice(start, i).match(/^\s*([\w\s,]+?)\s*:\s*out\b\s*([\s\S]+?)\s*(?::=[\s\S]*)?$/i);
      if (decl) for (const n of decl[1].split(',')) ports.push({ name: n.trim(), type: decl[2].trim() });
      start = i + 1;
    }
  }
  return ports;
}

/** The source with its architectures' reads of an out port made through a signal (as it is when none reads one). */
export function outPortReadsForXst(text) {
  const m = mask(text), edits = [];
  for (const entity of m.matchAll(/\bentity\s+(\w+)\s+is\b/gi)) {
    const ports = outPorts(m, text, entity);
    if (!ports.length) continue;
    for (const arch of m.matchAll(new RegExp(`\\barchitecture\\s+\\w+\\s+of\\s+${entity[1]}\\s+is\\b`, 'gi'))) {
      // the architecture: up to its last end before the next unit (or the file's end)
      const from = arch.index + arch[0].length;
      const next = m.slice(from).search(/\b(entity|architecture|package|configuration)\s+\w+\s+(is|of)\b/i);
      const unit = m.slice(from, next < 0 ? m.length : from + next);
      const end = [...unit.matchAll(/\bend\b[^;]*;/gi)].at(-1);
      if (!end) continue;
      // a read: an occurrence that is not a signal assignment's target (after ; begin then else => loop generate or a label)
      // nor a component's port of the same name (name : out …, name, other : out …), nor in a port map (a formal, name =>; an actual, => name,
      // taken as an instance's output)
      const read = p => [...unit.matchAll(new RegExp(`(?<![\\w.'])${p.name}\\b`, 'gi'))].some(o => {
        const after = unit.slice(o.index + p.name.length);
        if (/^\s*(,[\w\s,]*)?:(?!=)|^\s*=>/.test(after) || (/=>\s*$/.test(unit.slice(0, o.index)) && /^\s*[,)]/.test(after))) return false;
        // a target's selectors: its fields, then one span of indexes and slices, then fields (#6833: one group per index
        // backtracked exponentially on a read followed by many ')(')
        const target = /(;|\bbegin|\bthen|\belse|=>|\bloop|\bgenerate|\bselect|:)\s*$/i.test(unit.slice(0, o.index))
          && /^\s*(\.\w+)*(\([^;]*\)(\.\w+)*)?\s*<=/.test(after);
        return !target;
      });
      const reads = ports.filter(read);
      if (!reads.length) continue;
      for (const p of reads) {
        for (const o of unit.matchAll(new RegExp(`(?<![\\w.'])${p.name}\\b(?!\\s*((,[\\w\\s,]*)?:(?!=)|=>))`, 'gi'))) edits.push([from + o.index, from + o.index + p.name.length, `${p.name}_xst`]);
      }
      edits.push([from, from, `\n  -- read by the architecture: a signal for XST (VHDL-93: an out port cannot be read)\n${reads.map(p => `  signal ${p.name}_xst : ${p.type};`).join('\n')}`]);
      edits.push([from + end.index, from + end.index, `${reads.map(p => `${p.name} <= ${p.name}_xst;`).join('\n  ')}\n`]);
    }
  }
  if (!edits.length) return text;
  return edits.sort((a, b) => b[0] - a[0] || a[1] - b[1]).reduce((t, [s, e, r]) => t.slice(0, s) + r + t.slice(e), text);
}

// the libraries a source does not name as its own: the language's, Xilinx's and work
const KNOWN_LIBRARIES = new Set(['ieee', 'std', 'work', 'unisim', 'unimacro', 'xilinxcorelib', 'simprim']);

/** The source with the design's own libraries (those of its library clauses that are not ieee, std, work, Xilinx's)
 *  read as work: their clauses dropped, their selected names (use x.p.all, entity x.e, x.p.c) made work's. */
export function librariesForXst(text) {
  const m = mask(text), own = new Set(), edits = [];
  for (const c of m.matchAll(/\blibrary\s+([\w\s,]+);/gi)) {
    const names = c[1].split(',').map(n => n.trim()).filter(Boolean);
    const kept = names.filter(n => KNOWN_LIBRARIES.has(n.toLowerCase()));
    if (kept.length === names.length) continue;
    for (const n of names) if (!KNOWN_LIBRARIES.has(n.toLowerCase())) own.add(n.toLowerCase());
    edits.push([c.index, c.index + c[0].length, kept.length ? `library ${kept.join(', ')};` : '']);
  }
  if (!own.size) return text;
  // (in the code only: a string's text as it is)
  for (const o of m.replace(/"[^"\n]*"/g, q => ' '.repeat(q.length)).matchAll(/(?<![\w.'])(\w+)(?=\s*\.\s*\w)/g)) if (own.has(o[1].toLowerCase())) edits.push([o.index, o.index + o[1].length, 'work']);
  return edits.sort((a, b) => b[0] - a[0]).reduce((t, [s, e, r]) => t.slice(0, s) + r + t.slice(e), text);
}

/** A VHDL source as XST takes it: its own libraries as work, its out ports read through signals. */
export const vhdlForXst = text => outPortReadsForXst(librariesForXst(text));
