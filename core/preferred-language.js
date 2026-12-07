// Silinx - a project's Preferred Language, one of three (#6147): VHDL-93, VHDL-2008 or Verilog. Its HDL language is kept as
// before (preferredLanguage: 'vhdl' | 'verilog', what every generator and wizard reads); its VHDL standard is the
// project's, per project, in vhdlStandard: '2008' (none: VHDL-93, every project made before). A VHDL source's badge says
// the project's standard: [VHDL-93] or [VHDL-2008].

import { nodeOfPath } from './system-layout.js';
import { NODE_PROPS } from './system-doc.js';

/** The three choices, as New Project and Design Properties offer them, and the MCP takes them. */
export const LANGUAGES = [['vhdl-93', 'VHDL-93'], ['vhdl-2008', 'VHDL-2008'], ['verilog', 'Verilog']];
export const LANGUAGE_IDS = LANGUAGES.map(([id]) => id);

/** The Preferred Language when none is set: a new project's (New Project, the MCP's new_project, Change Mode), a project
 *  with no preferredLanguage's, an example with no language of its own's (#6416). An example's own wins (#6270). */
export const DEFAULT_LANGUAGE = 'vhdl-93';
const DEFAULT_HDL = DEFAULT_LANGUAGE === 'verilog' ? 'verilog' : 'vhdl';

/** The VHDL standard of a project: '2008' or '93'. */
export const vhdlStandard = pj => (pj?.vhdlStandard === '2008' ? '2008' : '93');

/** A project's HDL, what the generators and wizards write: 'vhdl' or 'verilog' (none set: DEFAULT_LANGUAGE's). */
export function hdlLanguageOf(pj) {
  const l = pj?.preferredLanguage;
  return l === 'verilog' || l === 'vhdl' ? l : DEFAULT_HDL;
}

/** A project's Preferred Language: 'vhdl-93', 'vhdl-2008' or 'verilog'. */
export const languageOf = pj => (hdlLanguageOf(pj) === 'verilog' ? 'verilog' : `vhdl-${vhdlStandard(pj)}`);

/** A choice's name (VHDL-93, VHDL-2008, Verilog). */
export const languageName = id => LANGUAGES.find(([x]) => x === id)?.[1] ?? null;

/** An FPGA device's language (#7629): its own (`d`, its part's or its node's `lang` and `vhdlStandard`), else, with none,
 *  the project `pj`'s Preferred Language (its (default)): vhdl-93, vhdl-2008 or verilog. */
export const deviceLanguage = (d, pj) => (d?.lang === 'verilog' ? 'verilog' : d?.lang === 'vhdl' ? (String(d.vhdlStandard ?? '') === '2008' ? 'vhdl-2008' : 'vhdl-93') : languageOf(pj));

/** A VHDL source's badge in the project `pj`: VHDL-93 or VHDL-2008. */
export const vhdlBadge = pj => `VHDL-${vhdlStandard(pj)}`;

/** A Preferred Language read from a user or a tool: one of LANGUAGE_IDS, or 'vhdl' (VHDL-93, as before #6147), any
 *  letter case; null if it is none of them. */
export function parseLanguage(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (s === 'vhdl') return 'vhdl-93';
  return LANGUAGE_IDS.includes(s) ? s : null;
}

/** The project `pj` with its Preferred Language `id` (LANGUAGE_IDS): its preferredLanguage, its vhdlStandard ('2008',
 *  or none for VHDL-93; kept when it is Verilog, the VHDL standard the project's for a VHDL source added). */
export function withLanguage(pj, id) {
  const out = { ...pj, preferredLanguage: id === 'verilog' ? 'verilog' : 'vhdl' };
  if (id === 'vhdl-2008') out.vhdlStandard = '2008';
  else if (id === 'vhdl-93') delete out.vhdlStandard;
  return out;
}

/** The same, `pj` changed in place (a project's JSON open in the interface). Returns `pj`. */
export function setLanguage(pj, id) {
  const next = withLanguage(pj, id);
  if (!('vhdlStandard' in next)) delete pj.vhdlStandard;
  return Object.assign(pj, next);
}

