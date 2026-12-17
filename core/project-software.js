// The software a project's zip comes from or goes to (#3703: the Software: row of Import Project… and Export
// Project (.zip)…). Silinx reads and writes a Silinx project (silinx.json and every file) and a Xilinx ISE one (its
// .xise and its sources); not yet an AMD Vivado project (.xpr) nor an Intel Quartus one (.qpf, .qsf): those are shown
// disabled, their reason their tip, never a choice that fails.
//
//   SOFTWARE: [{ id, label, reason? }]   (id: an export's kind, server/project-zip.js; reason: why it is disabled)
//   projectFile(paths, software?), detectProject(paths, software?): the project of a zip's (or a folder's) files, as the
//     import reads it (#8837: Import Project… has no Software: row, the software found in what is chosen): a silinx.json
//     first, then a .xise, a .xpr, a .qpf or a .qsf.

export const SOFTWARE = Object.freeze([
  { id: 'silinx', label: 'Silinx' },
  { id: 'xilinx', label: 'Xilinx ISE' },
  { id: 'vivado', label: 'AMD Vivado', reason: 'Silinx does not read or write an AMD Vivado project (.xpr) yet.' },
  { id: 'quartus', label: 'Intel Quartus', reason: 'Silinx does not read or write an Intel Quartus project (.qpf, .qsf) yet.' },
].map(Object.freeze));

/** The software Silinx reads and writes a project of (an export's kinds). */
export const SUPPORTED = Object.freeze(SOFTWARE.filter(s => !s.reason).map(s => s.id));

// each software's project file (its marker), in the order a project of several is taken: silinx.json first (a Silinx
// project's folder may hold the .xise it keeps beside it, #8837), then a .xise, a .xpr, a .qpf or .qsf
const MARKERS = [['silinx', /^silinx\.json$/i], ['xilinx', /\.xise$/i], ['vivado', /\.xpr$/i], ['quartus', /\.(qpf|qsf)$/i]];
const base = p => String(p).split('/').pop();
const depth = p => String(p).split('/').length;
/** What Import Project… and the MCP's import_project look for (their refusal of files with none). */
export const LOOKED_FOR = 'silinx.json (Silinx), a .xise (Xilinx ISE), a .xpr (AMD Vivado), a .qpf or .qsf (Intel Quartus)';

/** The project file of `software` among `paths` (a zip's entries, a folder's files), the shallowest (the first of
 *  them), or undefined; with no software, the first software's that has one. What the import takes
 *  (server/project-zip.js importProjectEntries, web/js/project-store.js projectFromZip). */
export function projectFile(paths, software = null) {
  const all = [...paths].map(String);
  for (const [id, re] of MARKERS) {
    if (software && id !== software) continue;
    const found = all.filter(p => re.test(base(p))).sort((a, b) => depth(a) - depth(b));
    if (found.length) return { software: id, path: found[0], same: found.filter(p => depth(p) === depth(found[0])) };
  }
  return undefined;
}

/**
 * The project of a zip's entries or a folder's files (their paths), as Import Project… and the MCP's import_project read
 * it (#8837): { software, path, found } (found: what the dialog says, "Xilinx ISE project: traffic.xise", the other
 * software's project files it took over named), or { software?, path?, error } when it is none Silinx reads: no project
 * file (what it looks for listed), an AMD Vivado or Intel Quartus one (not yet), two ISE projects side by side (which
 * one is not guessed), or not the software asked for (`software`: the MCP's explicit format, which wins).
 */
export function detectProject(paths, software = null) {
  const all = [...paths].map(String);
  const pf = projectFile(all, software);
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
  const others = MARKERS.filter(([id]) => id !== s.id).flatMap(([, re]) => all.filter(p => re.test(base(p))).map(base));
  return { software: s.id, path: pf.path, found: `${s.label} project: ${base(pf.path)}${others.length ? ` (${base(pf.path)} taken over ${[...new Set(others)].join(', ')})` : ''}` };
}
