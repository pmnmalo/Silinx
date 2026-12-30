// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project of before migrated when it opens, in one place for the server (server/bench-migrate.js: the project's opening,
// GET /projects/:p, and the MCP's tools) and the browser's store (web/js/project-store.js), #7201: the steps the project
// model's phases (#7189) add go here only. In order: a bench of format 3, bench/bench.circ.json, moved to the root
// (#7426, format 4), and the modules its devices list from outside lib/ moved into its Library (#7428,
// core/library-migrate.js); a device named as one of the root's own folders renamed (#7426, core/reserved-names.js); a Circuit
// project or an FPGA single device project with no bench gets
// its bench (#6834, core/project-bench.js); a single device's project of before, its files at its root, moved into its
// device's folder (#7013, core/device-folder.js singleDeviceLayout); a multi-device project of before migrated onto its
// bench (#6477, core/bench-migrate.js), or a single device project's bench of before, shield/shield.circ.json, renamed
// bench.circ.json (#6788); a description of before format 6 written so, what the project is read from its bench (#7925).
// Then a microcontroller's program Silinx made from its drawings before is the user's, its node's top (#7197: none made
// since). Then the bench's drawings' HDL files of before removed (#8219, core/bench-hdl-migrate.js). Last, each FPGA device's
// constraints file named after its top (#8302: format 7, in the opening that finds a project of before it); then a bare chip's bench's clock source
// at its design's frequency (#11163, core/chip-bench-clock.js). Each step keeps the project's version first ('before-migrate'). A project not trusted (imported, cloned: the
// user's to open as it is) is left as it is, and so are one a newer Silinx saved (read-only, #7190) and one the migration
// refuses (a board with no bench part). The files are the caller's: `io` reads and writes them.
import { systemOnBench, devicesOnBench } from './project-devices.js';
import { describedShape } from './project-migrations.js';
import { isSystemFile, OLD_BENCH_PATH, BENCH_PATH, FOLDER_BENCH_PATH } from './bench-doc.js';
import { missingBench } from './project-bench.js';
import { singleDeviceLayout, folderRenamed, deviceFolderLine, EXERCISE_RE } from './device-folder.js';
import { migrateToBench } from './bench-migrate.js';
import { VIEW_RE } from './view-hdl.js';
import { reservedRenames } from './reserved-names.js';
import { renameDeviceSettings } from './project-entries.js';
import { stimuliRenamed } from './bench-stimulus-rename.js';
import { newerProject, PROJECT_VERSION } from './doc-format.js';
import { libraryPlan, libraryLines } from './library-migrate.js';
import { benchFromProject, DEVICE_FIELDS, settingsPart, formatSix } from './device-settings.js';
import { benchHdlStep } from './bench-hdl-migrate.js';
import { constraintsMigration } from './top-constraints.js';
import { drawingText } from './drawing-kinds.js';

// the files a System document's migration reads (its document, circuits, stimuli, constraints)
const SYSTEM_READ = /\.(sys\.json|circ\.json|stim\.json|ucf|xdc|pcf|lpf|cst|qsf|ccf|pdc)$/i;

/**
 * The project `io.project` (its silinx.json; `io.files` its paths) migrated when it opens: { migrated: [its bench's path],
 * removed: [its System document's], refused (why not, or null), moved (a single device's files moved into its folder: the
 * line that says it, #7013; an ERROR line when they could not be, the project left as it was) }, or null (nothing to do).
 * `io`: { name, project, files, read(path) → its text, keepVersion() (a version of it as it is, 'before-migrate';
 * { error } when it could not be kept: the project migrated all the same, its lines saying so, #10853),
 * writeProject(pj, { kept }) (kept: its version kept already, none by the write), writeFile(path, text), renameFile(from,
 * to) (none kept by it), deleteFile(path), migrated?({ from, to }) (the System documents removed, recorded) }.
 */
export async function openMigration(io) {
  const pj = io.project;
  // (not trusted, or a project of a newer Silinx version, read-only: #7190)
  if (pj?.trusted === false || newerProject(pj)) return null;
  // (its version kept once, whichever steps run)
  const keep = io.keepVersion;
  let kept = null;
  const r = await openingSteps({ ...io, keepVersion: () => (kept ??= Promise.resolve(keep())) });
  const { error } = (await kept) ?? {};
  if (!error || !r || r.refused) return r;
  const said = `WARNING: Project "${io.name}": its version before this opening's changes could not be kept (${error}).`;
  return { ...r, moved: [said, r.moved?.replaceAll(', its version before kept.', ', its version before not kept.')].filter(Boolean).join('\n') };
}

