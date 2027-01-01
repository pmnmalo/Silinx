// The MCP server's tools of a project's import and export (server/mcp.js, #2674), as the File menu's: Export Project
// (.zip)… (a .zip written on the disk, to Silinx or to Xilinx ISE: its window's software, #3703, the tool's kind) and
// Import Project… (from a .zip, a .xise with its folder, or a project folder; its software read from the files), through the server's own functions
// (server/project-zip.js, as the export.zip and import-zip routes). A file written is a new one: an export never
// replaces a file; an import makes a new project. Where the interface has the user choose the file, the client
// names it: both tools take only the paths of one exchange folder (the user's Downloads, where the interface's
// exports land, or SILINX_MCP_FOLDER), symbolic links that leave it included, so that an assistant led astray by
// what it read reaches nothing else of the disk. Import Source / Add Copy of Source / Import Test Bench (#3546) copies
// files of the same folder into a project (core/import-source.js, as the interface's dialog).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as P from './projects.js';
import { toolError, readProject, diagLine, STR, PROJECT, writeWhole } from './mcp-util.js';
import { noDevice, devicesOnBench } from '../core/project-devices.js';
import { findBoard } from '../core/devices.js';
import { mcuBoard } from '../core/bench-doc.js';
import { foldName } from '../core/fold-name.js';
import { hiddenName, nativeRealOf, realOf } from './paths.js';
import { configDir } from './toolchain.js';
import { deviceDir } from '../core/import-source.js';
import { benchTexts } from './bench-texts.js';
import { VIEW_RE } from '../core/drawing-kinds.js';

const KINDS = { xilinx: 'a Xilinx ISE project', silinx: 'a Silinx project' };
const MAX_FILES = 5000;

/** The exchange folder: SILINX_MCP_FOLDER, else the user's Downloads. */
export const exchangeDir = () => path.resolve(process.env.SILINX_MCP_FOLDER || path.join(os.homedir(), 'Downloads'));

// a path of the exchange folder (relative to it, or absolute inside it), also once its symbolic links are followed
export async function exchangePath(p, what) {
  const dir = exchangeDir();
  // (a path as the results name it, <exchange folder>/a.zip, #3418: the folder's own)
  if (typeof p === 'string' && /^<exchange folder>(?:[\\/]|$)/.test(p)) p = p.replace(/^<exchange folder>[\\/]?/, '') || '.';
  if (typeof p !== 'string' || !p) throw toolError(`${what}: a path in the exchange folder`);
  let root;
  // (resolved as realOf resolves the path, not by the system's realpath, which expands a short name the path keeps, #5023)
  try { await fsp.access(dir); root = realOf(dir); } catch { throw toolError('no exchange folder (the user\'s Downloads, or the folder SILINX_MCP_FOLDER names)'); }
  const full = path.resolve(dir, p);
  const outside = () => toolError(`${what}: '${p}' is outside the exchange folder (SILINX_MCP_FOLDER sets another)`);
  const under = (f, d) => f === d || f.startsWith(d + path.sep);
  if (!under(full, dir) && !under(full, root)) throw outside();
  // (where it really is: its deepest part that exists resolved, paths.js realOf, #4769)
  const real = realOf(full);
  if (!under(real, root)) throw outside();
  // a hidden file or folder of it (.ssh, .config, .zshenv), by the name given or once its links are followed, as no
  // project's file route takes one (#3036, server/paths.js hiddenName)
  const rel = path.relative(under(full, dir) ? dir : root, full), relReal = path.relative(root, real);
  const hidden = [...rel.split(path.sep), ...relReal.split(path.sep)].find(s => s && hiddenName(s));
  if (hidden) throw toolError(`${what}: '${p}' is a hidden file or folder ('${hidden}'), which no tool reads nor writes`);
  // a symbolic link as the file itself, or one on the way that leads nowhere: refused, whatever it names (a dangling
  // link is not resolved by realOf, which keeps its name under its folder, so the checks above see it inside; a file
  // written there would be created where the link points)
  const base = under(full, dir) ? dir : root, steps = path.relative(base, full).split(path.sep).filter(Boolean);
  for (let i = 0, q = base; i < steps.length; i++) {
    q = path.join(q, steps[i]);
    const st = await fsp.lstat(q).catch(() => null);
    if (!st) break;
    if (st.isSymbolicLink() && (i === steps.length - 1 || !(await fsp.stat(q).catch(() => null)))) throw toolError(`${what}: '${p}' is a symbolic link, which no tool follows in the exchange folder`);
  }
  // the workspace and Silinx's configuration folder are no part of it (an exchange folder that holds them, the home
  // folder: a file written there would be a project, or Silinx's settings), as the system names them
  const fold = s => (FOLDS ? foldName(s) : s);
  for (const [d, name] of [[P.workspaceDir(), 'the workspace'], [configDir(), 'Silinx\'s configuration folder']]) {
    const dr = nativeRealOf(path.resolve(d));
    if (under(fold(nativeRealOf(real)), fold(dr)) || under(fold(nativeRealOf(root)), fold(dr))) throw toolError(`${what}: '${p}' is in ${name}, not in the exchange folder: ${under(fold(nativeRealOf(root)), fold(dr)) ? 'set SILINX_MCP_FOLDER to a folder outside it' : 'give a path of the exchange folder outside it'}`);
  }
  return full;
}
const FOLDS = process.platform === 'darwin' || process.platform === 'win32';

