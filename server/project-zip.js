// A whole project as a zip, out and in (out of server/xise-routes.js's export.zip and import-zip routes, #2674, so
// that the MCP server exports and imports a project as the interface does):
//   kind 'xilinx': a Xilinx ISE project — <name>.xise, its sources, ISE schematics (.sch); no Silinx-only files
//     (silinx.json, ASM charts, Silinx schematics); C sources as their HDL (#2320); VHDL with no process(all) (#6870)
//   kind 'silinx': the whole Silinx project as it is — silinx.json and every project file
// and the entries of a zip (or of a folder read as one) made into a new project: its .xise (an ISE project) or its
// silinx.json (a Silinx one), every other file kept with its path.
import { withoutDeviceSettings, projectFromBench } from '../core/device-settings.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { withoutSerials } from '../core/usb-id.js';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { createZip } from '../core/zip.js';
import { isDefaultConstraints } from '../core/project-defaults.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { deviceDir } from '../core/import-source.js';
import { gateMessages, normalizePath, requireGated } from '../core/import-gate.js';
import { markUntrusted } from '../core/trust.js';
import { PROJECT_FILE } from '../core/fold-name.js';
import { ANCESTOR_FILE, giveCopy, originOf, receivedCopy, snapshotText } from '../core/project-rev.js';
import { readSnapshot, saveSnapshot } from './project-snapshots.js';
import { hiddenName } from './paths.js';
import { readProjectWhole } from './whole-read.js';
import { textOfBytes } from '../core/file-bytes.js';
import { exportCSources, exportIseSchematics, exportXise } from './xise.js';
import { iseSvWarnings } from '../core/xise.js';
import { ISE_ONLY_OUTPUT, SILINX_ONLY, describesFiles, projectFile, silinxJsonOf } from '../core/project-software.js';
import '../core/c-hdl-ready.js';   // (viewHdl of a C source)
import { isCSource } from '../core/view-hdl.js';
import { ISE_OUTPUT, NODE_CODEC, importXiseProject } from './impl-routes.js';
import { parseDescription } from '../core/project-json.js';
import { explicitSensitivity, hdlOf } from '../core/xst-sensitivity.js';

const xiseName = project => `${project.name}.xise`;

// why a file was not read, with no path of the server's (#4760): an HTTP error's message, else the file system's code
const whyNot = e => (e.status === 404 || e.code === 'ENOENT' ? 'not found' : e.status ? e.message : e.code || 'unreadable');

/** The texts of a project's listed files: { path: text } (a missing or unreadable one left out, said in warnings when
 *  given, #4760). */
export async function sourcesOf(P, name, project, warnings = null) {
  const out = {};
  for (const f of project.files || []) {
    try { out[f.path] = await P.readFile(name, f.path); } catch (e) { warnings?.push(`${f.path}: not read (${whyNot(e)}): left out of the export`); }
  }
  return out;
}

/** A project as a zip: { zip (bytes), file (its name), warnings } (the export's warnings: the schematics', the C's).
 *  copy (a Silinx zip given out: Export Project, the MCP's export_project, #4205): the copy's silinx.json names its
 *  origin, and the zip carries its ancestor (ANCESTOR_FILE), which the project keeps too (core/project-rev.js).
 *  The project as it is at one moment (#9937): read again when its files change meanwhile, then refused, saying what
 *  changed; a file that is there and cannot be read refused too, by its name. */
