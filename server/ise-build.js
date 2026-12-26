// The build folder of a project, out of server/ise.js: <project>/build/ with the copies of its design sources (its drawings'
// generated HDL too), its constraints and ISE's scripts (server/ise-scripts.js); the other back ends' sources too (Vivado's,
// Quartus's, the Silinx toolchain's).

import { benchFileOf, BENCH_PATH } from '../core/bench-doc.js';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { FAMILY_INFO, deviceFamily, isIseFamily, constraintsFormatOf } from '../packages/silinx-fpga/src/parts.js';
import { hierarchySources, leftOutWarning, notBuiltLine } from '../core/top-hierarchy.js';
import '../core/c-hdl-ready.js';   // (viewHdl of a C source)
import { loadPrimitives } from '../core/unisim-lazy.js';
import { loadCircuitHdl, needsCircuitHdl } from '../core/circuit-hdl-lazy.js';   // (#9987)
import { validateDevice, findBoard } from './devices.js';
import { vendorFlash } from '../core/vendor-flash.js';
import { hiddenIn, within } from './paths.js';
import { keepSources } from './build-sources.js';
import { IDENT } from './ident.js';
import { explicitSensitivity } from '../core/xst-sensitivity.js';
import { unconstrainedPorts, pinsTaken } from '../core/auto-pins.js';
import { isGeneratedSource, roleIn, viewHdl } from '../core/view-hdl.js';
import { deviceScopes, inCpuNode, modulesOfSources } from '../core/drawing-code.js';
import { nodeSources } from '../core/device-sources.js';
import { blackboxesIn, blackboxModels } from '../core/c-blackbox.js';
import { ownBench } from '../core/project-devices.js';
import { simBench } from '../core/circuit.js';
import { STEPS, normalizeSteps, generatePrj, generateXst, generateUt, generateRunSh } from './ise-scripts.js';

// a Verilog include file, copied into the build folder wherever it is in the project
const HEADER = /\.(vh|svh|h|inc|vinc)$/i;

// the project's own parts set (its modules' chips, its KiCad parts and part packages) when one of its circuits `views` holds
// one, as Check Circuit has them (#9701): the project read from its folder
const OWN_PART = /"type"\s*:\s*"[a-z]+:/i;
async function circuitParts(project, projectDir, disk, views, hdl) {
  const readFile = (name, f) => fs.readFile(path.join(projectDir, f), 'utf8');
  for (const f of views.filter(x => /\.circ\.json$/i.test(x))) {
    if (!OWN_PART.test(await readFile('', f).catch(() => ''))) continue;
    const { useProjectParts } = await import('../core/circuit-kicad.js');
    await useProjectParts({ readFile, fileTree: async () => disk, readProject: async () => project, readSources: async () => hdl }, project.name);
    return;
  }
}
// whether a path is in the project's System's CPU nodes' folders (core/drawing-code.js inCpuNode), its System document
// read from the disk
async function cpuNodeOf(project, projectDir, disk) {
  const texts = {};
  for (const f of [benchFileOf(disk)].filter(Boolean)) { try { texts[f] = await fs.readFile(path.join(projectDir, f), 'utf8'); } catch { /* unreadable */ } }
  return { cpu: inCpuNode(project, { files: disk, texts }), scopes: deviceScopes(project, { files: disk, texts }) };   // (each device its own, #10308)
}

/**
 * The project's drawn sources without an HDL file (schematics, ASM charts, state diagrams, truth
 * tables, #177): their HDL made for the build, [{ path, lang, text, module, errors }]. hdl: the
 * project's HDL sources [{ path, lang, text }] (the schematics' module symbols). bench: the bench that holds a circuit
 * too, a design module of the simulation (#9135, core/circuit.js simBench).
 */
