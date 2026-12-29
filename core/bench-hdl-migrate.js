// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project of before's bench without HDL (#8219, the maintainer's D2 and D4), when it opens (core/project-open.js
// openMigration's last step): its bench's drawings' HDL files made by Silinx removed (the file, its entry in silinx.json,
// the drawing's link to it, generatedFile), a line each; one changed outside Silinx (its silinx-sync line's hash not its
// text's, core/hdl-cache.js) or with no such line (made before #5872, or written by hand) removed too, a WARNING each:
// its text is in the version kept before the migration. The bench's HDL test benches (a sim role file of the bench) are
// left out of the project when they test a drawing's module, their files kept, the project's simulation top unset when it
// is one, a WARNING each: a bench has no HDL test bench, its simulation is its own (Try it). A hand-written HDL module of
// the bench (no drawing's file) stays (D3), its test bench too.
// Isomorphic module.
import { isBenchDrawing, placeTexts } from './bench-hdl.js';
import { placeOfPath } from './source-guard.js';
import { VIEW_RE } from './view-hdl.js';
import { cacheState } from './hdl-cache.js';

const indent = (path) => (/\.sch\.json$/i.test(path) ? 1 : 2);

/**
 * The plan of the project `pj` (`files` its paths, `read(path)` → its text): { drawings: [{ path, text (the drawing's,
 * unlinked), hdl, edited }], benches: [path] (its bench's HDL test benches of its drawings' modules), pj (silinx.json after) }, or null (nothing
 * to do).
 */
export async function benchHdlPlan(pj, files, read) {
  const texts = await placeTexts(files, read);
  const listed = new Set((pj.files || []).map((f) => f.path));
  const drawings = [];
  for (const f of files.filter((x) => VIEW_RE.test(x) && isBenchDrawing(pj, x, { files, texts }))) {
    let m;
    try { m = JSON.parse(await read(f)); } catch { continue; }
    const g = m?.generatedFile;
    if (!g || m.base === 'hdl') continue;   // (none; a drawing made from its HDL is a view of it, not its base)
    const { generatedFile, ...rest } = m;   // eslint-disable-line no-unused-vars
    const there = files.includes(g);
    const edited = there ? !['fresh', 'drawing'].includes(await cacheState(await read(g).catch(() => ''), m)) : false;
    drawings.push({ path: f, text: JSON.stringify(rest, null, indent(f)), hdl: there || listed.has(g) ? g : null, edited });
  }
  const hdl = new Set(drawings.map((d) => d.hdl).filter(Boolean));
  // (a test bench of the bench that instantiates a drawing's module: a test bench of a hand-written module stays, D3)
  const names = [...new Set(drawings.flatMap((d) => [d.hdl, d.path]).filter(Boolean).map((p) => p.replace(/^.*\//, '').replace(/\..*$/, '')))];
  const uses = (text) => names.some((n) => new RegExp(`(:\\s*(entity\\s+\\w+\\.)?${n}\\b|\\bcomponent\\s+${n}\\b|^\\s*${n}\\s+(#|\\w+\\s*\\())`, 'im').test(text));
  const benches = [], simTops = [];
  for (const f of (pj.files || []).filter((x) => x.role === 'sim' && /\.(vhdl?|s?v)$/i.test(x.path) && placeOfPath(pj, x.path, { files, texts })?.id === 'bench')) {
    const text = names.length ? await read(f.path).catch(() => '') : '';
    if (!uses(text)) continue;
    benches.push(f.path);
    simTops.push(...[...text.matchAll(/^\s*(?:entity|module)\s+(\w+)/gim)].map((x) => x[1].toLowerCase()));
  }
  if (!drawings.length && !benches.length) return null;
  const out = new Set([...hdl, ...benches]);
  const after = { ...pj, files: (pj.files || []).filter((f) => !out.has(f.path)) };
  if (pj.simTop && simTops.includes(String(pj.simTop).toLowerCase())) after.simTop = '';
  return { drawings, benches, pj: after };
}

/**
 * openMigration's step (`io`: core/project-open.js's): the plan carried out, the project's version kept first: { lines }
 * (the console's), or null (nothing to do).
 */
export async function benchHdlStep(io) {
  let plan = await benchHdlPlan(io.project, io.files, io.read);
  if (!plan) return null;
  const { error } = (await io.keepVersion()) ?? {};
  // (read again once the version is kept, which takes a while: a drawing another program changed meanwhile loses its link
  // only, #9394)
  if (io.refresh) {
    const now = await io.refresh();
    plan = await benchHdlPlan(now.project, now.files, now.read ?? io.read);
    if (!plan) return null;
    io.files = now.files;
  }
  const lines = [], at = `Project "${io.name}": `;
  // (a file with the user's text, in no version: nothing removed, till an opening that keeps one, #10853)
  const only = error ? plan.drawings.filter((d) => d.hdl && d.edited).map((d) => d.hdl) : [];
  if (only.length) return { lines: [`WARNING: ${at}${only.join(', ')} changed outside Silinx or with no silinx-sync line: not removed from the bench, which has no HDL (#8219), its text being in no version.`] };
  for (const d of plan.drawings) {
    await io.writeFile(d.path, d.text);
    if (d.hdl && io.files.includes(d.hdl)) await io.deleteFile(d.hdl);
    if (!d.hdl) continue;
    lines.push(d.edited
      ? `WARNING: ${at}${d.hdl} removed: ${d.path} is a module of the bench, which has no HDL (#8219); it was changed outside Silinx or has no silinx-sync line: its text is in the project's version before.`
      : `${at}${d.hdl} removed: ${d.path} is a module of the bench, which has no HDL (#8219).`);
  }
  for (const b of plan.benches) lines.push(`WARNING: ${at}${b} left out of the project: a bench has no HDL test bench, its simulation is Try it's (#8219); its file is kept.`);
  await io.writeProject(plan.pj, { kept: true });
  io.project = plan.pj;
  io.files = io.files.filter((f) => !plan.drawings.some((d) => d.hdl === f));
  return { lines };
}