export async function exportProjectZip(P, name, kind = 'xilinx', { copy = false } = {}) {
  await P.readProject(name);   // (none there, or damaged: said)
  const own = kind === 'silinx' ? /\.xise$/i : null;
  const { text, first: project, tree, files } = await readProjectWhole(P, name, { first: () => P.readProject(name), skip: rel => (own ? own.test(rel) : rel === xiseName({ name })) });
  const textAt = rel => files.get(rel).toString('utf8');
  if (kind === 'silinx') {
    const entries = [{ path: 'silinx.json', data: text }];
    // (a bench's boards with no serial number: this computer's, never an export's, #8232)
    for (const [rel, data] of files) entries.push({ path: rel, data: /\.circ\.json$/i.test(rel) ? withoutSerials(rel, textAt(rel)) : data });
    if (copy) await asCopy(P, name, entries);
    return { zip: await createZip(entries, NODE_CODEC), file: `${name}-silinx.zip`, warnings: [] };
  }
  // (a SystemVerilog source: ISE reads none, said, #8034; the file kept and listed, as the user's)
  const unread = [...iseSvWarnings(project)];
  // (one its description lists that is not among its files, in build/ or spelled in another case, read on its own)
  const sources = await sourcesOf({ readFile: async (n, f) => (files.has(f) ? textOfBytes(files.get(f)) : P.readFile(n, f)) }, name, project, unread);
  // Silinx schematics go out as ISE schematics (.sch), listed in the .xise in place of their HDL
  const docs = {};
  for (const rel of tree.filter(f => /\.sch\.json$/i.test(f))) {
    try { docs[rel] = JSON.parse(textAt(rel)); }
    catch (e) { unread.push(`${rel}: not read (${e instanceof SyntaxError ? 'not JSON' : whyNot(e)}): no ISE schematic made of it`); }
  }
  const sch = exportIseSchematics(project, docs, sources);
  // C sources go out as their HDL (#2320)
  const cSources = {};
  for (const rel of tree.filter(isCSource)) cSources[rel] = textAt(rel);
  const c = exportCSources(project, cSources, sources);
  for (const f of c.files) sources[f.path] = f.text;
  const xml = exportXise(project, { sources, schematics: sch.schematics, extraFiles: [...sch.extraFiles, ...c.extraFiles], exists: p => tree.includes(p) });
  // (XST does not parse VHDL-2008's process(all): the VHDL with its sensitivity lists written out, as the ISE build
  // gives it, #6870)
  const forXst = explicitSensitivity(hdlOf(sources));
  const entries = [];
  const generated = [...sch.files, ...c.files].map(f => (forXst.has(f.path) ? { ...f, text: forXst.get(f.path) } : f)), warnings = [...unread, ...sch.warnings, ...c.warnings];
  const added = new Set(generated.map(f => f.path));
  for (const rel of tree) {
    if (rel === xiseName(project) || added.has(rel) || SILINX_ONLY.test(rel) || isCSource(rel)) continue;
    entries.push({ path: rel, data: forXst.has(rel) ? forXst.get(rel) : files.get(rel) });
  }
  entries.unshift({ path: xiseName(project), data: xml }, ...generated.map(f => ({ path: f.path, data: f.text })));
  return { zip: await createZip(entries, NODE_CODEC), file: `${name}.zip`, warnings };
}

// a Silinx zip's entries made a copy's (#4205): its silinx.json with its origin, its ancestor carried; the project's id
// written when it had none, the snapshot kept
async function asCopy(P, name, entries) {
  const json = JSON.parse(Buffer.from(entries[0].data).toString('utf8'));
  const files = Object.fromEntries(entries.slice(1).map(e => [e.path, Buffer.from(e.data).toString('utf8')]));
  const o = originOf(json);
  const r = await giveCopy(json, files, { kept: o ? await readSnapshot(P, name, o.rev) : null });
  if (r.changed) await P.updateProject(name, cur => ({ ...cur, id: r.base.id }));
  if (r.keep) await saveSnapshot(P, name, r.snapshot);
  entries[0] = { path: 'silinx.json', data: `${JSON.stringify(r.copy, null, 2)}\n` };
  if (r.snapshot) entries.push({ path: ANCESTOR_FILE, data: snapshotText(r.snapshot) });
}

/** A new project `name` from the entries of a zip or a folder, as the import gate let them through (core/import-gate.js
 *  gateZip / gateEntries, #2830): { project, missing, warnings, extra (the files copied that are neither its sources nor its
 *  constraints) }, the gate's refusals first in the warnings.
 *  bad(message): the error of an entry set that is not a project. Its project: its silinx.json, else its .xise (#8837,
 *  core/project-software.js projectFile), or `software`'s (the MCP's explicit format). */
