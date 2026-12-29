// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project made (New Project, an example's copy, the MCP's new_project): its folder, its description, its bench, its
// files in its device's folder, its constraints file named after its top, and the board's values and pins written into
// them (boardGenerics, boardConstraints). server/projects.js's (#9476), which exports them again: the two import each
// other's names, each read inside functions only.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { boardConstraintsFile, topGenerics, ucfPort } from '../core/board-constraints.js';
import { resolveBoard } from './devices.js';
import { topForBoard } from '../core/board-generics.js';
import { normalizePath } from '../core/import-gate.js';
import { projectNameError } from '../core/project-name.js';
import { createRefusal } from '../core/project-start.js';
import { newProject, takenName, unknownTemplate } from '../core/project-create.js';
import { exampleName } from '../core/examples.js';
import { sameEncoding, textOfBytes } from '../core/file-bytes.js';
import { takenBack } from '../core/take-back.js';
import * as trustStore from './trust-store.js';
import { parseDescription } from '../core/project-json.js';
import { flushTree } from './flushed.js';
import { madeAside } from './new-project-dir.js';
import { workspaceDir, projectDir, projectPlace, safeJoin, HttpError, PROJECT_FILE, isProjectFile, EXAMPLES_DIR, TEST_DESIGNS_DIR,
  exists, recordedTrust, writeProject, writeAtomic, lockProject, settleRenames } from './projects.js';

// an example (examples/, else a test design, test-designs/, #1746) as core/project-create.js takes one: its description and
// its files by path, texts (the bytes of one that is none), without its hidden files (a Mac's .DS_Store): not part of it
async function exampleNamed(template) {
  const ok = /^[a-z0-9_-]+$/i.test(template);
  const src = [EXAMPLES_DIR, TEST_DESIGNS_DIR].map(d => path.join(d, template)).find(d => ok && fsSync.existsSync(path.join(d, PROJECT_FILE)));
  if (!src) throw new HttpError(400, unknownTemplate(template));
  const files = {};
  const read = async at => {
    for (const ent of await fs.readdir(path.join(src, at), { withFileTypes: true })) {
      if (ent.name.startsWith('.') || (!at && ent.name === PROJECT_FILE)) continue;
      const rel = at ? `${at}/${ent.name}` : ent.name;
      if (ent.isDirectory()) { await read(rel); continue; }
      const bytes = await fs.readFile(path.join(src, rel)), text = bytes.toString('utf8');
      files[rel] = Buffer.from(text).equals(bytes) ? text : bytes;
    }
  };
  await read('');
  return { json: parseDescription(await fs.readFile(path.join(src, PROJECT_FILE), 'utf8')), files };
}

// fromOutside: an import's project, trusted: false from its first write, so an import that fails halfway leaves no
// trusted project (#2956, core/trust.js); the user's own (neither an import's nor the MCP's) recorded as trusted (#4735)
// madeBy 'mcp': a project the MCP server makes, untrusted too, its messages saying so (#2981)
// start: what it starts with (core/project-start.js, #7892): circuit, no device (#3780: an empty one or a Circuit example's,
// no board, no constraints); multi, several devices (its bench empty, or a System example's); single or none, one
// (under the name's lock: two at once were both made, one over the other, #9797)
export async function createProject(o) {
  await settleRenames().catch(() => {});   // (a project's old name, its rename left halfway, is not taken over by a new one, #11407: before the lock, it takes two)
  return projectNameError(o.name) ? create(o) : lockProject(o.name, () => create(o));   // (no project's name: refused, no lock)
}

async function create({ name, template: given = 'empty', device, board, start = null, fromOutside = false, madeBy = null }) {
  const template = exampleName(given);   // (an example's old name, #5894)
  // (a circuit starts empty or from a Circuit or simulation-only example, multi-device empty or from a System example: core/project-start.js, #4702)
  const refused = createRefusal(start, template);
  if (refused) throw new HttpError(400, refused);
  const dir = projectPlace(name);
  const taken = takenName(name, await fs.readdir(workspaceDir()).catch(() => []), await exists(dir));
  if (taken) throw new HttpError(409, taken);
  const marks = { ...(fromOutside ? { trusted: false } : {}), ...(madeBy === 'mcp' ? { trusted: false, madeBy } : {}) };
  // (what it is made of, in memory: core/project-create.js, as the browser edition's; an import's files are its own)
  const made = await newProject({ name, example: template && template !== 'empty' ? await exampleNamed(template) : null, device, board, start, marks, asGiven: fromOutside });
  if (made.error) throw new HttpError(400, made.error);
  // (made in a hidden folder, then moved into place: whole or not at all, a server stopped on the way too, #11405; one that
  // fails taken back, its trust record with it, as the browser edition's, #9761)
  return madeAside(name, () => takenBack(async undo => {
    const at = projectDir(name);   // (the hidden folder)
    undo(name, () => fs.rm(at, { recursive: true, force: true }));
    for (const d of made.dirs) await fs.mkdir(path.join(at, d), { recursive: true });
    for (const [f, data] of Object.entries(made.files)) {
      await fs.mkdir(path.dirname(safeJoin(at, f)), { recursive: true });
      await fs.writeFile(safeJoin(at, f), data);
    }
    if (made.pins) await boardConstraints(at, made.json);
    await flushTree(at, { folders: false });   // (on the disk before the folder is moved into place, madeAside's flushing its folders, #11552)
    // (its silinx.json last: until then its folder is no project, whoever lists them, and never a trusted one's of an
    // untrusted project, #3413)
    return writeProject(name, made.json);
  }), { place: () => recordMade(dir, { fromOutside, madeBy }), unplace: () => trustStore.forget(trustStore.folderKey(dir)) });
}