/** A file of the exchange folder (a path exchangePath gave) written: a new one only (`wx`: a link put there meanwhile
 *  is not followed), or, with `replace`, a new file beside it renamed over it (which replaces a link, never writes
 *  through one). `taken` is the refusal's message when the file is there already and `replace` is not given. */
export async function writeExchange(full, data, { replace = false, taken } = {}) {
  if (!replace) {
    try { await fsp.writeFile(full, data, { flag: 'wx' }); } catch (e) { throw e.code === 'EEXIST' ? toolError(taken) : e; }
    return;
  }
  const tmp = path.join(path.dirname(full), `${path.basename(full)}.${process.pid}.${Date.now().toString(36)}.tmp`);
  await fsp.writeFile(tmp, data, { flag: 'wx' });
  try { await fsp.rename(tmp, full); } catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
}

// a folder's files as a zip's entries ([{ path, data }], its paths relative to dir), the hidden ones left out (an
// import takes none), and those skip(rel) leaves out (a file's or a folder's path); at most the zip's limits
// (core/zip.js ZIP_LIMITS) and MAX_FILES files
export async function folderEntries(dir, skip = () => false) {
  const { ZIP_LIMITS } = await import('../core/zip.js');
  const out = [];
  let total = 0;
  const walk = async (sub) => {
    for (const d of await fsp.readdir(path.join(dir, sub), { withFileTypes: true })) {
      const rel = sub ? `${sub}/${d.name}` : d.name;
      if (d.name.startsWith('.') || skip(rel)) continue;
      if (d.isDirectory()) { await walk(rel); continue; }
      if (!d.isFile()) continue;
      if (out.length >= MAX_FILES) throw toolError(`the folder has more than ${MAX_FILES} files: not a project's`);
      const data = await fsp.readFile(path.join(dir, rel));
      total += data.length;
      if (data.length > ZIP_LIMITS.maxEntry || total > ZIP_LIMITS.maxTotal) throw toolError(`the folder is larger than ${ZIP_LIMITS.maxTotal >> 20} MB, the most an import takes`);
      out.push({ path: rel, data });
    }
  };
  await walk('');
  return out;
}

// why a project (`pj`) has no PS's ps/ to copy into (#6100): a single device project not on a Zynq board, a System's node `at` on a
// board with no PS; else null
async function psRefusal(name, pj, at, Z) {
  if (!at) return Z.boardPsRefusal(pj);
  const [{ projectDeviceInfo }, { benchFileOf }] = await Promise.all([import('../core/project-device-info.js'), import('../core/bench-doc.js')]);
  const tree = await P.fileTree(name), doc = benchFileOf(tree);
  const n = projectDeviceInfo(pj, { files: tree, texts: await benchTexts(name, tree, doc) }).nodes.find(x => x.id === at);
  return Z.psOfBoard(n?.board, n?.variant) ? null : `${at} has no PS: a Zynq board's (${Z.zynqBoardsSaid()})`;
}