// A source's language (#6801): the four choices of every place that chooses one source's (Source Properties, a
// drawing's Properties, New Source and the wizards, the MCP's tools), the project's Preferred Language first. A
// drawing's own is the project's sourceLanguage: { drawing: id } (an old 'vhdl', from before #6147: VHDL in the
// project's standard), its HDL file's standard too; a VHDL file written by hand has its own standard in its files
// entry, vhdlStandard: '93' | '2008' (none: the project's). Its badge says it, and the tools read it (Vivado's
// read_vhdl -vhdl2008 per file, ISE's VHDL-200X).

/** '' : the project's Preferred Language, followed. */
export const PROJECT_LANGUAGE = '';
/** The four choices, in their order. */
export const SOURCE_LANGUAGES = [[PROJECT_LANGUAGE, 'Project Preferred Language'], ...LANGUAGES];
export const SOURCE_LANGUAGE_IDS = SOURCE_LANGUAGES.map(([id]) => id);
/** The values a tool takes for them: project, LANGUAGE_IDS, and vhdl (VHDL-93, as parseLanguage). */
export const SOURCE_LANGUAGE_VALUES = ['project', ...LANGUAGE_IDS, 'vhdl'];

/** A source's language read from a user or a tool: '' for '' or 'project', else parseLanguage's; null if none. */
export function parseSourceLanguage(v) {
  const s = String(v ?? '').trim().toLowerCase();
  return s === '' || s === 'project' ? PROJECT_LANGUAGE : parseLanguage(s);
}

/** A choice from a language given as before (an HDL, 'vhdl' or 'verilog': a wizard's, a System node's): '' when it is
 *  the project's HDL, else that HDL (a VHDL one in the project's standard); a choice as it is. */
export function asSourceChoice(pj, l) {
  if (l === 'vhdl' || l === 'verilog') return l === hdlLanguageOf(pj) ? PROJECT_LANGUAGE : l === 'verilog' ? 'verilog' : `vhdl-${vhdlStandard(pj)}`;
  return parseSourceLanguage(l) ?? PROJECT_LANGUAGE;
}

/** The HDL of a language id: 'vhdl' or 'verilog'. */
export const hdlOf = id => (id === 'verilog' ? 'verilog' : 'vhdl');

/** The language a source's choice gives in the project `pj` (LANGUAGE_IDS): its own, else the project's. */
export const sourceLanguageIn = (pj, choice) => (!choice ? languageOf(pj) : choice === 'vhdl' ? `vhdl-${vhdlStandard(pj)}` : choice);

/** A drawing's own language in `pj` (its sourceLanguage): one of LANGUAGE_IDS, or '' when it follows the project's. */
export function ownLanguage(pj, drawing) {
  const v = drawing ? pj?.sourceLanguage?.[drawing] : null;
  return v === 'vhdl' ? `vhdl-${vhdlStandard(pj)}` : LANGUAGE_IDS.includes(v) ? v : PROJECT_LANGUAGE;
}

const entryOf = (pj, path) => (pj?.files || []).find(f => f && f.path === path);

/** A VHDL file written by hand's own choice: 'vhdl-93' or 'vhdl-2008', '' when it follows the project's standard. */
export function fileLanguage(pj, path) {
  const s = entryOf(pj, path)?.vhdlStandard;
  return s === '2008' || s === '93' ? `vhdl-${s}` : PROJECT_LANGUAGE;
}

/** An HDL file's VHDL standard, '93' or '2008': its drawing's (`drawing`: the drawing it is generated from) own, else the
 *  file's own, else its device's (`device`: the language of the device whose folder holds it, pathDeviceLanguage's, #7710),
 *  else the project's. */
export function fileStandard(pj, path, drawing = null, device = null) {
  const own = ownLanguage(pj, drawing);
  if (own && own !== 'verilog') return own.slice(5);
  const f = fileLanguage(pj, path);
  if (f) return f.slice(5);
  return device === 'vhdl-93' || device === 'vhdl-2008' ? device.slice(5) : vhdlStandard(pj);
}

/** The language (LANGUAGE_IDS) of the FPGA device whose folder holds `path` in a multi-device project, its System `sys`
 *  (its nodes): its own, else the project's (deviceLanguage, #7629); null for a path in no FPGA's folder (#7710: a source's
 *  standard its device's, not the project's). */
