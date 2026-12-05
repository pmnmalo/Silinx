// The project's Preferred Language changed (Design Properties, #1477): every drawing of the project (schematic, ASM
// chart, state diagram, truth table, Petri net, circuit) in that language, as when its editor's HDL language changes (#220):
// its HDL file, generated from it, made again in it and the file in the other language removed (drawings.js syncDrawingHdl);
// a drawing with errors gets the language, its HDL made in it once it has none. The HDL files written by hand stay
// as they are. A drawing given its own language in Source Properties (#2254, the project's sourceLanguage: { drawing:
// 'vhdl-93' | 'vhdl-2008' | 'verilog' }, #6801) keeps it.
import { api } from './api.js';
import { drawingInLanguage, isView, modelLanguage } from '/core/view-hdl.js';
import { S, findDoc, flushDoc } from './app.js';
import { saveProjectJson } from './design.js';
import { syncDrawingHdl, viewKind } from './drawings.js';
import { designState } from './state-design.js';
import { ownBench } from '/core/project-kind.js';

import { drawingChoice, fileLanguage, hdlLanguageOf, languageOf, sourceLanguageIn, withFileChoice } from '/core/preferred-language.js';
// Returns the drawings it changed.
// `only(path)`: a device's drawings alone (its folder's, #7192: its language changed in its Properties).
export async function drawingsInLanguage(lang, { only = null } = {}) {
  const changed = [];
  for (const f of Object.keys(designState.viewTexts || {})) {
    if (S.project.sourceLanguage?.[f] || ownBench(S.project, f) || (only && !only(f))) continue;   // (not the project's bench: no HDL, #6834, #6868)
    if (await drawingToLanguage(f, lang)) changed.push(f);
  }
  return changed;
}

// The drawing in that language; true when that changed it.
async function drawingToLanguage(f, lang) {
  const d = findDoc(`${viewKind(f)}:${f}`);
  const ed = d?.schEditor || d?.asmEditor || d?.ttEditor || d?.fsmEditor || d?.petriEditor || d?.circuitEditor;
  if (d) await flushDoc(d);   // (its last edits saved first)
  let r;
  try { r = drawingInLanguage(f, await api.readFile(S.project.name, f), lang); } catch { return false; }
  if (!r || r.model.base === 'hdl') return false;
  // the drawing in that language, its link as it is: syncDrawingHdl makes its HDL and links it
  const m = { ...r.model, generatedFile: r.from || undefined };
  const text = JSON.stringify(m, null, viewKind(f) === 'sch' ? 1 : 2);
  await api.writeFile(S.project.name, f, text);
  designState.viewTexts[f] = text;
  if (ed?.setDoc) ed.setDoc(m); else ed?.setModel?.(m);
  // (a table's schematic, when open, follows: #2257, this is now the only way to change the table's language)
  if (viewKind(f) === 'tt') (await import('./drawings-tt.js')).refreshTtSchematic(f, m);
  if (r.from && designState.schOwners?.[f] === r.from) await syncDrawingHdl(f);
  return true;
}

const preferred = () => hdlLanguageOf(S.project);

// What Source Properties offers for `path` (a drawing, its HDL file, or a VHDL file written by hand), one of the four
// choices (#6801, core/preferred-language.js SOURCE_LANGUAGES): { drawing, choice: '' (the project's) | 'vhdl-93' |
// 'vhdl-2008' | 'verilog' }, a VHDL file's { file, choice, vhdlOnly: its standard alone }; null for a source with no
// choice (Verilog written by hand, a drawing made from its HDL).
export async function sourceLanguageChoice(path) {
  const drawing = designState.hdlToSch?.[path] || (designState.viewTexts?.[path] !== undefined ? path : null);
  if (!drawing) return S.project.files?.find(f => f.path === path)?.lang === 'vhdl' ? { file: path, choice: fileLanguage(S.project, path), vhdlOnly: true } : null;
  const d = findDoc(`${viewKind(drawing)}:${drawing}`);
  if (d) await flushDoc(d);
  let m;
  try { m = JSON.parse(await api.readFile(S.project.name, drawing)); } catch { return null; }
  if (m.base === 'hdl') return null;
  return { drawing, choice: drawingChoice(S.project, drawing, modelLanguage(m)) };
}

// Source Properties' choice (#6801): the drawing in that language, or, '', in the project's and following it (a VHDL
// one's standard its HDL file's: core/preferred-language.js fileStandard).
export async function setSourceLanguage(drawing, choice) {
  const pj = S.project, own = { ...pj.sourceLanguage };
  if (choice) own[drawing] = choice; else delete own[drawing];
  if (Object.keys(own).length) pj.sourceLanguage = own; else delete pj.sourceLanguage;
  await saveProjectJson();
  await drawingToLanguage(drawing, sourceLanguageIn(S.project, choice));   // (its id: a VHDL-2008 one's process(all))
}

// A VHDL file's standard (Source Properties, #6801): its own ('vhdl-93', 'vhdl-2008'), or none ('') to follow the
// project's.
export async function setFileLanguage(file, choice) {
  const pj = S.project, next = withFileChoice(pj, file, choice);
  if (fileLanguage(next, file) === fileLanguage(pj, file)) return;
  pj.files = next.files;
  await saveProjectJson();
}

// A new source's Language kept (New Source's and the wizards', #6801), once written and the project reloaded: a
// drawing's own language, a VHDL file's own standard, the project reloaded again; nothing for the project's ('').
export async function keepLanguage(path, choice) {
  if (!S.project) return;
  // (a new drawing following a VHDL-2008 project: its model in it, process(all))
  if (!choice) { if (isView(path) && languageOf(S.project) === 'vhdl-2008' && await drawingToLanguage(path, 'vhdl-2008')) await (await import('./project.js')).reloadProject(); return; }
  if (isView(path)) await setSourceLanguage(path, choice);
  else await setFileLanguage(path, choice);
  await (await import('./project.js')).reloadProject();
}
