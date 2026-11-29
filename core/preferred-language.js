// Silinx - a project's Preferred Language, one of three (#6147): VHDL-93, VHDL-2008 or Verilog. Its HDL language is kept as
// before (preferredLanguage: 'vhdl' | 'verilog', what every generator and wizard reads); its VHDL standard is the
// project's, per project, in vhdlStandard: '2008' (none: VHDL-93, every project made before). A VHDL source's badge says
// the project's standard: [VHDL-93] or [VHDL-2008].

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
