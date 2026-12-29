// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The project's HDL as Try it's chips and Check Circuit read it (#8219's phase 1): its HDL sources and the HDL of its
// drawings that have no HDL file (core/view-hdl.js viewHdl), made in memory, as the flows' (server/ise.js viewSources,
// web/js/app.js compileProject) make it: a drawing's module is a part and a chip of the bench whether its HDL is a file
// or not (the bench's modules, which will have none, #8219). Isomorphic module (browser + Node).
import { compile } from './compile.js';
import { modulesFromLibrary } from './schdoc.js';
import { VIEW_RE, viewHdl } from './view-hdl.js';
import { loadCircuitHdl, needsCircuitHdl } from './circuit-hdl-lazy.js';   // (#9987)
import { deviceScopes, inCpuNode, modulesOfSources } from './drawing-code.js';
import { ownBench } from './project-devices.js';
import { benchFileOf } from './bench-doc.js';
import { circuitPartModules, moduleParts } from './circuit-modules.js';
import { setModuleParts } from './circuit-parts.js';
import { drawingRounds } from './drawing-rounds.js';
import { chipSources } from './device-sources.js';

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
  for (const f of [benchFileOf(files)].filter(Boolean)) { try { sys[f] = await P.readFile(name, f); } catch { /* unreadable: no System */ } }
  const cpu = inCpuNode(pj, { files, texts: sys }), scopes = deviceScopes(pj, { files, texts: sys });   // (each device its own, #10308)
  const out = pj.excluded || [];
  const views = files.filter((f) => VIEW_RE.test(f) && !out.includes(f) && !/^build\//.test(f) && !cpu(f) && !scopes.foreign(f) && !ownBench(pj, f));
  if (!views.length) return [];
  if (needsCircuitHdl(views)) await loadCircuitHdl();
  const srcs = hdl ?? (await P.readSources(name)).filter(isHdl);
  const inProject = new Set((pj.files || []).map((f) => f.path).filter((f) => files.includes(f)));
  const texts = {};
  for (const f of views) { try { texts[f] = await P.readFile(name, f); } catch { /* unreadable: none */ } }
  const modulesOf = (more) => modulesOfSources([...srcs, ...more]);
  // (a circuit's chips of the project's modules, #6839, the drawings' too, which have no HDL file on the bench, #8219: the
  // modules' parts set, as core/circuit-kicad.js useProjectParts and web/js/app.js compileProject set them)
  const circ = views.some((v) => /\.circ\.json$/i.test(v));
  const parts = (more) => {
    try {
      const all = chipSources([...srcs, ...more], scopes.ids), lib = compile(all), sources = Object.fromEntries(all.map((s) => [s.path, s.text]));
      const ics = circuitPartModules(lib, all);
      setModuleParts(moduleParts(Object.fromEntries(Object.entries(modulesFromLibrary(lib, { sources })).filter(([n]) => !ics.has(n.toLowerCase()))), { sources, circuits: texts }).defs);
    } catch { /* not compiled: the parts as they were */ }
  };
  // (its KiCad parts and part packages too, #4283, #6394)
  if (circ) { await (await import('./circuit-kicad.js')).useKicadParts(P, name).catch(() => null); parts([]); }
  const files0 = modulesOf([]);
  const hdlFile = scopes.hdlFile(srcs, files0);
  // (a schematic's module symbols and a circuit's chips the drawings' modules too: made again with them, a schematic of
  // schematics (a circuit of circuits) a round each, till nothing new appears: core/drawing-rounds.js, #9695)
  // (a drawing's part kept once made, its last good HDL's: a circuit holding its own module fails the next round, and its
  // Check says so of the part, as of the HDL file it had before)
  let res = [], at = scopes.modulesAt(srcs, files0);
  const made = new Map();
  const more = drawingRounds(views.length);
  for (;;) {
    const next = [];
    let grew = false;
    for (const f of views.filter((v) => v in texts)) {
      const modules = at(f), r = viewHdl(f, texts[f], { modules, linked: (p) => inProject.has(p), lang: pj.preferredLanguage });
      if (r?.text && !r.errors.length && hdlFile(r.module, f) == null) next.push({ path: f, lang: r.lang, text: r.text, module: r.module, role: 'design', drawn: true });
      else if (circ && !made.has(f)) {
        // (a circuit holding its own module: its part made without it, for its Check to say so of the part)
        const own = selfless(f, texts[f]), o = own && viewHdl(f, own, { modules, linked: (p) => inProject.has(p), lang: pj.preferredLanguage });
        if (o?.text && !o.errors.length) grew = !!made.set(f, { path: f, lang: o.lang, text: o.text, module: o.module, role: 'design', drawn: true });
      }
    }
    res = next;
    for (const x of next) { grew ||= made.get(x.path)?.text !== x.text; made.set(x.path, x); }
    if (circ && grew) parts([...made.values()]);
    if (!more(res.map((x) => x.text)) || !views.some((v) => /\.(sch|circ)\.json$/i.test(v))) break;
    at = scopes.modulesAt([...srcs, ...res], modulesOf(res));
  }
  return res;
}

// A circuit's text with the chips of its own module left out (null when it holds none).
function selfless(f, text) {
  try {
    const j = JSON.parse(text), own = `module:${String(j.name || f.split('/').pop().replace(/\.circ\.json$/i, '')).toLowerCase()}`;
    const parts = (j.parts || []).filter((p) => String(p.type).toLowerCase() !== own);
    return /\.circ\.json$/i.test(f) && parts.length < (j.parts || []).length ? JSON.stringify({ ...j, parts }) : null;
  } catch { return null; }
}

/** The project's HDL sources and its drawings' made in memory (drawnSources'): [{ path, lang, text, role }]. */
export async function sourcesWithDrawn(P, name) {
  const hdl = (await P.readSources(name)).filter(isHdl);
  return [...hdl, ...await drawnSources(P, name, hdl)];
}
