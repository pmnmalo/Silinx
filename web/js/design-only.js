// Silinx - a project with no device on its bench in the interface (#3780, #7892: core/project-devices.js): no flow. The
// process tree and the tasks are its tool descriptor's (DESIGN_ONLY, web/js/tool-descriptors.js); the menus' items of the
// flow go through flowOnly: there, disabled with the reason (#8129: nothing hidden by what the bench holds). Its HDL is
// shown and taken as any project's (#7892). The HDL badges' helpers.
import { noDevice } from '/core/project-devices.js';
import { fileStandard, pathDeviceLanguage } from '/core/preferred-language.js';
import { S } from './app.js';
import { designState } from './state-design.js';
import { shownDevices } from './design-bench.js';

/** Why the flow is off in the open project (its bench holding no device), or null: an FPGA's item's tooltip. */
export const noFlowReason = () => (S.project && noDevice(S.project) ? 'Place an FPGA on the bench to implement or program it' : null);
/** The items of the flow (the menus' Implement, Design Summary, I/O Pin Planning…): disabled, with the reason, while the
 *  open project's bench holds no device (#8129: shown, never left out). */
export const flowOnly = (...items) => (noFlowReason() ? items.map(it => (typeof it === 'object' ? { ...it, disabled: () => true, title: noFlowReason() } : it)) : items);
// the badges of the HDL (a module's language, its translation; a VHDL one its project's standard, #6147)
const HDL_BADGES = new Set(['VHDL-93', 'VHDL-2008', 'Verilog', 'SystemVerilog']);
/** An HDL language's badge in the open project: VHDL-93 or VHDL-2008 (the project's VHDL standard, #6147; the file's
 *  `file` own, or its drawing's, #6801; else its device's, a multi-device project's FPGA's, #7710), Verilog, or
 *  SystemVerilog for a .sv file (#8034). */
export const hdlBadge = (lang, file = null) => (lang === 'verilog' ? (/\.sv$/i.test(file ?? '') ? 'SystemVerilog' : 'Verilog')
  : `VHDL-${fileStandard(S.project, file, designState.hdlToSch?.[file] ?? null, file ? pathDeviceLanguage(S.project, shownDevices(), file) : null)}`);
/** `sources` with the VHDL-2008 ones marked (#9742), as their badges say: what the design checks take. */
export const withBadgeStandards = sources => sources.map(s => (s.lang === 'vhdl' && hdlBadge('vhdl', s.path) === 'VHDL-2008' ? { ...s, vhdl2008: true } : s));
/** Whether a badge's text is an HDL language's (VHDL-93, VHDL-2008, Verilog, SystemVerilog). */
export const isHdlBadge = text => HDL_BADGES.has(text);
/** A module's language after its name (" (VHDL)"). */
export const langNote = lang => ` (${lang === 'verilog' ? 'Verilog' : 'VHDL'})`;
