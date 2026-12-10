// The project's Preferred Language changed (Design Properties, #1477): every drawing of the project (schematic, ASM
// chart, state diagram, truth table, Petri net, circuit) in that language, as when its editor's HDL language changes (#220):
// its HDL file, generated from it, made again in it and the file in the other language removed (drawings.js syncDrawingHdl);
// a drawing with errors gets the language, its HDL made in it once it has none. The HDL files written by hand stay
// as they are. A drawing given its own language in Source Properties (#2254, the project's sourceLanguage: { drawing:
// 'vhdl-93' | 'vhdl-2008' | 'verilog' }, #6801) keeps it.
//
// The conversion is core/drawing-sync.js's (drawingsInLanguage, setSourceLanguage: the MCP's preferred_language and
// set_source_properties', #6272) on the page's store; the interface adds its editors: each one's last edits saved first,
// its drawing shown in its language, its HDL made again where the user works (drawings.js syncDrawingHdl).
import { api } from './api.js';
import { isView, modelLanguage } from '/core/view-hdl.js';
import { S, findDoc, flushDoc } from './app.js';
import { saveProjectJson } from './design.js';
import { syncDrawingHdl, viewKind } from './drawings.js';
import { designState } from './state-design.js';
import { pageStore } from './page-store.js';

import { drawingChoice, fileLanguage, modelLanguageId, hdlLanguageOf, hdlOf, languageOf, pathDeviceLanguage, withFileChoice } from '/core/preferred-language.js';

// the interface's part of a drawing's conversion (core/drawing-sync.js drawingToLanguage's hooks)
const HOOKS = {
  // (its editor's last edits saved first)
  async before(f) { const d = findDoc(`${viewKind(f)}:${f}`); if (d) await flushDoc(d); },
  // (its editor and the design given the drawing in its language)
  async written(f, m, text) {
    designState.viewTexts ||= {};
    designState.viewTexts[f] = text;
    const d = findDoc(`${viewKind(f)}:${f}`);
    const ed = d?.schEditor || d?.asmEditor || d?.ttEditor || d?.fsmEditor || d?.petriEditor || d?.circuitEditor;
    if (ed?.setDoc) ed.setDoc(m); else ed?.setModel?.(m);
    // (a table's schematic, when open, follows: #2257, this is now the only way to change the table's language)
    if (viewKind(f) === 'tt') (await import('./drawings-tt.js')).refreshTtSchematic(f, m);
  },
  // (its HDL made again, its outcome where the user works: its editor, its banner, the console)
  sync: f => syncDrawingHdl(f),
};

// Returns the drawings it changed.
// `only(path)`: a device's drawings alone (its folder's, #7192: its language changed in its Properties).
export async function drawingsInLanguage(lang, { only = null } = {}) {
  const { drawingsInLanguage: inLanguage } = await import('/core/drawing-sync.js');
  return (await inLanguage(pageStore(), S.project.name, lang, { only, ...HOOKS })).changed;
}

// The drawing `f` alone in that language (a new drawing following a VHDL-2008 project); true when that changed it.
const drawingToLanguage = async (f, lang) => (await drawingsInLanguage(lang, { only: p => p === f })).includes(f);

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
  return { drawing, choice: drawingChoice(S.project, drawing, modelLanguage(m) === 'verilog' ? modelLanguageId(m, 'verilog') : 'vhdl') };
}

// Source Properties' choice (#6801): the drawing in that language, or, '', in the project's and following it (a VHDL
// one's standard its HDL file's: core/preferred-language.js fileStandard).
// (the project's file written by the core: the page's project read again by the callers, reloadProject)
export async function setSourceLanguage(drawing, choice) {
  const { setSourceLanguage: inLanguage } = await import('/core/drawing-sync.js');
  await inLanguage(pageStore(), S.project.name, drawing, choice, HOOKS);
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
  // (a new drawing following its device's VHDL standard, a multi-device project's FPGA's (#7710), else the project's:
  // its model in it, VHDL-2008's process(all), VHDL-93's none)
  if (!choice) {
    const lang = pathDeviceLanguage(S.project, (await import('./design-system.js')).shownDevices(), path) ?? languageOf(S.project);
    if (isView(path) && lang !== 'verilog' && await drawingToLanguage(path, lang))   // (SystemVerilog's too, #8034)
      await (await import('./project.js')).reloadProject();
    return;
  }
  if (isView(path)) await setSourceLanguage(path, choice);
  else await setFileLanguage(path, choice);
  await (await import('./project.js')).reloadProject();
}