// openMigration's steps, its version kept once (keepVersion() → its { error }, when it could not be): its logic analyzer's
// settings on its devices (#11281) last, in the same opening, the project read afresh after a step
async function openingSteps(io) {
  const r = await stepsBefore(io);
  if (!io.project.capture || r?.refused || /^ERROR: /m.test(r?.moved ?? '') || (r && !io.refresh)) return r;
  const c = await (await import('./capture-migrate.js')).captureStep({ ...io, ...(r ? await io.refresh() : {}) });
  return c ? { migrated: [], removed: [], refused: null, ...r, moved: [r?.moved, c].filter(Boolean).join('\n') } : r;
}

// the opening's steps but the logic analyzer's
async function stepsBefore(io) {
  // (its format as stored before any step writes it: one of before format 7 has its constraints files named after their
  // tops in this opening, even when a step before writes its description in the current format, #8302)
  const v0 = io.version ? await io.version() : 1;
  // (format 4's root, #7426: a bench of format 3, bench/bench.circ.json, moved to the root first)
  const rooted = await rootBench(io);
  // (a device named as one of the root's own folders renamed, #7426; the modules its devices list from outside lib/ moved
  // into its Library, #7428, once no device is named lib; then the layout's steps; a microcontroller's program made from
  // its drawings before, the user's now, #7197: once the steps before are done)
  const reserved = await reservedStep(io);
  const lib = reserved ? null : await libraryStep(io);
  // (format 6's description, #7925: once no step before it changed the project as this one read it)
  // (then each FPGA device's constraints file its top's, #8302: after the steps before, in the same opening)
  const first = reserved ?? (await layoutSteps(io)) ?? (await ownPrograms(io)) ?? (await deviceStep(io)) ?? (!rooted && !lib ? await formatStep(io) : null);
  // (the bench's drawings' HDL files of before removed, #8219: once no step before changed the project, as this one reads
  // it; else at its next opening)
  if (!rooted && !lib && !first) {
    const hdl = await benchHdlStep(io);
    const r = hdl && { migrated: [], removed: [], refused: null, moved: hdl.lines.join('\n') };
    const done = (await withConstraints(io, r, v0)) ?? r;
    if (done) return done;
    // (last, once no step changes the project: a bare chip's bench of before, its clock source at its design's frequency, #11163)
    const clock = await (await import('./chip-bench-clock.js')).chipClockStep(io);
    return clock && { migrated: [], removed: [], refused: null, moved: clock };
  }
  const rest = await withConstraints(io, first ?? (rooted || lib ? { migrated: [], removed: [], refused: null, moved: '' } : null), v0) ?? first;
  if (!rooted && !lib) return rest;
  const migrated = rooted ? [BENCH_PATH] : [], moved = [rooted, lib].filter(Boolean).join('\n');
  return rest ? { ...rest, migrated: [...new Set([...migrated, ...rest.migrated])], moved: [moved, rest.moved].filter(Boolean).join('\n') }
    : { migrated, removed: [], refused: null, moved };
}

// a bench of format 3 in its folder bench/ moved to the project's root (#7426), its version kept first: the line that says
// it, or null (none there, or one at the root already); `io.files` its paths after
async function rootBench(io) {
  if (!io.files.includes(FOLDER_BENCH_PATH) || io.files.includes(BENCH_PATH)) return null;
  await io.keepVersion();
  await io.renameFile(FOLDER_BENCH_PATH, BENCH_PATH);
  io.files = io.files.map((f) => (f === FOLDER_BENCH_PATH ? BENCH_PATH : f));
  return `Project "${io.name}": its bench moved to its root, ${BENCH_PATH} (${FOLDER_BENCH_PATH} before), its version before kept.`;
}

// the modules a project of before's devices list from outside lib/ moved into its Library (#7428: a device's Modules the
// Library's alone since format 4, core/library-migrate.js), its version kept first: its lines, or null
async function libraryStep(io) {
  if (!io.files.includes(BENCH_PATH) || (io.version ? await io.version() : 1) >= 4) return null;
  const bench = await io.read(BENCH_PATH).catch(() => '');
  const first = libraryPlan(bench, io.files);
  if (!first) return null;
  // (the moved drawings' texts read, their link to their HDL file followed)
  const plan = libraryPlan(bench, io.files, await texts(io, first.moves.map((m) => m.from).filter((f) => VIEW_RE.test(f))));
  await io.keepVersion();
  for (const m of plan.moves) await io.renameFile(m.from, m.to);
  for (const w of plan.writes) await io.writeFile(w.path, w.text);
  io.files = io.files.map((f) => plan.moves.find((m) => m.from === f)?.to ?? f);
  return libraryLines(io.name, plan);
}