export const TRANSFER_TOOLS = [
  {
    name: 'export_project', title: 'Export a project (.zip)',
    description: 'Write a project as a .zip into the exchange folder (the user\'s Downloads, or SILINX_MCP_FOLDER), as the File menu\'s Export Project (.zip)… does, kind the software chosen in its window: xilinx (an ISE project: its .xise, its sources, the schematics as ISE\'s, a C source as its HDL) or silinx (the whole project, for Import Project…). The file must not exist: an export never replaces one.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, kind: { type: 'string', enum: Object.keys(KINDS), description: 'xilinx (default) or silinx (a project with no device: silinx alone, its default).' },
      path: STR('The .zip to write, in the exchange folder: its name (traffic.zip), a path in it, or an absolute path inside it; it must not exist yet.'),
    }, required: ['project', 'path'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, kind: given, path: to }) {
      const pj = await readProject(name);
      const kind = given ?? (noDevice(pj) ? 'silinx' : 'xilinx');   // (a design project's: Silinx's, #3891)
      if (!KINDS[kind]) throw toolError(`kind: one of ${Object.keys(KINDS).join(', ')}`);
      const file = await exchangePath(to, 'path');
      if (!/\.zip$/i.test(file)) throw toolError(`path: '${to}' is not a .zip`);
      if (!fs.existsSync(path.dirname(file)) || !fs.statSync(path.dirname(file)).isDirectory()) throw toolError(`no folder '${path.dirname(file)}'`);
      if (fs.existsSync(file)) throw toolError(`'${file}' exists: an export does not replace a file (give another path)`);
      const { exportProjectZip } = await import('./project-zip.js');
      const { zip, warnings } = await exportProjectZip(P, name, kind, { copy: true });   // (a copy given out, as the menu's: #4205)
      // (a file that appeared meanwhile is not replaced either)
      try { await fsp.writeFile(file, zip, { flag: 'wx' }); } catch (e) { throw toolError(e.code === 'EEXIST' ? `'${file}' exists: an export does not replace a file (give another path)` : e.message); }
      if (kind === 'silinx') await (await import('./backup-store.js')).record(P.projectDir(name), 'export');   // (its back-up, #4971)
      const lines = [...warnings.map(w => `WARNING: ${w}`), `Exported '${name}' as ${KINDS[kind]}: ${file} (${zip.length} bytes).`];
      return { text: lines.join('\n'), data: { project: name, kind, path: file, folder: exchangeDir(), bytes: zip.length, warnings } };
    },
  },
  {
    name: 'import_project', title: 'Import a project',
    description: 'Make a new project in the workspace from one in the exchange folder (the user\'s Downloads, or SILINX_MCP_FOLDER), as the File menu\'s Import Project… does, the format read from the files (a silinx.json first, then a .xise; a .xpr or .qpf/.qsf: not yet), or format\'s: a .zip, an ISE project\'s .xise (in a folder of its own) or a project folder (ISE\'s or Silinx\'s, its build folder left out). Its sources, constraints and other files are copied (not ISE\'s outputs nor hidden files); returns the files listed but not found, and the import\'s warnings.',
    inputSchema: { type: 'object', properties: {
      name: STR('The new project\'s name (letters, digits, - and _).'),
      from: STR('The .zip, the .xise or the project folder, in the exchange folder: its name, a path in it, or an absolute path inside it.'),
      format: { type: 'string', enum: ['silinx', 'xilinx'], description: 'The project\'s format, when the files hold both a silinx.json and a .xise (default: found in the files, the silinx.json first).' },
    }, required: ['name', 'from'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ name, from, format = null }) {
      const src = await exchangePath(from, 'from');
      let st;
      try { st = await fsp.stat(src); } catch { throw toolError(`no file or folder '${src}'`); }
      if (fs.existsSync(P.projectDir(name))) throw toolError(`project '${name}' already exists (delete_project, or another name)`);
      // (never the exchange folder as a whole, the user's Downloads: a .xise at its root would take every file there
      // with it, #3412)
      const xise = !st.isDirectory() && /\.xise$/i.test(src);
      if ((st.isDirectory() || xise) && await fsp.realpath(st.isDirectory() ? src : path.dirname(src)) === await fsp.realpath(exchangeDir())) {
        throw toolError(st.isDirectory() ? `from: '${from}' is the exchange folder itself: give a project's own folder in it`
          : `from: '${from}' is at the exchange folder's root, with whatever else is there: put the ISE project in a folder of its own and import that folder's .xise`);
      }
      let entries;
      // (a Silinx project's folder, its silinx.json at its root and no .xise there: its files as its export's zip, its
      // build folder left out, #3965, core/project-folder.js)
      if (st.isDirectory()) {
        const { silinxFolderSkips } = await import('../core/project-folder.js');
        const top = await fsp.readdir(src);
        // (a silinx.json describing its own files, or with no .xise beside it, #8849: else Silinx's settings beside an
        // ISE project)
        const { describesFiles } = await import('../core/project-software.js');
        const pj = top.find(n => /^silinx\.json$/i.test(n));
        const silinx = format ? format === 'silinx' : !!pj && (!top.some(n => /\.xise$/i.test(n)) || describesFiles(await fsp.readFile(path.join(src, pj), 'utf8').catch(() => '')));
        entries = await folderEntries(src, silinx ? silinxFolderSkips : undefined);
      }
      else if (xise) {
        if (format === 'silinx') throw toolError(`from: '${from}' is a Xilinx ISE project's .xise, not a Silinx project`);
        // the .xise chosen first: the import takes the first of the shallowest
        const all = await folderEntries(path.dirname(src));
        const me = path.basename(src);
        entries = [...all.filter(e => e.path === me), ...all.filter(e => e.path !== me)];
      } else if (/\.zip$/i.test(src)) {
        const { ZIP_LIMITS } = await import('../core/zip.js');
        if (st.size > ZIP_LIMITS.maxEntry) throw toolError(`the zip is larger than ${ZIP_LIMITS.maxEntry >> 20} MB, the most an import takes`);
        entries = new Uint8Array(await fsp.readFile(src));
      } else throw toolError(`from: '${src}' is not a .zip, a .xise or a folder`);
      // through the import gate (#2830), as the interface's import: a zip's caps checked while it is read, each file's
      // name and content; its refusals are the result's warnings
      const { GateError, gateEntries, gateZip } = await import('../core/import-gate.js');
      let gated;
      try {
        if (entries instanceof Uint8Array) { const { NODE_CODEC } = await import('./impl-routes.js'); gated = await gateZip(entries, NODE_CODEC); }
        else gated = gateEntries(entries);
      } catch (e) { throw e instanceof GateError ? toolError(e.message) : e; }
      // its project (#8837, core/project-software.js detectProject, as Import Project…'s): a silinx.json first, else a
      // .xise; a .xise given its own; none, or one of software Silinx does not read yet, or two ISE projects side by side,
      // refused with what it looks for
      const { describesFiles, detectProject, silinxJsonOf } = await import('../core/project-software.js');
      const pjPath = silinxJsonOf(gated.files.map(e => e.path)), pjFile = pjPath && gated.files.find(e => e.path === pjPath);
      // (a project file the gate refused too: the import says why, importProjectEntries)
      const paths = [...gated.files.map(e => e.path), ...gated.refusals.map(x => x.path)];
      const found = detectProject(xise ? [path.basename(src)] : paths, xise ? 'xilinx' : format, { silinxProject: !pjFile || describesFiles(Buffer.from(pjFile.data).toString('utf8')) });
      if (found.error) throw toolError(found.error);
      const { importProjectEntries } = await import('./project-zip.js');
      let r;
      try { r = await importProjectEntries(P, name, gated, toolError, { software: found.software }); } catch (e) {
        if (e.toolError) throw e;
        throw toolError(e.message);
      }
      const pj = r.project;
      const kind = found.software === 'xilinx' ? 'Xilinx ISE' : 'Silinx';
      // (a bench of several devices said by its devices, #9169: not a single FPGA's top, board and device)
      const devices = found.software === 'xilinx' ? null : devicesOnBench(await readProject(name).catch(() => null));
      const what = devices?.length > 1 ? `its bench's ${devices.length} devices, ${devices.map(d => findBoard(d.board)?.name ?? mcuBoard(d.board)?.name ?? d.board ?? d.type).join(', ')}`
        : `top ${pj.top || '(none)'}, test bench ${pj.simTop || '(none)'}, ${pj.board || 'no board'} (${pj.device ? `${pj.device.part}${pj.device.package}${pj.device.speed}` : 'no device'})`;
      const lines = [...r.warnings.map(w => `WARNING: ${w}`), ...r.missing.map(m => `WARNING: ${m}: listed by the project, not found`),
        `Imported the ${kind} project as '${name}': ${what}, ${(pj.files || []).length} source(s)${r.extra.length ? `, ${r.extra.length} other file(s)` : ''}.`];
      return { text: lines.join('\n'), data: { project: name, kind: found.software, found: found.found, top: pj.top || null, simTop: pj.simTop || null, board: pj.board || null, device: pj.device || null, files: (pj.files || []).map(f => f.path), extra: r.extra, missing: r.missing, warnings: r.warnings }, untrusted: r.warnings.length ? 'the import\'s warnings, which name its files' : undefined };   // (else the project's, the zip's or the folder's names: untrustedOf, #6241)
    },
  },
  {
    name: 'import_source', title: 'Import Source (Add Copy of Source)',
    description: 'Copy files of the exchange folder (the user\'s Downloads, or SILINX_MCP_FOLDER) into a project, as Import Source / Add Copy of Source does (Import Test Bench: association sim): HDL, HLS C, memory files (.mem, .hex) and drawings (.json, HDL made) to src/ (sim/ with sim), a constraints file of the device\'s family to constraints/ (the project\'s when it has none). The device\'s files only. Each through the import gate (one refused is not copied: a warning); a drawing named with a VHDL or Verilog reserved word is refused; an existing file is replaced only with replace, once read (read_file).',
    inputSchema: { type: 'object', properties: {
      project: PROJECT,
      files: { type: 'array', items: { type: 'string' }, description: 'The files to copy, in the exchange folder: names, paths in it, or absolute paths inside it.' },
      association: { type: 'string', enum: ['design', 'impl', 'sim'], description: 'design (All: Implementation + Simulation, default), impl (Implementation only) or sim (Simulation only: Import Test Bench).' },
      replace: { type: 'boolean', description: 'Replace a file the project has already (default: left as it is, a warning).' },
      node: STR('A device of the bench, the files in its folder (default: the first FPGA).'),
      ps: { type: 'boolean', description: 'Into the Zynq PS\'s ps/ (its .c, .h, .s, .S, .ld): a Zynq board\'s, or a device\'s.' },
    }, required: ['project', 'files'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true },
    async run({ project: name, files, association: role = 'design', replace = false, node = null, ps = false }) {
      const before = await readProject(name);
      if (!files.length) throw toolError('files: the files to copy, in the exchange folder');
      const { importSourceFile, assignImported } = await import('../core/import-source.js');
      // (the device's files only, in its node's folder, #5873: core/source-types.js)
      const [{ sourceDevice }, { importFileRefusal }] = await Promise.all([import('./mcp-new-source.js'), import('../core/source-guard.js')]);
      const { place, kind, device } = await sourceDevice(name, before, { node });
      const at = place?.node ?? null;
      // (a Zynq's PS program's files, into its ps/, #6100: core/zynq-ps.js)
      const Z = ps ? await import('../core/zynq-ps.js') : null;
      if (ps) { const why = await psRefusal(name, before, at, Z); if (why) throw toolError(`ps: ${why}`); }
      // the files first, all of them: one that is not there, or not a source, copies none
      const srcs = [];
      for (const f of files) {
        const full = await exchangePath(f, 'files');
        if (!(await fsp.stat(full).catch(() => null))?.isFile()) throw toolError(`files: no file '${full}'`);
        const why = ps ? Z.psImportRefusal(path.basename(full)) : importFileRefusal(kind, path.basename(full), device);
        if (why) throw toolError(`files: ${why}`);
        srcs.push(full);
      }
      const tree = await P.fileTree(name);
      const lines = [], written = [], refused = [];
      // (the project's modules: a copy declaring a name its place or the Library has refused, #7732, #9242, as the interface's)
      const { libraryModules } = await import('../core/import-source.js');
      const drawn = new Map();   // (a drawing's HDL file: its drawing)
      for (const f of tree.filter((x) => VIEW_RE.test(x))) { try { const g = JSON.parse(await P.readFile(name, f)).generatedFile; if (g) drawn.set(g, f); } catch { /* not a drawing */ } }
      const { mods: named, devices } = await (await import('../core/module-names.js')).projectNames(P, name);
      const library = [...named.filter((m) => m.kind !== 'package').map((m) => ({ ...m, drawing: drawn.get(m.file) })), ...libraryModules(tree.filter((f) => /\.json$/i.test(f)).map((path) => ({ path })))];
      for (const full of srcs) {
        const base = path.basename(full);
        // (through the import gate, #2830; a drawing named with a reserved word refused, #679: core/import-source.js)
        const c = importSourceFile(base, new Uint8Array(await fsp.readFile(full)), role, at, { ps, device: deviceDir(before), src: place?.location, library, devices });
        if (c.refused) { lines.push(`${c.refused === 'gate' ? 'WARNING' : 'ERROR'}: ${c.message}`); refused.push({ path: c.path, message: c.message }); continue; }
        if (c.warning) lines.push(`WARNING: ${c.warning}`);
        if (tree.includes(c.path) && !replace) {
          const message = `${c.path} already exists in the project: not replaced with the copy of ${base} (replace: true replaces it).`;
          lines.push(`WARNING: ${message}`);
          refused.push({ path: c.path, message });
          continue;
        }
        // (one the project has, changed since the assistant last read or wrote it, or never read: not replaced, #9426)
        const { refusal } = await writeWhole(name, c.path, c.text);
        if (refusal) { lines.push(`WARNING: ${refusal}`); refused.push({ path: c.path, message: refusal }); continue; }
        if (!written.includes(c.path)) written.push(c.path);
      }
      if (!written.length) return { text: [...lines, 'No source file added.'].join('\n'), data: { project: name, added: [], refused, constraints: null }, isError: true, untrusted: 'the names of the files copied' };
      // the association (role) of exactly the files written, and the constraints file
      await P.updateProject(name, p => assignImported(p, written, role, tree, at, { ps }));
      // (a PS's first .c its device's program, alone or beside others, #11686)
      if (ps) { const files = await P.fileTree(name); await (await import('../core/zynq-ps-new.js')).importedPs(P, name, written, before, { files, texts: await benchTexts(name, files, (await import('../core/bench-doc.js')).benchFileOf(files)) }); }
      // a drawing: its HDL file made (#3184), as the interface does when it reads the project again
      const { adoptDrawing, syncDrawing } = await import('./drawing-sync.js');
      for (const f of written.filter(f => VIEW_RE.test(f))) {
        const sync = await syncDrawing(P, name, f) || await adoptDrawing(P, name, f);
        lines.push(...(sync?.messages || []));
      }
      lines.push(`Added ${written.length} source file(s).`);
      // an HDL file's module named with a reserved word (#679): a warning, as the interface's
      const { compile } = await import('../core/compile.js');
      const { reservedModuleDiags } = await import('../core/reserved.js');
      const pj = await P.readProject(name);
      const hdl = await Promise.all(pj.files.filter(f => written.includes(f.path) && (f.lang === 'vhdl' || f.lang === 'verilog'))
        .map(async f => ({ path: f.path, lang: f.lang, text: await P.readFile(name, f.path) })));
      let units = [];
      try { units = compile(hdl).parsed.flatMap(p => (p.units || []).filter(u => u.kind === 'module').map(u => ({ name: u.name, file: p.file, line: u.loc?.line }))); } catch { /* none */ }
      lines.push(...reservedModuleDiags(units).map(diagLine));
      const added = written.map(p => ({ path: p, role: pj.files.find(f => f.path === p)?.role || null }));
      return { text: lines.join('\n'), data: { project: name, added, refused, constraints: pj.constraints || null }, untrusted: 'the names of the files copied' };
    },
  },
];
