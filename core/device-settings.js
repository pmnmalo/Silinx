// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device's settings on its bench part (#7191, the project model #7189's phase 3): its top, its constraints file,
// its language and its VHDL standard are its board part's (`module`, `constraints`, `lang`, `vhdlStandard`), as a
// multi-device project's nodes' are (core/system-doc.js NODE_PROPS), not silinx.json's. On the disk (the project's format 3)
// silinx.json has none of them; in memory the project is read as before, its `top`, `constraints`, `preferredLanguage` and
// `vhdlStandard` filled from the part (projectFromBench), so that what reads them (the flows, the editors, the MCP's tools)
// reads them as it did; a write puts them back on the part (benchFromProject). A project of before (format 2) has them in
// its silinx.json, read as they are and moved onto its part by its first save, a version of it kept first (the stores'
// olderProject's). Its part an FPGA board's or, a device with no board, its own chip's (#7204: a node too). A project with no
// bench, a circuit's, a multi-device one's (its nodes' settings on their parts already, its own none: a System's bench with
// one board too) or a processor board's keeps them in its silinx.json. Isomorphic: the local server (server/projects.js) and
// the browser edition's store (web/js/project-store.js) call it with their bench's text.
import { partNodeKind, mcuBoard } from './system-doc.js';
import { isSystemProject, isDesignOnly } from './project-kind.js';
import { benchDevices } from './bench-shape.js';
import { partDef } from './circuit-parts.js';

/** silinx.json's fields a single device's part holds (#7191), and the part's name of each. */
export const DEVICE_SETTINGS = Object.freeze({ top: 'module', constraints: 'constraints', preferredLanguage: 'lang', vhdlStandard: 'vhdlStandard' });

const read = (text) => { try { const m = JSON.parse(String(text ?? '')); return m && typeof m === 'object' && Array.isArray(m.parts) ? m : null; } catch { return null; } };

/** The bench `m`'s (its model) single device's part that holds the settings: an FPGA board's or a device's own chip's,
 *  the bench's only device; else null (no device, several, a processor board, an instrument). */
export function settingsPart(m) {
  const devs = m ? benchDevices(m) : [];
  if (devs.length !== 1 || !['fpga', 'chip'].includes(devs[0].kind)) return null;
  const p = m.parts.find((x) => x.id === devs[0].id);
  return p && partNodeKind(p, partDef(p.type)) === 'fpga' ? p : null;
}

/**
 * The project `pj` (its silinx.json, read) as the project is in memory: the settings its silinx.json has not (format 3) read
 * from its bench's single device part (`benchText` the text of bench/bench.circ.json, or null); `pj` itself when there is
 * nothing to fill (a project of before, no bench, no such part).
 */
// whether the project `pj`'s settings may be its single device's part's: an FPGA project (not a circuit's, a System's nor a
// processor board's)
const ownsDevice = (pj) => !isDesignOnly(pj) && !isSystemProject(pj) && !mcuBoard(pj.board);

export function projectFromBench(pj, benchText) {
  if (!pj || typeof pj !== 'object' || !ownsDevice(pj)) return pj;
  const missing = Object.keys(DEVICE_SETTINGS).filter((k) => !(k in pj));
  if (!missing.length) return pj;
  const part = settingsPart(read(benchText));
  if (!part) return pj;
  const out = { ...pj };
  for (const k of missing) {
    const v = part[DEVICE_SETTINGS[k]];
    if (k === 'top') out.top = v ?? '';
    else if (k === 'constraints') out.constraints = v ?? null;
    else if (k === 'preferredLanguage') { if (v === 'verilog' || v === 'vhdl') out.preferredLanguage = v; }
    else if (v === '2008') out.vhdlStandard = '2008';
  }
  return out;
}

/**
 * The project `pj` to write (format 3): { json (its silinx.json, without the settings its bench's part holds), bench (the
 * bench's new text, or null when it is as it was) }; or null when its settings stay in its silinx.json (no bench, no such
 * part). A description with no `top` (written as it is: a pull, an import of a project of format 3) carries no settings:
 * its part's are left as they are.
 */
export function benchFromProject(pj, benchText) {
  if (!pj || typeof pj !== 'object' || !ownsDevice(pj)) return null;
  const m = read(benchText), part = settingsPart(m);
  if (!part) return null;
  const json = { ...pj };
  for (const k of Object.keys(DEVICE_SETTINGS)) delete json[k];
  if (!('top' in pj)) return { json, bench: null };
  const set = { module: pj.top || '', constraints: pj.constraints || null, lang: pj.preferredLanguage === 'verilog' ? 'verilog' : 'vhdl', vhdlStandard: String(pj.vhdlStandard ?? '') === '2008' ? '2008' : null };
  const next = { ...part };
  for (const [k, v] of Object.entries(set)) { if (v == null) delete next[k]; else next[k] = v; }
  if (JSON.stringify(next) === JSON.stringify(part)) return { json, bench: null };
  const model = { ...m, parts: m.parts.map((x) => (x === part ? next : x)) };
  return { json, bench: `${JSON.stringify(model, null, 2)}\n` };
}

/** The settings the bench (its text) holds for its single device, as a text (its part's `module`, `constraints`, `lang`,
 *  `vhdlStandard`), '' when none: part of the project's revision (its description's etag, server/projects.js), as a
 *  change of the top is one of its description's. */
export function benchSettingsKey(benchText) {
  const part = settingsPart(read(benchText));
  return part ? JSON.stringify(Object.values(DEVICE_SETTINGS).map((k) => part[k] ?? null)) : '';
}

/** The project `pj` without the settings the description `given` leaves to its bench's part (format 3: not in it), so
 *  that a description written over it (an import's, a pull's: `{ ...pj, ...given }`) keeps its part's, never a default of
 *  `pj`'s (a new project's empty top). */
export function withoutDeviceSettings(pj, given) {
  const out = { ...pj };
  for (const k of Object.keys(DEVICE_SETTINGS)) if (given && typeof given === 'object' && !(k in given)) delete out[k];
  return out;
}

/** The settings the project `pj` (read as it was, its bench `oldBench`) keeps in its silinx.json once its bench is
 *  written as `newBench`: its device's part gone (taken off the bench, a second device placed), they are its own again
 *  (its top, constraints, language, standard: those it has), else null (still on a part, or none was). */
export function leftSettings(oldBench, newBench, pj) {
  if (!pj || !ownsDevice(pj) || !settingsPart(read(oldBench)) || settingsPart(read(newBench))) return null;
  return Object.fromEntries(Object.keys(DEVICE_SETTINGS).filter((k) => pj[k] !== undefined).map((k) => [k, pj[k]]));
}
