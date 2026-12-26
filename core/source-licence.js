// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The licences a design's HDL files name in their comments (#11129): a project exported for others to read gets no licence file
// over a file that has one of its own. Only what a comment says is read: a file with none is its author's, who knows it.
//
//   sourceLicences(sources) = [{ file, line, licence }]   one for each licence a file names; licence: as the file writes it
// Isomorphic (no DOM, no Node APIs).

const NAMES = [
  /\bSPDX-License-Identifier:\s*([^\s*]+(?:\s+(?:AND|OR|WITH)\s+[^\s*]+)*)/i,
  /\b((?:A|L)?GPL[- ]?(?:v|version )?\d(?:\.\d)?(?:-only|-or-later|\+)?)(?![\w.]*\w)/i,
  /\b(GNU (?:Lesser |Library |Affero )?General Public Licen[cs]e)\b/i, /\b((?:A|L)?GPL)\b/,
  /\b(Apache(?: Software)? Licen[cs]e)\b/i, /\b(Apache-2\.0)\b/, /\b(MIT Licen[cs]e)\b/i, /\b(BSD(?:[- ]\d-Clause)?(?: Licen[cs]e)?)\b/, /\b(CERN[- ]OHL[-\w.]*)/i,
  /\b(Mozilla Public Licen[cs]e|MPL-2\.0)\b/i, /\b(Solderpad[\w .]*?Licen[cs]e)\b/i, /\b(Creative Commons[\w -]*|CC-BY[-\w.]*|CC0[-\w.]*)/i,
  /(Permission is hereby granted, free of charge)/i, /(Redistribution and use in source and binary forms)/i, /\b(freeware|public domain|all rights reserved)\b/i,
];
/** The text of a line's comment (`inside`: a block comment is open), and whether one is open after it. */
function commentOf(text, lang, inside) {
  let out = '';
  for (let s = text; s;) {
    if (inside) { const e = s.indexOf('*/'); out += e < 0 ? s : s.slice(0, e); if (e < 0) return { out, inside: true }; s = s.slice(e + 2); inside = false; continue; }
    const m = (lang === 'vhdl' ? /"(?:[^"]|"")*"|--|\/\*/ : /"(?:[^"\\]|\\.)*"|\/\/|\/\*/).exec(s);
    if (!m) break;
    s = s.slice(m.index + m[0].length);
    if (m[0] === '/*') inside = true;
    else if (m[0][0] !== '"') { out += s; break; }
    out += ' ';
  }
  return { out, inside };
}

export function sourceLicences(sources) {
  const found = [];
  for (const { path: file, lang, text } of sources) {
    if (file.startsWith('<')) continue;
    let inside = false;
    text.split('\n').forEach((s, i) => {
      const c = commentOf(s, lang, inside);
      inside = c.inside;
      const licence = NAMES.map(re => re.exec(c.out)?.[1]?.trim()).find(Boolean);
      if (licence && !found.some(x => x.file === file && x.licence.toLowerCase() === licence.toLowerCase())) found.push({ file, line: i + 1, licence });
    });
  }
  return found;
}
/** Whether a licence's name is the Apache License 2.0's. */
export const isApache = licence => /^apache(-2\.0|( software)? licen[cs]e)$/i.test(licence);