// a device named src, sim, lib or constraints renamed <name>_2, its folder and its drawings' links to their HDL with it,
// said as warnings (#7426: core/reserved-names.js); its version kept first; null when none is
async function reservedStep(io) {
  if (!io.files.includes(BENCH_PATH)) return null;
  const r = reservedRenames(await io.read(BENCH_PATH).catch(() => ''), io.files, BENCH_PATH);
  if (!r?.renames.length) return r ? { migrated: [], removed: [], refused: null, moved: r.lines.join('\n') } : null;
  await io.keepVersion();
  // (what the project keeps by their names, #9826; its stimulus files, before their folders move, #10016)
  for (const s of await stimuliRenamed(io.files, io.read, r.renames)) await io.writeFile(s.path, s.text);
  const kept = renameDeviceSettings(io.project, r.renames, (JSON.parse(r.text).cables ?? []).map((c) => c.id));
  if (kept !== io.project) await io.writeProject(kept, { kept: true });
  for (const { from, to } of r.renames) {
    if (io.files.some((f) => f.startsWith(`${from}/`))) await io.renameFile(from, to);
    // (a drawing's link to its HDL file of the folder: followed, as a renamed node's, server/bench-folders.js)
    const views = io.files.filter((f) => VIEW_RE.test(f)).map((f) => (f.startsWith(`${from}/`) ? `${to}${f.slice(from.length)}` : f));
    for (const [f, t] of Object.entries(await texts(io, views))) {
      let d;
      try { d = JSON.parse(t); } catch { continue; }
      if (!d?.generatedFile?.startsWith(`${from}/`)) continue;
      d.generatedFile = to + d.generatedFile.slice(from.length);
      await io.writeFile(f, drawingText(f, d));
    }
  }
  await io.writeFile(BENCH_PATH, r.text);
  return { migrated: [], removed: [], refused: null, moved: r.lines.join('\n') };
}

// the steps of the project's layout: its bench, its device's folder, its System document onto its bench
async function layoutSteps(io) {
  const pj = io.project, files = io.files;
  // (a multi-device project of before whose bench holds one device, its other nodes in its System document only: a System
  // still, as its description said, until that document is on its bench, #8043; one read without its bench, its bench of
  // before in shield/, as its description said, #6788: the migration reads it, #7925)
  const said = ['mcu', 'multi'].includes(describedShape(pj));
  const system = systemOnBench(pj) || (said && (!devicesOnBench(pj) || files.some(isSystemFile)));
  const bench = missingBench(pj, files);
  // (its bench made, #6834, and a single device's files moved into its folder, #7013: one version of it as it was kept
  // first)
  const plan = bench || !system ? await folderPlan(io, bench) : null;
  if (bench || plan) {
    // (before anything moves, an older description's too: its first write comes with the first folder moved, #10610)
    await io.keepVersion();
    if (bench) await io.writeFile(bench.path, bench.text);
    const failed = plan ? await moveIntoFolder(io, plan) : null;
    return { migrated: bench ? [bench.path] : [], removed: [], refused: null, ...(plan ? { moved: failed ?? deviceFolderLine(io.name, plan) } : {}) };
  }
  if (!system) return null;
  if (!files.some(isSystemFile) && !files.includes(OLD_BENCH_PATH)) return null;   // (a single device project's bench of before too, #6788)
  const r = migrateToBench(files, await texts(io, files.filter((f) => SYSTEM_READ.test(f))));
  if (!r) return null;
  if (r.error) return { migrated: [], removed: [], refused: r.error };
  await io.keepVersion();
  for (const w of r.writes) await io.writeFile(w.path, w.text);
  for (const f of r.removes) await io.deleteFile(f);
  if (io.migrated) await io.migrated({ from: r.removes, to: r.writes.map((w) => w.path) });
  return { migrated: r.writes.map((w) => w.path), removed: r.removes, refused: null };
}

