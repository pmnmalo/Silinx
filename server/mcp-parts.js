// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The MCP server's part packages (#6394, core/part-check.js, core/part-package.js, core/part-library.js): a circuit's
// new parts with their own behaviour, as data. import_part, export_part and part_libraries (server/mcp-kicad.js) take
// them too, through the functions here; new_part and edit_part write one, as the circuit editor's New Part… and Edit
// Part… do. Into a project's parts/ (parts/<id>.silinx-part.json) or the user's library (~/.silinx/parts/,
// server/part-library.js). Every text of a package is the package's own: the results that hold it are labelled
// untrusted (#6241).
import fsp from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT, clip } from './mcp-util.js';
import { exchangePath, writeExchange } from './mcp-transfer.js';

const PART_UNTRUSTED = 'the part package\'s names and texts';
const PKG_RE = /\.silinx-part\.json$/i;
/** Whether an exchange folder's file is a part package (by its name). */
export const isPackageName = (file) => PKG_RE.test(String(file ?? ''));

const mods = async () => ({ ...await import('../core/part-check.js'), ...await import('../core/part-package.js'), ...await import('../core/part-library.js'), ...await import('./part-library.js') });
// (a refusal of the checks: its reason, as the interface says it)
async function checked(fn) {
  const { PartError } = await import('../core/part-check.js');
  try { return await fn(); } catch (e) { if (e instanceof PartError || e.name === 'GateError') throw toolError(e.message); throw e; }
}
const intoOf = (into) => {
  if (into != null && into !== 'project' && into !== 'library') throw toolError('into: project or library');
  return into ?? 'project';
};
const projectFor = async (into, name) => {
  if (into === 'library') { if (name != null) throw toolError('project: not with into library (your library is outside the projects)'); return null; }
  await readProject(name);
  return name;
};
// a part written into the project or the library: the result's lines
async function put(into, name, text, opts) {
  const M = await mods();
  if (into === 'library') {
    const r = await checked(() => M.addToLibrary(M.libraryStore(), text, opts));
    const t = M.partTests(r.part);   // (its test vectors, #6394 phase 3)
    return { text: [`${r.part.id} ${r.replaced ? 'replaced in' : 'added to'} your library: ${r.part.number}, ${r.part.name}: ${M.partSummary(r.part)}${M.testSummary(t)}`, ...[...M.partWarnings(r.part), ...M.testWarnings(t)].map((w) => `WARNING: ${r.part.id}: ${w}`)].join('\n'),
      data: { into, id: r.part.id, replaced: r.replaced, part: M.manifestOf(r.part) }, untrusted: PART_UNTRUSTED };
  }
  const r = await checked(() => M.importPartText(P, name, text, opts));
  return { text: r.lines.join('\n'), data: { into, project: name, path: r.path, id: r.part.id, replaced: r.replaced, part: M.manifestOf(r.part) }, untrusted: PART_UNTRUSTED };
}

/** import_part's package: a .silinx-part.json of the exchange folder, or a part of the user's library (`userPart`),
 *  into the project's parts/ or the library. */
export async function importPackage({ project: name, file, userPart, link, cataloguePart, into: i, replace }) {
  const into = intoOf(i);
  await projectFor(into, name);
  const M = await mods();
  let text;
  if (link != null) {
    // (a part's link, #6394 phase 5: its package read and checked, core/part-link.js)
    const { readPartLink } = await import('../core/part-link.js');
    try { text = (await readPartLink(String(link))).text; } catch (e) { if (e.linkError) throw toolError(`link: ${e.message}`); throw e; }
  } else if (cataloguePart != null) {
    // (a part of the online catalogue, #6563: its pinned index, then its file, each one's SHA-256 checked)
    const cat = await catalogueOf();
    const e = cat.parts.find((x) => x.id === String(cataloguePart));
    if (!e) throw toolError(`catalogue_part: the catalogue has no part '${String(cataloguePart).slice(0, 40)}' (part_libraries with packages: true lists them)`);
    text = (await fromCatalogue((C, get) => C.cataloguePart(get, e))).text;
  } else if (userPart != null) {
    if (into === 'library') throw toolError('user_part: into a project (it is in your library)');
    const x = await checked(() => M.libraryPart(M.libraryStore(), String(userPart)));
    if (!x) throw toolError(`user_part: your library has no part '${String(userPart).slice(0, 40)}' (part_libraries with user: true lists them)`);
    text = x.text;
  } else {
    const full = await exchangePath(file, 'file');
    let st;
    try { st = await fsp.lstat(full); } catch { throw toolError(`file: no file '${file}' in the exchange folder`); }
    if (!st.isFile()) throw toolError(`file: '${file}' is not a file`);
    if (st.size > M.PART_LIMITS.bytes) throw toolError(`file: '${file}' is over ${M.PART_LIMITS.bytes / 1024} KB`);
    text = await fsp.readFile(full, 'utf8');
  }
  return put(into, name, text, { replace });
}

