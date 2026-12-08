// Silinx - a project with no device in the interface (#3780, core/project-kind.js): no board, no flow. The process tree
// and the tasks are its tool descriptor's (DESIGN_ONLY, web/js/tool-descriptors.js); the menus' items of the flow go
// through these helpers. Its HDL is shown and taken as any project's (#7892). The HDL badges' helpers.
import { isDesignOnly } from '/core/project-kind.js';
import { fileStandard, pathDeviceLanguage } from '/core/preferred-language.js';
import { S } from './app.js';
import { designState } from './state-design.js';
import { shownDevices } from './design-system.js';

/** Whether the open project is a design and simulation project. */
export const designOnly = () => isDesignOnly(S.project);
/** The items, unless the open project is a design project (the flow's menu items, toolbar buttons…). */
export const flowOnly = (...items) => (designOnly() ? [] : items);
// the badges of the HDL (a module's language, its translation; a VHDL one its project's standard, #6147)
const HDL_BADGES = new Set(['VHDL-93', 'VHDL-2008', 'Verilog']);
/** An HDL language's badge in the open project: VHDL-93 or VHDL-2008 (the project's VHDL standard, #6147; the file's
 *  `file` own, or its drawing's, #6801; else its device's, a multi-device project's FPGA's, #7710), Verilog. */
export const hdlBadge = (lang, file = null) => (lang === 'verilog' ? 'Verilog'
  : `VHDL-${fileStandard(S.project, file, designState.hdlToSch?.[file] ?? null, file ? pathDeviceLanguage(S.project, shownDevices(), file) : null)}`);
/** Whether a badge's text is an HDL language's (VHDL-93, VHDL-2008, Verilog). */
export const isHdlBadge = text => HDL_BADGES.has(text);
/** A module's language after its name (" (VHDL)"). */
export const langNote = lang => ` (${lang === 'verilog' ? 'Verilog' : 'VHDL'})`;