// what an ERROR line of a step that failed says of the project once put back: as it was, or (`left`) what could not be, each
// with why (#10610); `undo(what, back)` puts one thing back, true when it did
const putBack = () => {
  const left = [];
  const undo = async (what, back) => { try { await back(); return true; } catch (e) { left.push(`${what} (${e?.message || e})`); return false; } };
  return { undo, said: (as) => `${left.length ? `not all put back, ${left.join(', ')}` : as}, its version before kept.` };
};

// a single device's files moved into its folder (`plan`: singleDeviceLayout's, its `texts` the files' texts before): null when
// done, else the ERROR line that says why not, every move undone and every file rewritten put back as it was (#7925: a
// project that cannot move left as it was)
async function moveIntoFolder(io, plan) {
  const done = [], wrote = new Set([BENCH_PATH]), back = (f) => plan.moves.reduce((g, m) => (g === m.to || g.startsWith(`${m.to}/`) ? m.from + g.slice(m.to.length) : g), f);
  try {
    for (const m of plan.moves) { await io.renameFile(m.from, m.to); done.push(m); }
    for (const w of plan.writes) { wrote.add(w.path); await io.writeFile(w.path, w.text); }
    // (its description last, #7191: a single device's settings then put on its bench's part as written)
    await io.writeProject(plan.project, { kept: true });
    return null;
  } catch (e) {
    const { undo, said } = putBack(), stayed = [];
    for (const m of done.reverse()) if (!await undo(`${m.to} → ${m.from}`, () => io.renameFile(m.to, m.from))) stayed.push(m.from);
    // (what was written, and the bench, which a move writes too; a file of a folder that stayed where it was moved: as
    // rewritten there, never a second one at its place of before)
    for (const w of plan.writes) {
      const f = back(w.path);
      if (wrote.has(w.path) && plan.texts[f] != null && !stayed.some((d) => f === d || f.startsWith(`${d}/`))) await undo(f, () => io.writeFile(f, plan.texts[f]));
    }
    return `ERROR: Project "${io.name}": ${plan.named ? `its device ${plan.named.from} not named ${plan.named.to}, as the folder that has its files` : `its files not moved into its device's folder, ${plan.folder}/`} (${e?.message || e}): ${said('left as they were')}`;
  }
}

// the part of the bench (its text) that is its one FPGA, or null
function partOf(benchText) {
  let m = null;
  try { m = JSON.parse(benchText ?? ''); } catch { return null; }
  return m && Array.isArray(m.parts) ? settingsPart(m) : null;
}

// whether the bench (its text) holds one FPGA whose files are not in its folder: its constraints file (its part's, else the
// project `pj`'s), among the project's `files`, outside the folder its label names (#7925: a single device's project laid
// out at its root, of any format, made where the device folders were off; a root src/ alone is the bench's, #7426)
function rootLayout(benchText, pj, files) {
  const part = partOf(benchText);
  const at = String(part ? part.constraints ?? pj?.constraints ?? '' : ''), label = String(part?.label ?? '');
  return !!at && !!label && !at.startsWith(`${label}/`) && files.includes(at);
}

// a single device's board, device and PS put on its bench part (#7892, format 5: core/device-settings.js DEVICE_FIELDS), its
// description first (its version kept before), then its part: null (nothing to move), or its result
async function deviceStep(io) {
  if ((io.version ? await io.version() : 1) >= 5 || !io.files.includes(BENCH_PATH)) return null;
  const bench = await io.read(BENCH_PATH).catch(() => null);
  // (a single device's only: a multi-device project's description in format 6, formatStep, #7925)
  let model = null;
  try { model = JSON.parse(bench ?? ''); } catch { /* none */ }
  if (!model || !Array.isArray(model.parts) || !settingsPart(model)) return null;
  const split = benchFromProject(io.project, bench);
  if (!split || !DEVICE_FIELDS.some((k) => k in io.project && !(k in split.json))) return null;
  await io.keepVersion();
  await io.writeProject(split.json, { kept: true });
  if (split.bench) await io.writeFile(BENCH_PATH, split.bench);
  return { migrated: [], removed: [], refused: null, moved: `Project "${io.name}": its device's settings (${DEVICE_FIELDS.filter((k) => k in io.project && !(k in split.json)).join(', ')}) on its bench's part, ${BENCH_PATH}, its version before kept.` };
}