export function pathDeviceLanguage(pj, sys, path) {
  const nodes = sys?.nodes ?? [], id = path ? nodeOfPath(path, nodes.map(n => n.id)) : null;
  const n = id ? nodes.find(x => x.id === id) : null;
  // (a device of an HDL, its kind's properties a VHDL standard: an FPGA's, #6051: no kind tested by its name)
  return n && NODE_PROPS[n.kind]?.includes('vhdlStandard') ? deviceLanguage(n, pj) : null;
}

/** A drawing's language (LANGUAGE_IDS) in `pj`: its own (Source Properties), else its device's (pathDeviceLanguage: a
 *  multi-device project's FPGA's, `sys` the System), else the project's (#7723: what its HDL is made in). */
export function drawingLanguageIn(pj, sys, drawing) {
  const own = ownLanguage(pj, drawing);
  return own ? sourceLanguageIn(pj, own) : pathDeviceLanguage(pj, sys, drawing) ?? languageOf(pj);
}

/** A files entry with the choice `id`'s standard: a VHDL file's own ('vhdl-93', 'vhdl-2008'); none for '' or Verilog. */
export function withFileLanguage(entry, id) {
  const out = { ...entry };
  if (entry.lang === 'vhdl' && (id === 'vhdl-93' || id === 'vhdl-2008')) out.vhdlStandard = id.slice(5);
  else delete out.vhdlStandard;
  return out;
}

/** The project `pj` with the choice `id` recorded for the HDL file `path` (withFileLanguage). Returns a copy. */
export const withFileChoice = (pj, path, id) => ({ ...pj, files: (pj.files || []).map(f => (f && f.path === path ? withFileLanguage(f, id) : f)) });

/** Whether a VHDL source of the project `pj` is VHDL-2008: the project's standard, a file's own or a drawing's own
 *  (ISE's VHDL-200X is the project's: VHDL-93's sources analysed in it too). */
export const usesVhdl2008 = pj => vhdlStandard(pj) === '2008' || (pj?.files || []).some(f => f?.lang === 'vhdl' && f.vhdlStandard === '2008')
  || Object.keys(pj?.sourceLanguage || {}).some(d => ownLanguage(pj, d) === 'vhdl-2008');

/** A drawing's VHDL standard as its model keeps it (#6801's follow-up): { vhdlStandard: '2008' } for a VHDL-2008 one, its
 *  HDL generated in VHDL-2008 (its combinational processes process(all)); nothing for VHDL-93 or Verilog. */
export const modelStandard = m => (m?.lang !== 'verilog' && m?.vhdlStandard === '2008' ? { vhdlStandard: '2008' } : {});

/** Whether a drawing's model generates VHDL-2008. */
export const isVhdl2008 = m => !!modelStandard(m).vhdlStandard;

/** A combinational process's sensitivity list in a drawing's VHDL: all (VHDL-2008's process(all)) for a VHDL-2008 drawing
 *  `m`, else the signals it reads, `names`. */
export const sensitivity = (m, names) => (isVhdl2008(m) ? 'all' : names.join(', '));

/** A drawing made by a conversion (an HDL module's, another drawing's) in the project `pj`: its model `m` with VHDL-2008's
 *  standard when that is the project's language (#6841: the examples VHDL-2008, their drawings converted), else as it is. */
export const withProjectStandard = (pj, m) => (m?.lang !== 'verilog' && languageOf(pj) === 'vhdl-2008' ? { ...m, vhdlStandard: '2008' } : m);

/** A drawing read from its HDL (its text `source`, in `lang`): { vhdlStandard: '2008' } when it is VHDL-2008's, a process
 *  (all) in it (#6841: the examples' drawings in VHDL-2008, read back from their HDL); else the previous drawing's. */
export const sourceStandard = (lang, source, previous = null) => (lang === 'verilog' ? {}
  : /\bprocess\s*\(\s*all\s*\)/i.test(String(source)) ? { vhdlStandard: '2008' } : modelStandard(previous));

/** A drawing's choice now (Source Properties' and its Properties' value): its own when it is in it, else '' when its
 *  HDL `now` ('vhdl' | 'verilog', the drawing's model's) is the project's, else what its editor put it in. */
export function drawingChoice(pj, drawing, now) {
  const own = ownLanguage(pj, drawing);
  if (own && hdlOf(own) === now) return own;
  if (now === hdlLanguageOf(pj)) return PROJECT_LANGUAGE;
  return now === 'verilog' ? 'verilog' : `vhdl-${vhdlStandard(pj)}`;
}
