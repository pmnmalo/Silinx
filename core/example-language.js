// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA example made in the Preferred Language the user chose (#7930): New Project's (its board and language kept when
// an example is chosen, never the example's written over them) and the MCP's new_project_from_example's `language`. The
// project takes the language; its drawings follow it, their HDL made again in it (core/drawing-sync.js
// drawingsInLanguage, as Design Properties' language does, #1477); its HDL written by hand stays as the example has it,
// a VHDL file in the example's own standard (its files entry's vhdlStandard, #6801: a VHDL-2008 example's still analysed
// in VHDL-2008 in a VHDL-93 project). The console says what was made again and what stays.
import { drawingsInLanguage } from './drawing-sync.js';
import { VIEW_RE, drawnHdlPath, modelLanguage } from './view-hdl.js';
import { hdlOf, languageName, modelLanguageId, languageOf, vhdlStandard, withLanguage } from './preferred-language.js';

const HDL = /^(vhdl|verilog)$/;

// a files entry's language (LANGUAGE_IDS): Verilog, or VHDL in its own standard, else the project's
const entryLanguage = (pj, f) => (f.lang === 'verilog' ? (/\.sv$/i.test(f.path) ? 'systemverilog' : 'verilog') : `vhdl-${f.vhdlStandard === '2008' || f.vhdlStandard === '93' ? f.vhdlStandard : vhdlStandard(pj)}`);

// the HDL files the project's drawings make (their generatedFile, else where a drawing's HDL goes): not written by hand
async function drawnFiles(P, name) {
  const out = new Set();
  for (const f of (await P.fileTree(name)).filter((p) => VIEW_RE.test(p))) {
    try {
      const m = JSON.parse(await P.readFile(name, f));
      if (m.generatedFile) out.add(m.generatedFile);
      if (m.name) out.add(drawnHdlPath(f, m.name, modelLanguage(m) === 'verilog' ? modelLanguageId(m, 'verilog') : 'vhdl'));
    } catch { /* not a drawing's JSON */ }
  }
  return out;
}

/** The project `name` (store `P`: readProject, fileTree, readFile, writeFile, updateProject), just made from the example
 *  `example`, in the Preferred Language `lang` (LANGUAGE_IDS). Its drawings made again in it (`hooks`:
 *  drawingsInLanguage's). Returns { lines: the console's, info first then the drawings' messages, warnings: those of
 *  them that are warnings }; no line when `lang` is the example's own. */
export async function exampleInLanguage(P, name, lang, { example, ...hooks } = {}) {
  const pj = await P.readProject(name), own = languageOf(pj);
  if (lang === own) return { lines: [], warnings: [] };
  const drawn = await drawnFiles(P, name);
  const byHand = (pj.files || []).filter((f) => f && HDL.test(f.lang) && !drawn.has(f.path));
  // (its VHDL written by hand in the example's standard, its own, when the project's is another)
  const std = vhdlStandard(pj), keep = new Set(hdlOf(lang) === 'vhdl' && lang !== `vhdl-${std}` ? byHand.filter((f) => f.lang === 'vhdl' && !f.vhdlStandard).map((f) => f.path) : []);
  await P.updateProject(name, (p) => {
    const next = withLanguage(p, lang);   // (Verilog: the example's VHDL standard kept, a VHDL source added's)
    next.files = (next.files || []).map((f) => (f && keep.has(f.path) ? { ...f, vhdlStandard: std } : f));
    return next;
  });
  const r = await drawingsInLanguage(P, name, lang, hooks);
  const now = await P.readProject(name);
  // (what stays in another language than the project's, by language)
  const others = new Map();
  for (const f of (now.files || []).filter((x) => x && HDL.test(x.lang) && byHand.some((b) => b.path === x.path))) {
    const l = entryLanguage(now, f);
    if (l !== lang) others.set(l, [...(others.get(l) || []), f.path]);
  }
  const lines = [`${name}: made from the example ${example} in ${languageName(lang)}, the project's Preferred Language (the example's own: ${languageName(own)})${r.changed.length ? `; ${r.changed.length} drawing(s) made again in it` : ''}.`];
  if (others.size) lines.push(`${name}: its HDL written by hand stays as the example has it: ${[...others].map(([l, files]) => `${files.join(', ')} in ${languageName(l)}`).join('; ')}; new sources are ${languageName(lang)}.`);
  lines.push(...r.messages);
  return { lines, warnings: r.messages.filter((m) => /^WARNING/.test(m)) };
}