// format 6 (#7925): the project's description without what its bench says it is, its top, profile, board and device
// (core/device-settings.js formatSix), its version kept first, its bench written first (a circuit's top on it, a single
// device's settings on its part), then its description; where they differed the bench's kept, said in a WARNING line. null
// (nothing to do), or its result; when it cannot be written an ERROR line, its bench put back as it was, the project left as it
// was
async function formatStep(io) {
  if ((io.version ? await io.version() : 1) >= 6 || !io.files.includes(BENCH_PATH)) return null;
  const before = await io.read(BENCH_PATH).catch(() => null);
  // (its circuits read when its bench places one: their devices the bench's, #7716)
  const circuits = /"type"\s*:\s*"module:/.test(before ?? '') ? Object.fromEntries(await Promise.all(io.files.filter((f) => /\.circ\.json$/i.test(f) && f !== BENCH_PATH).map(async (f) => [f, await io.read(f).catch(() => null)]))) : null;
  const plan = formatSix(io.project, before, circuits);
  if (!plan) return null;
  await io.keepVersion();
  let wrote = false;
  try {
    if (plan.bench) { await io.writeFile(BENCH_PATH, plan.bench); wrote = true; }
    await io.writeProject(plan.json, { kept: true });
  } catch (e) {
    const { undo, said } = putBack();
    if (wrote) await undo(BENCH_PATH, () => io.writeFile(BENCH_PATH, before));
    return { migrated: [], removed: [], refused: null, moved: `ERROR: Project "${io.name}": its description not written in format 6 (${e?.message || e}): ${said('left as it was')}` };
  }
  const lines = [`Project "${io.name}": its description in format 6, what it is (its top, profile, board and device) read from its bench, ${BENCH_PATH}, its version before kept.`];
  if (plan.dropped.length) lines.push(`WARNING: Project "${io.name}": its silinx.json said ${plan.dropped.join(', ')}, which its bench, ${BENCH_PATH}, does not hold: what it holds kept (${plan.holds}).`);
  return { migrated: [], removed: [], refused: null, moved: lines.join('\n') };
}

// the opening's result `r` (a step's, or null: none ran) with the constraints step after it (#8302): a project stored in a
// format before 7 (`v0`) has it in this opening, read afresh after the steps before (`io.refresh`: its description, its
// paths and their texts as they are now), so no later opening misses it once a step wrote its description in format 7;
// with no step before, it runs alone (format 6's). A step refused or failed (an ERROR line): left for the next opening
async function withConstraints(io, r, v0) {
  if (v0 >= 7 || r?.refused || /^ERROR: /m.test(r?.moved ?? '')) return r;
  if (!r) return constraintsStep(io);
  if (!io.refresh) return r;
  const now = await io.refresh();
  const c = await constraintsStep({ ...io, ...now }, { force: true });
  return c ? { ...r, migrated: [...r.migrated, ...c.migrated], moved: [r.moved, c.moved].filter(Boolean).join('\n') } : r;
}

// a project of format 6 made format 7 (#8302): each FPGA device's constraints file named after its top, once
// (core/top-constraints.js constraintsMigration), its version kept first, the files renamed, its bench then its description
// written; the lines that say it, or null (nothing renamed: its description alone written so). A rename that fails puts back
// the ones done, the project left as it was, an ERROR line said; a file renamed by hand in format 7 stays as it is
async function constraintsStep(io, { force = false } = {}) {
  if ((!force && (io.version ? await io.version() : 1) >= 7) || !io.files.includes(BENCH_PATH)) return null;
  const before = await io.read(BENCH_PATH).catch(() => null);
  const plan = before == null ? null : constraintsMigration(before, io.files);
  const seven = { ...io.project, version: PROJECT_VERSION };
  // (nothing to rename: its description in format 7 alone, nothing said, no version kept; after a step that wrote it,
  // nothing more: the stores write the current format)
  if (!plan) { if (!force) await io.writeProject(seven, { kept: true }); return null; }
  // (after a step of this opening: its version kept already, by that step or by its write of an older description)
  if (!force) await io.keepVersion();
  const done = [];
  try {
    for (const r of plan.renames) { await io.renameFile(r.from, r.to); done.push(r); }
    await io.writeFile(BENCH_PATH, plan.text);
    // (its description as read holds a lone device's constraints: the renamed one, never the one before, which its write would
    // put back on its part)
    const at = io.project?.constraints && plan.renames.find((r) => r.from.toLowerCase() === String(io.project.constraints).toLowerCase());
    await io.writeProject({ ...seven, ...(at ? { constraints: at.to } : {}) }, { kept: true });
  } catch (e) {
    const { undo, said } = putBack();
    for (const r of done.reverse()) await undo(`${r.to} → ${r.from}`, () => io.renameFile(r.to, r.from));
    await undo(BENCH_PATH, () => io.writeFile(BENCH_PATH, before));
    return { migrated: [], removed: [], refused: null, moved: `ERROR: Project "${io.name}": its constraints files not named after their tops (${e?.message || e}): ${said('left as they were')}` };
  }
  io.files = io.files.map((f) => plan.renames.find((r) => r.from === f)?.to ?? f);
  return { migrated: [], removed: [], refused: null, moved: plan.lines.map((l) => (l.startsWith('WARNING: ') ? `WARNING: Project "${io.name}": ${l.slice(9)}` : `Project "${io.name}": ${l}, its version before kept.`)).join('\n') };
}

