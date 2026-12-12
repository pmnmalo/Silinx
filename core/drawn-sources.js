// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The project's HDL as Try it's chips and Check Circuit read it (#8219's phase 1): its HDL sources and the HDL of its
// drawings that have no HDL file (core/view-hdl.js viewHdl), made in memory, as the flows' (server/ise.js viewSources,
// web/js/app.js compileProject) make it: a drawing's module is a part and a chip of the bench whether its HDL is a file
// or not (the bench's modules, which will have none, #8219). Isomorphic module (browser + Node).
import { compile } from './compile.js';
import { modulesFromLibrary } from './schdoc.js';
import { VIEW_RE, viewHdl } from './view-hdl.js';
import { inCpuNode } from './drawing-code.js';
import { ownBench } from './project-kind.js';
import { systemFileOf } from './system-doc.js';

const isHdl = (s) => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog');

/**
 * The HDL of the project `name`'s drawings with no HDL file in it (`P`: the project store, server/projects.js's
 * functions), [{ path, lang, text, module, role: 'design', drawn: true }]: a drawing kept with its file none (that
 * file), one whose file is gone (deleted, or removed from the project, #231) made here; not a microcontroller's
 * drawing (its board's program, #5486), the bench's own document (#6834), an excluded one, one whose module an HDL
 * file defines (that file, #230), one with errors (its Check says them, #5799). `hdl`: its HDL sources, read if not
 * given (the schematics' module symbols).
 */
export async function drawnSources(P, name, hdl = null) {
  const pj = await P.readProject(name);
  const files = await P.fileTree(name);
  const sys = {};
  for (const f of [systemFileOf(files)].filter(Boolean)) { try { sys[f] = await P.readFile(name, f); } catch { /* unreadable: no System */ } }
  const cpu = inCpuNode(pj, { files, texts: sys });
  const out = pj.excluded || [];
  const views = files.filter((f) => VIEW_RE.test(f) && !out.includes(f) && !/^build\//.test(f) && !cpu(f) && !ownBench(pj, f));
  if (!views.length) return [];
  const srcs = hdl ?? (await P.readSources(name)).filter(isHdl);
  const inProject = new Set((pj.files || []).map((f) => f.path).filter((f) => files.includes(f)));
  const texts = {};
  for (const f of views) { try { texts[f] = await P.readFile(name, f); } catch { /* unreadable: none */ } }
  const modulesOf = (more) => { try { return modulesFromLibrary(compile([...srcs, ...more]), { sources: Object.fromEntries([...srcs, ...more].map((s) => [s.path, s.text])) }); } catch { return {}; } };
  const files0 = modulesOf([]);
  const hdlMods = new Set(Object.keys(files0).map((n) => n.toLowerCase()));
  // (a schematic's module symbols the drawings' modules too: made again with them, a schematic of schematics a round each,
  // till none changes)
  let res = [], modules = files0;
  for (let round = 0; round < 4; round++) {
    const next = [];
    for (const f of views.filter((v) => v in texts)) {
      const r = viewHdl(f, texts[f], { modules, linked: (p) => inProject.has(p), lang: pj.preferredLanguage });
      if (r?.text && !r.errors.length && !hdlMods.has(String(r.module).toLowerCase())) next.push({ path: f, lang: r.lang, text: r.text, module: r.module, role: 'design', drawn: true });
    }
    const same = next.length === res.length && next.every((x, i) => x.text === res[i].text);
    res = next;
    if (same || !views.some((v) => /\.sch\.json$/i.test(v))) break;
    modules = modulesOf(res);
  }
  return res;
}

/** The project's HDL sources and its drawings' made in memory (drawnSources'): [{ path, lang, text, role }]. */
export async function sourcesWithDrawn(P, name) {
  const hdl = (await P.readSources(name)).filter(isHdl);
  return [...hdl, ...await drawnSources(P, name, hdl)];
}