export async function importProjectEntries(P, name, gated, bad, { software = null } = {}) {
  const entries = requireGated(gated, 'importProjectEntries');
  // a project this import made and could not finish (a file that cannot be written, a full disk) removed again, so that
  // a half-built project is never left and the import can be done again (no 409, #4758); one that was there, kept
  const dir = P.projectDir(name);
  const there = await fs.stat(dir).then(() => true, () => false);
  try { return await importInto(P, name, gated, entries, bad, software); } catch (e) {
    if (!there && e.status !== 409) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});   // (409: another's, made meanwhile)
    throw e;
  }
}
async function importInto(P, name, gated, entries, bad, software) {
  const text = e => Buffer.from(e.data).toString('utf8');
  // its project (#8837, #8849): a silinx.json describing its own files first, else a .xise (Silinx's settings beside it,
  // a silinx.json of no files, taken with it), or `software`'s; the silinx.json, if any, read by either: a Silinx
  // project's description, or the settings an ISE project takes
  const pjAny = entries.find(e => e.path === silinxJsonOf(entries.map(x => x.path)));
  const pf = projectFile(entries.map(e => e.path), software === 'xilinx' || software === 'silinx' ? software : null, { silinxProject: !pjAny || describesFiles(text(pjAny)) });
  const xiseEntry = pf?.software === 'xilinx' ? entries.find(e => e.path === pf.path) : undefined;
  const pjEntry = pf ? pjAny : undefined;
  const root = (xiseEntry || pjEntry) ? path.posix.dirname((xiseEntry || pjEntry).path) : '';
  const rel = p => (root === '.' || !root ? p : p.startsWith(root + '/') ? p.slice(root.length + 1) : null);
  let result;
  if (xiseEntry) {
    const provided = {};
    for (const e of entries) { const r = rel(e.path); if (r !== null) provided[r] = text(e); provided[path.posix.basename(e.path)] ??= text(e); }
    result = await importXiseProject(P, name, text(xiseEntry), provided);
  } else if (pjEntry) {
    await P.createProject({ name, template: 'empty', fromOutside: true });
    result = { project: await P.readProject(name), missing: [], warnings: [] };
  } else {
    // (a project file the import gate refused: why)
    const refused = gated.refusals.find(x => /(\.xise|(^|\/)silinx\.json)$/i.test(x.path));
    throw bad(refused ? `${refused.path}: not imported: ${refused.reason}` : 'the zip contains no .xise (ISE project) and no silinx.json');
  }
  // (an ISE project's own outputs are left out anyway: their refusals not said; a path that leaves the project always is)
  const quiet = { test: p => ISE_OUTPUT.test(p) && !p.split('/').includes('..') };
  result.warnings.unshift(...gateMessages(gated, { quiet: xiseEntry ? quiet : null }));
  // copy every other file of the project folder (ASM charts, memory files, docs...) keeping its path.
  // ISE import: the sources were written by importXiseProject and ISE's own outputs are skipped.
  // Silinx export: nothing is written yet (the empty project's default constraints path is not a
  // file) and the zip is the whole project, so every file is restored whatever its extension.
  const written = new Set(xiseEntry ? (result.project.files || []).map(f => f.path).concat(result.project.constraints || []) : []);
  // (a Silinx project's .xise beside it not taken, but one its description lists, #8849; ISE's own outputs never, its
  // narrower list: core/project-software.js ISE_ONLY_OUTPUT)
  let described = new Set();
  if (pjEntry && !xiseEntry) try { described = new Set(JSON.parse(text(pjEntry).replace(/^\uFEFF/, '')).files.map(f => f?.path)); } catch { /* no list */ }
  const extra = [];
  for (const e of entries) {
    const r = rel(e.path);
    if (r === null || written.has(r) || (/\.xise$/i.test(r) && !described.has(r)) || P.isProjectFile(r) || (xiseEntry && ISE_OUTPUT.test(r))) continue;
    if (pjEntry && !xiseEntry && r === ANCESTOR_FILE) continue;   // (a copy's ancestor: kept apart, below, #4205)
    // the path in the project, once the root folder is taken off, by the import gate's rules again (#3405): the gate
    // checked the zip's path, p/build/top.bit, where build/ (Silinx's own: the bitstream, the reports) is not first
    const gatedRel = normalizePath(r);
    if (gatedRel.reason) { result.warnings.push(`${e.path}: not imported: ${gatedRel.reason}`); continue; }
    const norm = gatedRel.path;
    if (!xiseEntry && ISE_ONLY_OUTPUT.test(norm)) continue;   // (a Silinx project's import: ISE's own outputs left out, silently)
    // (no hidden file or folder: an export has none, and a .git/ or an editor's settings would run commands)
    if (norm.startsWith('..') || path.posix.isAbsolute(norm) || norm.split('/').some(hiddenName)) continue;
    const to = P.safeJoin(P.projectDir(name), norm);
    if (await P.isProjectFileAt(P.projectDir(name), to)) continue;   // (silinx.json by another spelling: ſilinx.json, #2956)
    await fs.mkdir(path.dirname(to), { recursive: true });
    await P.writeAtomic(to, Buffer.from(e.data), P.projectDir(name));   // (whole or not at all, #4758)
    extra.push(norm);
  }
  // Silinx export: restore the settings ISE does not know about (board, stimuli, language...)
  let project = await P.readProject(name);
  if (pjEntry) {
    let saved = null;
    // (its byte order mark skipped; one that is no JSON said, its settings not restored, #4755)
    try { saved = parseDescription(text(pjEntry)); } catch (e) { result.warnings.push(`silinx.json: not read (${e.message}): its settings not restored`); }
    // (a description of format 3, #7191: the settings it has not are its bench's part's, never the new project's defaults; one of
    // before, those it has not are the defaults, as they were)
    let format3 = false;
    try { format3 = Number(JSON.parse(text(pjEntry).replace(/^\uFEFF/, '')).version) >= 3; } catch { /* not read: said above */ }
    // (a single device's settings on its bench's part, #7191: the zip's description read with the zip's bench)
    const benchEntry = entries.find((e) => rel(e.path) === BENCH_PATH);
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) saved = projectFromBench(saved, benchEntry ? text(benchEntry) : null);
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      // its file paths stay inside the project (a path that leaves it is dropped, with a warning), and are names the
      // import gate takes: no hidden file, no silinx.json (a write target once the constraints are updated, #3411)
      const safe = p => { try { P.safeJoin(P.projectDir(name), p); return true; } catch { return false; } };
      const why = p => { const n = normalizePath(p); return n.reason || (P.isProjectFile(n.path) ? `${PROJECT_FILE}, the project's description` : null); };
      const keep = (p, what) => {
        if (typeof p !== 'string' || !safe(p)) { result.warnings.push(`silinx.json: ${what} path outside the project dropped (${p})`); return false; }
        const reason = why(p);
        if (reason) { result.warnings.push(`silinx.json: ${what} path '${p}' dropped: ${reason}`); return false; }
        return true;
      };
      if (Array.isArray(saved.files)) saved.files = saved.files.filter(f => keep(f?.path, 'file'));
      if (typeof saved.constraints === 'string' && saved.constraints && !keep(saved.constraints, 'constraints')) delete saved.constraints;
      const exists = p => { try { return fss.existsSync(P.safeJoin(P.projectDir(name), p)); } catch { return false; } };
      // (its constraints path dropped, or none: its device's default where its sources are, at the root or in the device's
      // folder they share, never the empty project's made first, xc3s250e/, #7330)
      const made = project.constraints, defaulted = !xiseEntry && !(typeof saved.constraints === 'string' && saved.constraints);
      if (defaulted) {
        const d = deviceDir({ files: Array.isArray(saved.files) ? saved.files : [] });
        saved.constraints = `${d ? `${d}/` : ''}constraints/top${constraintsExtOf(saved.device ?? project.device)}`;
      }
      project = await P.updateProject(name, cur => ({ ...(xiseEntry || !format3 ? cur : withoutDeviceSettings(cur, saved)), ...(xiseEntry ? { board: saved.board ?? cur.board, stimuli: saved.stimuli || {}, preferredLanguage: saved.preferredLanguage, ...(saved.vhdlStandard === '2008' ? { vhdlStandard: '2008' } : {}), impl: { ...cur.impl, ...saved.impl } } : { ...saved, name, trusted: false }) }));
      // (the empty project's own device folder, made first and left empty: taken away, #7330)
      const first = typeof made === 'string' && made.includes('/constraints/') ? made.split('/')[0] : null;
      if (!xiseEntry && first && project.constraints?.split('/')[0] !== first) {
        for (const sub of ['src', 'sim', 'constraints', '']) await fs.rmdir(P.safeJoin(P.projectDir(name), sub ? `${first}/${sub}` : first)).catch(() => {});
      }
      if (!xiseEntry) {
        for (const f of Array.isArray(saved.files) ? saved.files : []) if (f?.path && !exists(f.path)) result.missing.push(f.path);
        // (a constraints file not in the zip is missing, but the device's default, a new project's not written yet, #4288, #4356)
        const c = saved.constraints;
        if (typeof c === 'string' && c && !defaulted && !isDefaultConstraints(c, saved.device, saved.top) && !exists(c) && !result.missing.includes(c)) result.missing.push(c);
      }
    }
  }
  // a copy's origin kept, an id of its own, its ancestor kept apart, checked (#4205)
  if (pjEntry && !xiseEntry) {
    const anc = entries.find(e => rel(e.path) === ANCESTOR_FILE);
    const c = await receivedCopy(project, anc ? text(anc) : null);
    project = await P.updateProject(name, cur => { const { origin, ...rest } = cur; return { ...rest, id: c.json.id, ...(c.json.origin ? { origin: c.json.origin } : {}) }; });   // eslint-disable-line no-unused-vars
    if (c.snapshot) await saveSnapshot(P, name, c.snapshot);
    result.warnings.push(...c.warnings);
  }
  // a project from outside: trusted only once the user says so (#2830, core/trust.js)
  project = await P.updateProject(name, markUntrusted);
  // the other files: neither a source nor the constraints, as an ISE import's (a Silinx zip's sources are copied with
  // them above: not counted twice, #5253)
  const listed = new Set((project.files || []).map(f => f.path).concat(project.constraints || []));
  return { project, missing: result.missing, warnings: result.warnings, extra: extra.filter(p => !listed.has(p)) };
}