/** The first line of a microcontroller's program Silinx made from its node's drawings before #7197 (an Arduino's sketch's,
 *  a PIC24's main.c's). */
const MADE = /^\/\/ (\S+): its program, generated by Silinx from the node's drawings \((.*)\): edit the drawings, not this file\.$/;

// a microcontroller's program Silinx made from its drawings (#5486, #5552; none made since #7197) the user's: its first line
// its own, the node's top (its bench part's firmware named after it, as Set as Top Module's); its version kept first
async function ownPrograms(io) {
  const made = [];
  for (const f of io.files.filter((x) => /^[^/]+\/[^/]+\.(ino|c)$/i.test(x))) {
    const text = await io.read(f).catch(() => '');
    const m = MADE.exec(text.split('\n', 1)[0]);
    if (m) made.push({ f, text: [`// ${m[1]}: its program, made by Silinx from its drawings (${m[2]}) before, yours now: it calls each drawing's <module>_init() and <module>_tick().`, ...text.split('\n').slice(1)].join('\n') });
  }
  if (!made.length) return null;
  await io.keepVersion();
  for (const x of made) await io.writeFile(x.f, x.text);
  if (io.files.includes(BENCH_PATH)) {
    const bench = JSON.parse(await io.read(BENCH_PATH));
    const base = (f) => f.split('/').pop().replace(/\.\w+$/, '');
    let changed = false;
    for (const x of made) {
      const id = x.f.split('/')[0], p = bench.parts?.find((q) => String(q.label || q.id) === id && q.firmware !== undefined);
      if (p && base(String(p.firmware ?? '')) !== base(x.f)) { p.firmware = `${id}/${base(x.f)}.hex`; changed = true; }
    }
    if (changed) await io.writeFile(BENCH_PATH, JSON.stringify(bench, null, 2));
  }
  return { migrated: [], removed: [], refused: null, moved: `${made.map((x) => x.f).join(', ')}: the program Silinx made from the drawings before is yours now, its device's top (#7197): add a call to a new drawing's <module>_init() and <module>_tick() yourself` };
}

// the plan that moves a single device's project of before into its device's folder (#7013, its bench `bench`'s when it
// has none yet), or null (nothing to move, or the device folders off)
async function folderPlan(io, bench) {
  // (a project of format 4 keeps its root: its src/ and sim/ the bench's, #7426; one stored before, its device's files
  // there moved into its folder; one of any format whose single FPGA's files are at its root too, made where the device
  // folders were off, #7925: one layout)
  // (its bench read first: the rest only when it moves)
  const four = (io.version ? await io.version() : 1) >= 4, now = bench ? bench.text : io.files.includes(BENCH_PATH) ? await io.read(BENCH_PATH).catch(() => '') : '';
  // (its folder under another name than the device's: the device named by it, #11712, never the folder moved into another)
  const part = four && !bench ? partOf(now) : null;
  if (part && folderRenamed(io.project, part, io.files, { [BENCH_PATH]: now })) {
    const t = await texts(io, io.files.filter((f) => f === BENCH_PATH || VIEW_RE.test(f)));
    return { ...folderRenamed(io.project, part, io.files, t), texts: t };
  }
  if (four && !rootLayout(now, io.project, io.files)) return null;
  const t = await texts(io, io.files.filter((f) => f === BENCH_PATH || VIEW_RE.test(f) || EXERCISE_RE.test(f)));   // (an exercise's: its files with it, #7349)
  if (bench) t[bench.path] = bench.text;
  const plan = singleDeviceLayout(io.project, bench ? [...io.files, bench.path] : io.files, t);
  return plan && { ...plan, texts: t };
}

// the texts of the files `paths` (an unread one empty)
async function texts(io, paths) {
  return Object.fromEntries(await Promise.all(paths.map(async (f) => [f, await io.read(f).catch(() => '')])));
}
