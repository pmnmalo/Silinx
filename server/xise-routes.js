// Silinx server - the ISE project routes (#405: out of registerImplRoutes in server/impl-routes.js): an ISE .xise
// project file written from a project and read back into it, and a whole project as a zip (Xilinx ISE or Silinx).
import express from 'express';
import { ZIP_LIMITS } from '../core/zip.js';
import { GateError, gateEntries, gateMessages, gateZip, normalizePath } from '../core/import-gate.js';
import fss from 'node:fs';
import path from 'node:path';
import { exportXise, importXise } from './xise.js';
import { NODE_CODEC, importXiseProject } from './impl-routes.js';
import { exportProjectZip, importProjectEntries, sourcesOf as projectSources } from './project-zip.js';
import * as backupStore from './backup-store.js';
import { readWithin } from './paths.js';

/** The ISE project and zip routes of registerImplRoutes, registered on api (nothing returned). */
export function mountXiseRoutes(ctx) {
  const {
    P, api, wrap, bad
  } = ctx;

  // ----- ISE .xise project files --------------------------------------------------------------
  const xiseName = project => `${project.name}.xise`;

  const sourcesOf = (name, project) => projectSources(P, name, project);
  // whether a project's file is there (its constraints file listed in the .xise only then, #4276)
  const hasFile = name => p => { try { return fss.existsSync(P.safeJoin(P.projectDir(name), p)); } catch { return false; } };

  // the .xise sent, nothing written (#1432: a GET changes no file; sync-xise writes it on request)
  api.get('/projects/:p/export.xise', wrap(async (req, res) => {
    const name = req.params.p;
    const project = await P.readProject(name);
    const xml = exportXise(project, { sources: await sourcesOf(name, project), exists: hasFile(name) });
    // attachment() sets the type from the extension (.xise: octet-stream): set the XML type after it
    res.attachment(xiseName(project)).type('application/xml').send(xml);
  }));

  // (POST /import-xise; /projects/import-xise its older name, kept, #4754)
  api.post(['/import-xise', '/projects/import-xise'], wrap(async req => {
    const b = req.body || {};
    if (!b.name) throw bad('missing project name');
    if (typeof b.xise !== 'string' || !b.xise.trim()) throw bad('missing xise text');
    // the .xise and its files through the import gate (#2830): a file refused is left out, said in the warnings
    const files = b.files && typeof b.files === 'object' ? b.files : {};
    let g;
    try { g = gateEntries([{ path: 'project.xise', data: b.xise }, ...Object.entries(files).filter(([, t]) => typeof t === 'string').map(([p, t]) => ({ path: p, data: t }))]); }
    catch (e) { throw bad(e.message); }
    const xise = g.files.find(f => f.path === 'project.xise');
    if (!xise) throw bad(`the .xise: ${g.refusals.find(r => r.path === 'project.xise')?.reason}`);
    const r = await importXiseProject(P, b.name, xise.text, Object.fromEntries(g.files.filter(f => f !== xise && f.text != null).map(f => [f.path, f.text])));
    return { ...r, warnings: [...gateMessages(g), ...r.warnings] };
  }));

  // ----- whole project as a zip (server/project-zip.js): ?kind=xilinx (default), a Xilinx ISE project;
  // ?kind=silinx, the whole Silinx project as it is; &copy=1, a copy given out (its origin and ancestor, #4205)
  api.get('/projects/:p/export.zip', wrap(async (req, res) => {
    const kind = req.query.kind === 'silinx' ? 'silinx' : 'xilinx';
    const { zip, file, warnings } = await exportProjectZip(P, req.params.p, kind, { copy: req.query.copy === '1' });
    // (Export Project (.zip)…'s Silinx project: its back-up, #4971)
    if (kind === 'silinx' && req.query.backup === '1') await backupStore.record(P.projectDir(req.params.p), 'export');
    if (warnings.length) res.set('X-Silinx-Warnings', encodeURIComponent(JSON.stringify(warnings.slice(0, 50))));
    res.type('application/zip').attachment(file).send(Buffer.from(zip));
  }));

  // the upload is held in memory: at most the size of one entry readZip inflates (64 MB, #1434), said in the error
  const uploadMb = ZIP_LIMITS.maxEntry >> 20;
  const tooLarge = (err, req, res, next) => (err?.type === 'entity.too.large'
    ? res.status(413).json({ error: `the zip is larger than ${uploadMb} MB, the most an import takes` }) : next(err));
  // (POST /import-zip; /projects/import-zip its older name, kept, #4754)
  api.post(['/import-zip', '/projects/import-zip'], express.raw({ type: () => true, limit: ZIP_LIMITS.maxEntry }), tooLarge, wrap(async req => {
    const name = String(req.query.name || '');
    if (!name) throw bad('missing project name (?name=)');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw bad('empty upload');
    // the zip through the import gate (#2830): its caps checked while it is read, each entry's name and content
    let gated;
    try { gated = await gateZip(new Uint8Array(req.body), NODE_CODEC); } catch (e) { throw e instanceof GateError ? bad(e.message) : e; }
    return importProjectEntries(P, name, gated, bad);
  }));

  api.post('/projects/:p/sync-xise', wrap(async req => {
    const name = req.params.p;
    const project = await P.readProject(name);
    const dir = P.projectDir(name);
    const xfile = P.safeJoin(dir, xiseName(project));
    let direction = (req.body || {}).direction || 'auto';
    if (!['auto', 'import', 'export'].includes(direction)) throw bad('direction must be auto, import or export');
    if (direction === 'auto') {
      if (!fss.existsSync(xfile)) direction = 'export';
      else {
        const xs = fss.statSync(xfile).mtimeMs, js = fss.statSync(path.join(dir, 'silinx.json')).mtimeMs;
        direction = xs > js ? 'import' : 'export';
      }
    }
    // (a file of the project's, by the file routes' rules: neither hidden nor silinx.json once its links are followed;
    // written whole over it, never through a link, #6931)
    const verb = direction === 'export' ? 'written' : 'read';
    P.refuseHidden(dir, xiseName(project), xfile, verb);
    if (await P.isProjectFileAt(dir, xfile)) throw bad(`${xiseName(project)}: not ${verb}: it is the project's ${P.PROJECT_FILE}`);
    if (direction === 'export') {
      const xml = exportXise(project, { sources: await sourcesOf(name, project), exists: hasFile(name) });
      await P.writeAtomic(xfile, xml, dir);
      return { direction, file: xfile, project };
    }
    if (!fss.existsSync(xfile)) throw bad(`${xiseName(project)} not found`, 404);
    let parsed;
    try { parsed = importXise(await readWithin(dir, xfile, 'utf8')); } catch (e) { throw bad(e.message); }
    // Paths in the .xise are relative to the project dir; keep only those inside it (the constraints too, #1236).
    // A Windows drive path (C:/work/x.vhd) is outside the project too, even though POSIX path.resolve keeps it inside.
    // (by the import gate's rules for a name, as an imported silinx.json's paths, #3411: no hidden file, no silinx.json)
    const inProject = p => { try { if (/^[A-Za-z]:/.test(p)) throw new Error('absolute'); const n = normalizePath(p); if (n.reason || P.isProjectFile(n.path)) return false; P.safeJoin(dir, p); return true; } catch { return false; } };
    const files = [];
    const skipped = [];
    for (const f of parsed.files) {
      if (inProject(f.path)) files.push(f); else skipped.push(f.path);
    }
    const saved = await P.updateProject(name, cur => ({
      ...cur,
      device: parsed.device.part ? parsed.device : cur.device,
      top: parsed.top || cur.top,
      simTop: parsed.simTop || cur.simTop,
      files,
      constraints: parsed.constraints && inProject(parsed.constraints) ? parsed.constraints : cur.constraints,
      impl: { ...cur.impl, ...parsed.impl },
      ...(parsed.vhdlStandard ? { vhdlStandard: parsed.vhdlStandard } : {}),   // (ISE's VHDL-200X, #6147)
    }));
    return { direction, file: xfile, project: saved, skipped, warnings: parsed.warnings };
  }));
}
