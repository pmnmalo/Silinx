// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's files moved into a device's folder (#7013, #7316): the moves that put its root's entries in a folder, the
// files a project owns, a path after the moves and a drawing's HDL path following them. Moved as they were from
// core/mode-change.js when Change Mode's plans went (#7925 A3). Isomorphic module (browser + Node).
import { isSystemFile } from './bench-doc.js';
import { VIEW_RE } from './view-hdl.js';
import { drawingIndent } from './drawing-kinds.js';

// the files and folders at a project's root that stay there when its node gets a folder: its silinx.json, its builds, its
// hidden folders (git's, Silinx's), its labs (a System's are at its root: core/bench-layout.js sourcePlace), its read-me,
// licence and git files, its System documents, its bench (bench.circ.json at the root, format 4's, #7426; bench/ of format
// 3, #6834: the System's then), its Library (lib/, #7426)
const STAYS = /^(silinx\.json|build|labs|bench|bench\.circ\.json|lib|\..*|readme(\..*)?|licen[sc]e(\..*)?|notice(\..*)?)$/i;

/** The moves that put a project's files in the node `id`'s folder: one per entry of its root that holds a file of the
 *  project's (`owned`: its sources, its constraints, its drawings and wave configurations; a folder moved whole),
 *  [{ from, to }]; its folder's own name never moved into itself, a folder of no file of the project's (another node's
 *  left there) not moved. `files`: its paths (its file tree). */
export function nodeMoves(files, id, owned = files) {
  const mine = new Set(owned.map(f => String(f).split('/')[0]));
  const roots = [...new Set(files.map(f => String(f).split('/')[0]))].sort();
  return roots.filter(r => mine.has(r) && !STAYS.test(r) && !isSystemFile(r) && r.toLowerCase() !== id.toLowerCase()).map(r => ({ from: r, to: `${id}/${r}` }));
}

// the files of the project's own: its list's, its constraints, its drawings, its wave configurations, its Zynq PS's
// program's folder (ps/, #6265: its C, headers, assembly and linker script, none in the list)
const psFolderOf = pj => (pj.ps ? String(pj.ps).split('/')[0] : null);
export const ownedOf = (pj, files) => [...(pj.files || []).map(f => f.path), ...(pj.constraints ? [pj.constraints] : []),
  ...files.filter(f => VIEW_RE.test(f) || /\.wcfg$/i.test(f) || (psFolderOf(pj) && f.startsWith(`${psFolderOf(pj)}/`)))];

/** A path after `moves`. */
export const moved = (p, moves) => {
  for (const m of moves) if (p === m.from || p.startsWith(`${m.from}/`)) return m.to + p.slice(m.from.length);
  return p;
};

/** A drawing's text with its HDL file's path (`generatedFile`) after `moves`, or null when it has none to change. Every
 *  drawing (VIEW_RE) is given; a text that does not read is left as it is. */
export function relinked(path, text, moves) {
  if (!VIEW_RE.test(path)) return null;
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  const g = d?.generatedFile;
  if (typeof g !== 'string' || moved(g, moves) === g) return null;
  d.generatedFile = moved(g, moves);
  return JSON.stringify(d, null, drawingIndent(path));
}