export async function viewSources(project, projectDir, hdl = [], { bench = false } = {}) {
  const out = (project.excluded || []);
  const disk = await walkFiles(projectDir);
  // (.c too: #1531; not a System's CPU node's C sources and drawings: its board's program, #5486)
  const { cpu, scopes } = await cpuNodeOf(project, projectDir, disk);
  // (nor a Circuit or an FPGA project's bench: a drawing alone, #6834; but in the simulation's when it holds a circuit, #9135)
  const simBenchOf = async f => { try { return simBench(project, f, await fs.readFile(path.join(projectDir, f), 'utf8')); } catch { return false; } };
  const ownOut = bench && disk.includes(BENCH_PATH) && await simBenchOf(BENCH_PATH) ? () => false : f => ownBench(project, f);
  const views = disk.filter(f => isGeneratedSource(f) && !out.includes(f) && !/^build\//.test(f) && !cpu(f) && !scopes.foreign(f) && !ownOut(f));
  if (!views.length) return [];
  if (needsCircuitHdl(views)) await loadCircuitHdl();
  // (a drawing whose HDL file is gone, deleted or removed from the project, is one without it: #231)
  const inProject = new Set((project.files || []).map(f => f.path).filter(f => disk.includes(f)));
  const modules = modulesOfSources(hdl), modulesAt = scopes.modulesAt(hdl, modules);
  await circuitParts(project, projectDir, disk, views, hdl);
  const res = [];
  const hdlFile = scopes.hdlFile(hdl, modules);   // (a module an HDL file defines: that file)
  const hls = await blackboxesIn(disk, f => fs.readFile(path.join(projectDir, f), 'utf8'));   // (#1903)
  const models = blackboxModels(hls);   // (a blackbox's C model: the C simulation's, not a module, #2854)
  for (const f of views.filter(v => !models.has(v))) {
    const r = viewHdl(f, await fs.readFile(path.join(projectDir, f), 'utf8'), { modules: modulesAt(f), linked: p => inProject.has(p), lang: project.preferredLanguage, hls, role: roleIn(project, f) });
    if (r && r.text && hdlFile(r.module, f) == null) res.push(r);
    else if (r && !r.text && r.errors.length) res.push(r);
  }
  return res;
}

/** sourcesOnly: the sources alone (another back end's build, server/vivado.js): no device check, no constraints, no
 *  ISE script. */
export async function generateBuild(project, projectDir, { steps, sourcesOnly = false } = {}) {
  const warnings = [];
  const top = project.top;
  if (!top) throw Object.assign(new Error('project has no top module set (project.top)'), { status: 400 });
  if (!IDENT.test(top)) throw Object.assign(new Error(`invalid top module name '${top}'`), { status: 400 });
  const device = project.device || {};
  const fam = deviceFamily(device);
  // (a family the open toolchain alone implements, #2295, or whose constraints are not UCF, the 7-series' XDC, #3146: its sources and
  // constraints only)
  const ise = !sourcesOnly && (!FAMILY_INFO[fam] || (isIseFamily(fam) && constraintsFormatOf(device) === 'ucf'));
  const devErr = ise ? validateDevice(device) : [];
  if (devErr.length) throw Object.assign(new Error(devErr.join('; ')), { status: 400 });

  // synthesis: the files of every view and the implementation-only ones (not the simulation-only ones)
  const design = (project.files || []).filter(f => ['design', 'impl'].includes(f.role || 'design') && (f.lang === 'verilog' || f.lang === 'vhdl'));
  // every file path of the project stays inside its folder (silinx.json comes from an imported zip too)
  const inside = rel => {
    const full = path.resolve(projectDir, rel);
    if (full === projectDir || !within(projectDir, full)) throw Object.assign(new Error(`file path escapes project: ${rel}`), { status: 400 });
    // (a hidden file or folder, .git/config, is no part of the project: never built nor copied, #3036)
    const hidden = hiddenIn(projectDir, full);
    if (hidden) throw Object.assign(new Error(`file path is a hidden file or folder, no part of the project: ${rel} ('${hidden}')`), { status: 400 });
    return full;
  };
  // the drawn sources without an HDL file: their HDL made here (#177)
  const hdlTexts = [];
  for (const f of design) { const full = inside(f.path); try { hdlTexts.push({ path: f.path, lang: f.lang, text: await fs.readFile(full, 'utf8') }); } catch { /* missing: reported below */ } }
  const drawn = await viewSources(project, projectDir, hdlTexts);
  for (const v of drawn) for (const e of v.errors) warnings.push(e);
  if (!design.length && !drawn.some(v => v.text)) throw Object.assign(new Error('project has no design (role "design") HDL files'), { status: 400 });
  // (only the top's hierarchy, as ISE: a file with errors outside it left out, a warning saying so, #4421)
  // (with the headers the build copies, below: the sources' `include)
  const headers = [];
  for (const rel of (await walkFiles(projectDir)).filter(r => HEADER.test(r) && !/^build\//.test(r))) { try { headers.push({ path: rel, text: await fs.readFile(path.join(projectDir, rel), 'utf8') }); } catch { /* unreadable */ } }
  await loadPrimitives();   // (#7107)
  const read = [...hdlTexts, ...drawn.filter(v => v.text).map(v => ({ path: v.path, lang: v.lang, text: v.text }))], own = nodeSources(project, read);   // (a device's: no module twice, #10308)
  const cut = new Map(read.filter(s => !own.includes(s)).map(s => [s.path, own.find(o => o.path === s.path)?.text ?? null]));
  const { left, notBuilt } = hierarchySources(own, top, { headers });
  const leftPaths = new Set(left.map(l => l.path));
  for (const l of left) warnings.push(leftOutWarning(l, top));
  // (a module of the device's its top does not instantiate: not built, said, #7197)
  const notes = notBuiltLine(notBuilt, top) ? [notBuiltLine(notBuilt, top)] : [];
  const kept = f => !leftPaths.has(f.path) && cut.get(f.path) !== null;

  const buildDir = path.join(projectDir, 'build');
  const srcDir = path.join(buildDir, 'src');
  // the build folder is written and emptied: never through a link a project folder brought along
  if (!within(projectDir, buildDir)) throw Object.assign(new Error('the build folder is a link out of the project'), { status: 400 });
  await dropLinks(buildDir);
  await fs.rm(srcDir, { recursive: true, force: true });
  await fs.mkdir(srcDir, { recursive: true });
  if (!sourcesOnly) await keepSources(projectDir, project);   // (what its netlist models are made from, #9827)

  // Copy sources, preserving their relative layout under build/src/ (paths stay unique).
  const sources = [];
  for (const f of design) {
    const from = inside(scriptSafe(noSettingsScript(f.path)));
    if (!kept(f)) continue;
    if (!fss.existsSync(from)) { warnings.push(`missing source file ${f.path} (skipped)`); continue; }
    // (its path inside the project, as resolved: a '..' of silinx.json's never reaches past build/src/, #2956)
    const rel = path.relative(projectDir, from).split(path.sep).join('/');
    const to = path.join(srcDir, rel);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await (cut.has(f.path) ? fs.writeFile(to, cut.get(f.path)) : fs.copyFile(from, to));
    sources.push({ ...f, buildPath: `src/${rel}` });
  }
  for (const v of drawn) {
    if (!v.text || !kept(v)) continue;
    const rel = `${scriptSafe(v.path).split(/[\\/]/).join('/')}.${v.lang === 'vhdl' ? 'vhd' : 'v'}`;   // e.g. src/top.sch.json.vhd (#2956)
    const to = path.join(srcDir, rel);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.writeFile(to, cut.get(v.path) ?? v.text);
    sources.push({ path: v.path, lang: v.lang, role: 'design', buildPath: `src/${rel}`, generated: true });
  }
  if (!sources.length) throw Object.assign(new Error('none of the design source files exist'), { status: 400 });

  // Verilog include files (.vh/.svh/.h/.inc) anywhere in the project are copied too.
  const includeDirs = new Set();
  for (const rel of await walkFiles(projectDir)) {
    if (!HEADER.test(rel)) continue;
    scriptSafe(rel);
    const to = path.join(srcDir, rel);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(path.join(projectDir, rel), to);
    includeDirs.add(path.posix.dirname(`src/${rel}`));
  }
  for (const s of sources) if (s.lang === 'verilog') includeDirs.add(path.posix.dirname(s.buildPath));

  if (!ise) {
    const name = !sourcesOnly && project.constraints && fss.existsSync(inside(project.constraints)) ? path.basename(noSettingsScript(project.constraints)) : null;
    if (name) await fs.copyFile(inside(project.constraints), path.join(buildDir, name));
    return { buildDir, top, device, files: name ? [name] : [], sources, hasUcf: !!name, constraintsFile: name, warnings, notes, steps: [] };
  }
  await forXst(buildDir, sources);

  // Constraints.
  let hasUcf = false;
  let ucfText = '';
  const ucfOut = path.join(buildDir, `${top}.ucf`);
  if (project.constraints && fss.existsSync(inside(project.constraints))) {
    ucfText = await fs.readFile(inside(project.constraints), 'utf8');
    hasUcf = true;
  }
  // the port bits Silinx's board assignment put on a header pin, the board having no pin for them (#3709): warned
  for (const m of ucfText.matchAll(/^NET\s+"([^"]+)"[^#\n]*#\s*no pin on the board: on the header pin (\S+)[ \t]*$/gm))
    warnings.push(`${m[1]}: the ${project.board || 'board'} has no pin for it; it is on the header pin ${m[2]} (the board's constraints)`);
  // Top-level port bits without a LOC. ISE's placer crashes (segfault in "Design Feasibility Check")
  // when it has to choose I/O sites itself under x86 emulation (Apple Silicon), so Silinx chooses
  // them: run.sh assigns free general-purpose pins from partgen's package file. With a board this
  // would put signals on arbitrary board pins, so it is refused instead.
  const unplaced = await unconstrainedPorts(sources.map(f => ({ ...f, text: fss.readFileSync(path.join(buildDir, f.buildPath), 'utf8') })), top, ucfText);
  await fs.rm(path.join(buildDir, 'autopins.txt'), { force: true });
  await fs.rm(path.join(buildDir, 'usedpins.txt'), { force: true });
  if (unplaced.length) {
    if (project.board) throw Object.assign(new Error(`${unplaced.length} top-level port bit(s) have no pin location (LOC) for the ${project.board} board: ${unplaced.slice(0, 12).map(u => u.net).join(', ')}${unplaced.length > 12 ? ', …' : ''}. Assign them in I/O Pin Planning (or remove the board in Design Properties).`), { status: 400 });
    await fs.writeFile(path.join(buildDir, 'autopins.txt'), unplaced.map(u => `${u.net} ${u.dir} ${u.clock ? 'clock' : 'io'}`).join('\n') + '\n');
    await fs.writeFile(path.join(buildDir, 'usedpins.txt'), [...pinsTaken(ucfText).keys()].map(p => `${p}\n`).join(''));
    warnings.push(`${unplaced.length} port bit(s) have no LOC constraint (${unplaced.slice(0, 8).map(u => u.net).join(', ')}${unplaced.length > 8 ? ', …' : ''}): Silinx assigns free I/O pins automatically - do NOT program real hardware with this bitstream`);
    hasUcf = true;
  } else if (!hasUcf) {
    warnings.push(`no constraints file (${project.constraints || 'project.constraints not set'}) - do NOT program real hardware with this bitstream`);
  }
  if (hasUcf) await fs.writeFile(ucfOut, ucfText); else await fs.rm(ucfOut, { force: true });

  const defaultSteps = normalizeSteps(steps);
  const files = {
    [`${top}.prj`]: generatePrj(sources),
    [`${top}.xst`]: generateXst({ top, device, impl: project.impl || {}, includeDirs: [...includeDirs].sort() }),
    [`${top}.ut`]: generateUt({ impl: project.impl || {}, family: deviceFamily(device) }),
    // (a board whose maker's tool writes its flash over its USB: the PROM bitstream as a .bin too, #3711)
    [`${top}_prom.ut`]: generateUt({ impl: { ...(project.impl || {}), startupClk: 'Cclk' }, family: deviceFamily(device), binary: !!vendorFlash(findBoard(project.board), top) }),
    'run.sh': generateRunSh({ top, device, hasUcf, defaultSteps: STEPS, impl: project.impl || {} }),
  };
  for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(buildDir, name), text);
  await fs.chmod(path.join(buildDir, 'run.sh'), 0o755);
  await fs.mkdir(path.join(buildDir, 'xst', 'projnav.tmp'), { recursive: true });
  return { buildDir, top, device, files: Object.keys(files).concat(hasUcf ? [`${top}.ucf`] : []), sources, hasUcf, warnings, notes, steps: defaultSteps };
}

// A file copied into the build folder is never named as a settings script (settings64.sh, settings32.sh, any case): the
// build folder stays on the ssh host after a run, and a settings script found there would be sourced (#3407)
const SETTINGS_NAME = /(^|[\\/])settings(32|64)\.sh$/i;
function noSettingsScript(rel) {
  if (SETTINGS_NAME.test(String(rel))) throw Object.assign(new Error(`${rel}: a file named ${path.basename(String(rel))} is not copied into the build folder (the name of ISE's settings script)`), { status: 400 });
  return rel;
}

// A path as XST's script and project file quote it: nothing that would end its quotes or its option
function scriptSafe(rel) {
  if (/["{}\x00-\x1f]/.test(rel)) throw Object.assign(new Error(`file path not allowed in XST's script: ${JSON.stringify(rel)}`), { status: 400 });
  return rel;
}

// XST's copies of the sources (#6869): a process(all), which XST does not parse, with its sensitivity list written out
async function forXst(buildDir, sources) {
  const texts = [];
  for (const s of sources) texts.push({ path: s.buildPath, lang: s.lang, text: await fs.readFile(path.join(buildDir, s.buildPath), 'utf8') });
  for (const [rel, text] of explicitSensitivity(texts)) await fs.writeFile(path.join(buildDir, rel), text);
}

// The symbolic links under a folder removed (the links, not what they point to)
async function dropLinks(dir) {
  let ents = [];
  try { ents = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) await fs.rm(p, { force: true });
    else if (e.isDirectory()) await dropLinks(p);
  }
}

async function walkFiles(dir, base = '') {
  const out = [];
  let ents = [];
  try { ents = await fs.readdir(path.join(dir, base), { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (e.name.startsWith('.') || (base === '' && (e.name === 'build' || e.name === 'node_modules'))) continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await walkFiles(dir, rel)); else if (e.isFile()) out.push(rel);   // never a link
  }
  return out;
}
