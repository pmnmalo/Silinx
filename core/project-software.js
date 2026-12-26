// The software a project's zip comes from or goes to (#3703: the Software: row of Import Project… and Export
// Project (.zip)…). Silinx reads and writes a Silinx project (silinx.json and every file) and a Xilinx ISE one (its
// .xise and its sources); not yet an AMD Vivado project (.xpr) nor an Intel Quartus one (.qpf, .qsf): those are shown
// disabled, their reason their tip, never a choice that fails.
//
//   SOFTWARE: [{ id, label, reason?, chip? }]   (id: an export's kind, server/project-zip.js; reason: why it is disabled;
//     chip: a chip's flow, an export's alone)
//   projectFile(paths, software?), detectProject(paths, software?): the project of a zip's (or a folder's) files, as the
//     import reads it (#8837: Import Project… has no Software: row, the software found in what is chosen): a silinx.json
//     first, then a .xise, a .xpr, a .qpf or a .qsf.

import { VIEW_KINDS } from './drawing-kinds.js';

export const SOFTWARE = Object.freeze([
  { id: 'silinx', label: 'Silinx' },
  { id: 'xilinx', label: 'Xilinx ISE' },
  // (a chip's flow: a design's project, made of one module, never imported, #11128: core/chip-export.js)
  { id: 'librelane', label: 'LibreLane (chip)', chip: true },
  { id: 'tinytapeout', label: 'Tiny Tapeout (chip)', chip: true },   // (#11129)
  { id: 'vivado', label: 'AMD Vivado', reason: 'Silinx does not read or write an AMD Vivado project (.xpr) yet.' },
  { id: 'quartus', label: 'Intel Quartus', reason: 'Silinx does not read or write an Intel Quartus project (.qpf, .qsf) yet.' },
].map(Object.freeze));

/** The software Silinx writes a project of (an export's kinds). */
export const SUPPORTED = Object.freeze(SOFTWARE.filter(s => !s.reason).map(s => s.id));

// each software's project file (its marker), in the order a project of several is taken: silinx.json first (a Silinx
// project's folder may hold the .xise it keeps beside it, #8837), then a .xise, a .xpr, a .qpf or .qsf; but a silinx.json
// that describes no files of its own (no `files` list: Silinx's settings beside an ISE project, #8849) after the .xise
const MARKERS = [['silinx', /^silinx\.json$/i], ['xilinx', /\.xise$/i], ['vivado', /\.xpr$/i], ['quartus', /\.(qpf|qsf)$/i]];
const SETTINGS_FIRST = [MARKERS[1], MARKERS[0], MARKERS[2], MARKERS[3]];
const base = p => String(p).split('/').pop();
const depth = p => String(p).split('/').length;
/** What Import Project… and the MCP's import_project look for (their refusal of files with none). */
export const LOOKED_FOR = 'silinx.json (Silinx), a .xise (Xilinx ISE), a .xpr (AMD Vivado), a .qpf or .qsf (Intel Quartus)';

/** The shallowest silinx.json among `paths`, or undefined: the one whose text tells a Silinx project from Silinx's
 *  settings beside an ISE project (describesFiles). */
export const silinxJsonOf = paths => [...paths].map(String).filter(p => MARKERS[0][1].test(base(p))).sort((a, b) => depth(a) - depth(b))[0];

/** Whether a silinx.json's text is a Silinx project's description (#8849): a JSON object with a `files` list, its own
 *  files; else (no list, not JSON) only Silinx's settings, which an ISE project beside it takes. */
export function describesFiles(text) {
  try { const j = JSON.parse(String(text ?? '').replace(/^﻿/, '')); return !!j && typeof j === 'object' && Array.isArray(j.files); } catch { return false; }
}

/** The project file of `software` among `paths` (a zip's entries, a folder's files), the shallowest (the first of
 *  them), or undefined; with no software, the first software's that has one. `silinxProject`: whether the silinx.json
 *  describes a Silinx project (describesFiles; else a .xise beside it is taken first, #8849). What the import takes
 *  (server/project-zip.js importProjectEntries, web/js/project-store.js projectFromZip). */
export function projectFile(paths, software = null, { silinxProject = true } = {}) {
  const all = [...paths].map(String);
  for (const [id, re] of silinxProject ? MARKERS : SETTINGS_FIRST) {
    if (software && id !== software) continue;
    const found = all.filter(p => re.test(base(p))).sort((a, b) => depth(a) - depth(b));
    if (found.length) return { software: id, path: found[0], same: found.filter(p => depth(p) === depth(found[0])) };
  }
  return undefined;
}