// (#4735: a project the user makes, recorded as trusted just before it is in its place; an import's and the MCP
// server's never)
async function recordMade(dir, { fromOutside, madeBy }) {
  if (fromOutside || madeBy === 'mcp') return;
  if (!trustStore.hasRecords()) await recordedTrust(dir, null);   // (the migration first: this project is not yet one)
  await trustStore.record(dir, null);
}

/** Writes the board's values (its clock, CLK_HZ; its buttons', switches' and LEDs' levels, BTN_LOW, SW_LOW, LED_LOW;
 *  its digit enables' level, AN_LOW, #3884) as the defaults of the generics of a project's top that has them (core/board-generics.js,
 *  #3710): topForBoard's result and the board's name, or null (nothing changed). */
export async function boardGenerics(dir, pj) {
  const r = resolveBoard(pj.board, { part: pj.device?.part });
  if (!r || !pj.top) return;
  const sources = [];
  for (const f of pj.files || []) {
    if (f.role === 'sim' || !/^(vhdl|verilog)$/.test(f.lang)) continue;
    try { sources.push({ path: f.path, lang: f.lang, text: textOfBytes(await fs.readFile(safeJoin(dir, f.path))) }); } catch { /* missing (or outside the project): skipped */ }
  }
  const top = topForBoard(sources, pj.top, r);
  if (top) await writeAtomic(safeJoin(dir, top.path), sameEncoding(top.text, await fs.readFile(safeJoin(dir, top.path))).data);   // (#9326)
  return top ? { ...top, board: r.board.name } : null;
}

/** Writes a project's UCF from its board's pin table (ports matched by name: clk, led, sw, btn,
 *  seg, an…), as Update Constraints does in the interface. */
export async function boardConstraints(dir, pj) {
  const r = resolveBoard(pj.board, { part: pj.device?.part });
  if (!r || !pj.top) return;
  // (a constraints path that names the project's description or a hidden file, from a hand-made silinx.json: not
  // written, #3411)
  if (pj.constraints) {
    const n = normalizePath(pj.constraints);
    const reason = n.reason || (isProjectFile(n.path) ? `${PROJECT_FILE}, the project's description` : null);
    if (reason) throw new HttpError(400, `the constraints file '${pj.constraints}' is not written: ${reason}`);
  }
  const sources = [];
  for (const f of pj.files || []) {
    if (f.role === 'sim' || !/^(vhdl|verilog)$/.test(f.lang)) continue;
    try { sources.push({ path: f.path, lang: f.lang, text: await fs.readFile(safeJoin(dir, f.path), 'utf8') }); } catch { /* missing (or outside the project): skipped */ }
  }
  // the HDL of its drawings and C sources too (a test design's top is one, #1746)
  try {
    const { viewSources } = await import('./ise.js');
    for (const v of await viewSources(pj, dir, sources)) if (v.text) sources.push({ path: v.path, lang: v.lang, text: v.text });
  } catch { /* none */ }
  let design;
  try { design = elaborate(compile([...primitiveSources(sources), ...sources]), pj.top); } catch { return; }
  if (!design?.top) return;
  // (core/board-constraints.js: the interface's Update Constraints, the ports no board name matches by direction, #4732)
  const { text } = boardConstraintsFile(pj.top, design.top.ports.map(ucfPort), { ...r.board, device: r.device, resources: r.resources }, topGenerics(design.top));
  // (the project's own paths, as every other: inside its folder, #479; its folder made, as a test design has none, #1746)
  const file = safeJoin(dir, pj.constraints || `constraints/top${constraintsExtOf(r.device)}`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await writeAtomic(file, text);
}
