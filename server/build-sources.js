// The files a lone FPGA's build is made from (#8118, #9827), as server/ise.js generateBuild reads them: its HDL list's, its
// constraints file, what it reads beside them; and the list its build keeps (build/sources.json, written when it changes
// alone: its time says since when), so that a source removed since makes the build's netlist models out of date, as one
// changed does (server/own-model.js modelOutOfDate).
import fs from 'node:fs/promises';
import path from 'node:path';
import { MEMORY_FILE } from '../core/flow-files.js';
import { ownBench } from '../core/project-devices.js';
import { isGeneratedSource } from '../core/view-hdl.js';

/** The list's file, the project's path. */
export const SOURCES_LIST = 'build/sources.json';
const INCLUDED = /\.(vh|svh|h|inc|vinc)$/i;   // (the headers a build copies, server/ise.js)

// the files of the folder `dir`, but its build's and the hidden ones, no link followed
async function filesOf(dir, base = '') {
  const out = [];
  for (const e of await fs.readdir(path.join(dir, base), { withFileTypes: true }).catch(() => [])) {
    if (e.name.startsWith('.') || (!base && (e.name === 'build' || e.name === 'node_modules'))) continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await filesOf(dir, rel)); else if (e.isFile()) out.push(rel);
  }
  return out;
}

/** What the build of the project `pj`, in the folder `dir`, is made from (those there), sorted: its HDL files (its devices' and
 *  the Library's, not its test benches), its constraints file, the drawings and C sources with no HDL file in the list (their
 *  HDL made in the build), the headers, the memory images. */
export async function buildSources(dir, pj) {
  const listed = new Map((pj.files || []).map(f => [f.path, f])), out = [];
  for (const f of await filesOf(dir)) {
    if (f === pj.constraints || (listed.has(f) && listed.get(f).role !== 'sim')) { out.push(f); continue; }
    if (listed.has(f) || (pj.excluded || []).includes(f) || ownBench(pj, f)) continue;
    if (INCLUDED.test(f) || MEMORY_FILE.test(f)) out.push(f);
    else if (isGeneratedSource(f)) {
      let made = null;
      try { made = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')).generatedFile; } catch { /* a C source, or not read */ }
      if (!listed.has(made)) out.push(f);   // (else its HDL file's time tells: made again before the tool runs, server/mcp-drawing-check.js)
    }
  }
  return out.sort();
}

/** The list the last build in the folder `dir` kept, or null (none: a build of before it). */
export async function listedSources(dir) {
  try { const l = JSON.parse(await fs.readFile(path.join(dir, SOURCES_LIST), 'utf8')).sources; return Array.isArray(l) ? l.map(String) : null; } catch { return null; }
}

/** A build of the project `pj` started in the folder `dir`: its list kept, written when it is another. */
export async function keepSources(dir, pj) {
  const now = await buildSources(dir, pj);
  if (JSON.stringify(await listedSources(dir)) !== JSON.stringify(now)) await fs.writeFile(path.join(dir, SOURCES_LIST), JSON.stringify({ sources: now }, null, 2) + '\n');
}