/** export_part's package: the project's (or, no project, the library's) part `id` written into the exchange folder. */
export async function exportPackage({ file, part: id, project: name, replace, link = false }) {
  const M = await mods();
  if (typeof id !== 'string' || !id) throw toolError('part: the id of the part package to export');
  const full = link ? null : await exchangePath(file, 'file');
  if (!link && !replace) { try { await fsp.stat(full); throw toolError(`file: '${file}' is in the exchange folder already (replace: true replaces it)`); } catch (e) { if (e.toolError) throw e; } }
  let part;
  if (name != null) {
    await readProject(name);
    const rel = M.partPackagePath(id);
    if (!/^[a-z][a-z0-9_]*$/.test(id) || !(await P.fileTree(name)).includes(rel)) throw toolError(`part: no part package '${id.slice(0, 40)}' in ${name}'s parts/`);
    part = await checked(async () => M.checkPartText(await P.readFile(name, rel)));
  } else {
    const x = await checked(() => M.libraryPart(M.libraryStore(), id));
    if (!x) throw toolError(`part: your library has no part '${id.slice(0, 40)}'`);
    part = x.part;
  }
  if (link) {
    // (its link, #6394 phase 5: the package in the address, the Pages site's, as Share Project… makes a design's)
    const [{ partLink }, { SITE_URL }] = await Promise.all([import('../core/part-link.js'), import('../core/design-link.js')]);
    let url;
    try { url = await partLink(SITE_URL, part); } catch (e) { throw toolError(e.message); }
    return { text: `The link of the part ${part.id} (${part.number}) of ${name ?? 'your library'}: ${url}`, data: { link: url, id: part.id, length: url.length } };
  }
  const out = M.partFile(part).text;
  await writeExchange(full, out, { replace, taken: `file: '${file}' is in the exchange folder already (replace: true replaces it)` });
  return { text: `${path.basename(full)} written: the part ${part.id} (${part.number}) of ${name ?? 'your library'}`, data: { file: path.basename(full), bytes: Buffer.byteLength(out), id: part.id } };
}

// (the online catalogue, #6563: core/part-catalogue.js, its files fetched by the server from its allowed hosts, kept)
async function fromCatalogue(fn) {
  const [C, { pinnedFile }] = await Promise.all([import('../core/part-catalogue.js'), import('./kicad-libraries.js')]);
  try { return await fn(C, pinnedFile); } catch (e) { throw toolError(`the parts catalogue: ${e.message}`); }
}
const catalogueOf = () => fromCatalogue((C, get) => C.readCatalogue(get));

/** part_libraries' online catalogue of part packages (#6563): its parts matching the query. */
export async function catalogueLibrary(query) {
  const [{ searchCatalogue, CATALOGUE_PIN }, cat] = await Promise.all([import('../core/part-catalogue.js'), catalogueOf()]);
  const found = searchCatalogue(cat, query);
  const lines = [...found.map((p) => `${p.id}: ${p.number}, ${p.name}${p.category ? ` [${p.category}]` : ''}${p.revision ? ` ${p.revision}` : ''} — ${p.behaviour}${p.licence ? ` (${p.licence})` : ''}`),
    ...(found.length ? [] : [`No part of the catalogue matches '${query}'.`])];
  return { text: clip(lines.join('\n')), data: { commit: CATALOGUE_PIN.commit, parts: found.map(({ file, bytes, sha256, ...p }) => p) }, untrusted: PART_UNTRUSTED };
}