/**
 * The project of a zip's entries or a folder's files (their paths), as Import Project… and the MCP's import_project read
 * it (#8837): { software, path, found } (found: what the dialog says, "Xilinx ISE project: traffic.xise", the other
 * software's project files it took over named, a silinx.json of settings taken with an ISE project, #8849), or
 * { software?, path?, error } when it is none Silinx reads: no project file (what it looks for listed), an AMD Vivado or
 * Intel Quartus one (not yet), two ISE projects side by side (which one is not guessed), or not the software asked for
 * (`software`: the MCP's explicit format, which wins). `silinxProject`: as projectFile's.
 */
export function detectProject(paths, software = null, { silinxProject = true } = {}) {
  const all = [...paths].map(String);
  const pf = projectFile(all, software, { silinxProject });
  if (!pf) {
    const s = software && SOFTWARE.find(x => x.id === software);
    return { error: s ? `No ${s.label} project found: no ${software === 'silinx' ? 'silinx.json' : '.xise'} in it.` : `No project found: Silinx looks for ${LOOKED_FOR}.` };
  }
  const s = SOFTWARE.find(x => x.id === pf.software);
  if (s.reason) return { software: s.id, path: pf.path, error: s.reason };
  if (pf.same.length > 1) {
    const ise = s.id === 'xilinx';
    return { software: s.id, path: pf.path, error: `${pf.same.length} ${s.label} projects side by side (${pf.same.map(ise ? base : String).join(', ')}): choose one, ${ise ? 'its .xise with its sources, or a folder that holds only it' : 'its own folder or its .zip'}.` };
  }
  // (an ISE project's silinx.json of settings: taken with it, not over)
  const settings = s.id === 'xilinx' && !silinxProject && silinxJsonOf(all);
  const others = MARKERS.filter(([id]) => id !== s.id && !(settings && id === 'silinx')).flatMap(([, re]) => all.filter(p => re.test(base(p))).map(base));
  const notes = [...(settings ? ['silinx.json\'s settings with it'] : []), ...(others.length ? [`${base(pf.path)} taken over ${[...new Set(others)].join(', ')}`] : [])];
  return { software: s.id, path: pf.path, found: `${s.label} project: ${base(pf.path)}${notes.length ? ` (${notes.join('; ')})` : ''}` };
}

// ISE's own outputs, which no import takes (#8849): an ISE import leaves out ISE_OUTPUT (and the
// browser edition the same), a Silinx project's import only these, ISE's alone: ISE_OUTPUT also takes files a Silinx
// project may hold (an iCE40's .pcf, a .xml, a .html, a .bin memory, a .log, a .ini)
export const ISE_ONLY_OUTPUT = /(^|\/)(_ngo|xst|iseconfig|_xmsgs|isim|xlnx_auto_0_xdb|planAhead_run_\d+)\/|\.(ngc|ngd|ncd|ngr|ngm|bld|mrp|par|pad|twr|twx|xpi|unroutes|bgn|drc|syr|lso|xrpt|xwbt|ptwx|cmd_log|stx|gise|wdb|xmsgs|xreport)$/i;
export const ISE_OUTPUT = /(^|\/)(build|_ngo|xst|iseconfig|_xmsgs|isim|xlnx_auto_0_xdb|planAhead_run_\d+|\.Xil)\/|\.(ngc|ngd|ncd|ngr|ngm|pcf|bld|map|mrp|par|pad|twr|twx|xpi|unroutes|bgn|drc|bit|bin|mcs|prm|syr|lso|xrpt|xwbt|ptwx|cmd_log|stx|gise|wdb|exe|log|xmsgs|prj|cmd|ini|xreport|html|xml|vhf)$|(^|\/)\./i;

// The files only Silinx reads, left out of an exported Xilinx ISE project by the server and the browser edition alike
// (#10553): its description, every drawing (a module's symbol, #3828, a register map and the bench, #6834, among them), a
// bench's stimuli, a System document of before, a lab and an exercise. What a drawing generates (its HDL) is exported.
export const SILINX_ONLY = new RegExp(`(^|\\/)(silinx|[^/]+\\.(${VIEW_KINDS}|sym|stim|sys|lab|exercise))\\.json$`, 'i');