/** part_libraries' user's library: its parts (each checked again), those left out and why. */
export async function userLibrary(query) {
  const M = await mods();
  const { parts, dropped } = await checked(() => M.readLibrary(M.libraryStore()));
  const q = String(query ?? '').toLowerCase().trim();
  const found = parts.map((x) => x.part).filter((p) => !q || [p.id, p.name, p.number, p.description, p.category, p.author].some((v) => v && v.toLowerCase().includes(q)));
  const lines = [...found.map((p) => `${p.id}: ${p.number}, ${p.name}${p.category ? ` [${p.category}]` : ''}${p.revision ? ` ${p.revision}` : ''} — ${M.partSummary(p)}${p.licence ? ` (${p.licence})` : ''}`),
    ...(found.length ? [] : [q ? `No part of your library matches '${query}'.` : 'Your library has no part (import_part with into: library, new_part).']), ...dropped.map((d) => `WARNING: left out: ${d}`)];
  return { text: clip(lines.join('\n')), data: { parts: found.map((p) => ({ id: p.id, name: p.name, number: p.number, behaviour: p.behaviour.kind, ...(p.category ? { category: p.category } : {}), ...(p.licence ? { licence: p.licence } : {}) })), dropped }, untrusted: PART_UNTRUSTED };
}

const PACKAGE = { type: 'object', description: 'The part package, as its .silinx-part.json holds it: format, version, id, name, number, footprint, pins, behaviour (drawn, or a table), and optional texts and drawing (docs: circuits).' };
const INTO = { type: 'string', enum: ['project', 'library'], description: 'Into the project\'s parts/ (default) or your library (no project).' };

export const PART_TOOLS = [
  {
    name: 'new_part', title: 'New part package',
    description: 'Make a new circuit part with its own behaviour, as the circuit editor\'s New Part…: a part package (data, never the page\'s code: drawn only, a truth table, a state machine or a module of HDL run in Silinx\'s simulator), checked and written into the project\'s parts/<id>.silinx-part.json or your library. An id there already is refused (edit_part changes it).',
    inputSchema: { type: 'object', properties: { project: PROJECT, into: INTO, package: PACKAGE }, required: ['package'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    async run({ project: name, into: i, package: pkg }) {
      const into = intoOf(i);
      await projectFor(into, name);
      return put(into, name, JSON.stringify(pkg ?? null), { how: 'edit_part changes it' });   // (it has no replace, #11364)
    },
  },
  {
    name: 'edit_part', title: 'Edit or remove a part package',
    description: 'Change a part package of the project\'s parts/ or your library, as the circuit editor\'s Edit Part…: its whole package given again (its id the same), checked; or remove it (Remove). The project\'s circuits that use it take the change.',
    inputSchema: { type: 'object', properties: { project: PROJECT, into: INTO, id: STR('The part package\'s id.'), package: PACKAGE,
      remove: { type: 'boolean', description: 'Remove it instead.' } }, required: ['id'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    async run({ project: name, into: i, id, package: pkg, remove = false }) {
      const into = intoOf(i);
      await projectFor(into, name);
      const M = await mods();
      if (remove === (pkg != null)) throw toolError('package or remove: one of them');
      const sid = String(id);
      if (into === 'library') {
        if (remove) { await checked(() => M.removeFromLibrary(M.libraryStore(), sid)); return { text: `${sid} removed from your library`, data: { into, id: sid, removed: true } }; }
        if (!(await M.libraryStore().list()).some((x) => x.id === sid)) throw toolError(`id: your library has no part '${sid.slice(0, 40)}' (new_part makes one)`);
      } else {
        const rel = M.partPackagePath(sid);
        if (!/^[a-z][a-z0-9_]*$/.test(sid) || !(await P.fileTree(name)).includes(rel)) throw toolError(`id: no part package '${sid.slice(0, 40)}' in ${name}'s parts/ (new_part makes one)`);
        if (remove) { await P.deleteFile(name, rel); return { text: `${rel} removed`, data: { into, project: name, path: rel, removed: true } }; }
      }
      if (pkg?.id !== sid) throw toolError(`package: its id is not '${sid.slice(0, 40)}' (a part keeps its id: new_part makes another)`);
      return put(into, name, JSON.stringify(pkg), { replace: true });
    },
  },
];
