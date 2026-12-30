// The MCP server's conversions (server/mcp.js, #2674), as the Design pane's menus convert (web/js/drawings.js): an HDL
// module to a schematic (core/hdl-to-sch.js, laid out with elkjs as the interface lays it out), an ASM chart
// (core/asm-from-hdl.js) or a state diagram (core/fsm.js), which becomes the module's base, its HDL file generated from
// it; a state diagram to a new ASM chart, an ASM chart to a new state diagram (not linked to it), a state diagram to
// the Boolean algebra of its next-state and output logic. A file that exists is not replaced.
import * as P from './projects.js';
import { toolError, readProject, viewSourcesOf, STR, PROJECT, projectText, noGatesRefusal, benchIds, moduleInPlace, WHOSE } from './mcp-util.js';
import { notationSetting } from './mcp-notation.js';
import { withProjectStandard } from '../core/preferred-language.js';
import { VIEW_RE } from '../core/drawing-kinds.js';
import { placeSources } from '../core/device-sources.js';

// (a drawing: every kind, a circuit's and a register map's too, core/view-hdl.js's, #6159)
const dirOf = p => (p.includes('/') ? p.replace(/\/[^/]*$/, '') : 'src');

// the project's HDL sources with their roles, the drawn ones (no HDL file of their own) among them
async function allSources(name, pj) {
  const seen = new Map(), sources = await P.readSources(name);   // (read once for the two views, #10596)
  for (const sim of [false, true]) for (const s of await viewSourcesOf(name, pj, sim, null, { sources })) if (!seen.has(s.path)) seen.set(s.path, { ...s, role: (pj.files || []).find(f => f.path === s.path)?.role || s.role || 'design' });
  return [...seen.values()];
}

// a module of an HDL file of the project that no drawing is the base of: { name, file, lang, its(sources) (them as its place
// has them, `node`'s of several with one of that name, #11301) }
async function hdlModule(name, pj, module, node) {
  const { compile } = await import('../core/compile.js');
  const at = (await moduleInPlace(name, module, node))?.place ?? null, ids = at == null ? [] : await benchIds(name, pj);
  const its = srcs => (at == null ? srcs : placeSources(srcs, at, ids));
  const hdl = its((await P.readSources(name)).filter(s => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog')));
  let lib;
  try { lib = compile(hdl); } catch (e) { throw toolError(e.message); }
  // (a circuit's ICs' modules are the circuit's, not the project's, #4216)
  const m = (await import('../core/circuit-modules.js')).projectModulesOf(lib, hdl).find(x => x.kind !== 'package' && x.name.toLowerCase() === String(module || '').toLowerCase());
  if (!m) {
    // (a drawing of the bench: no HDL file, its HDL made in memory, #8219)
    const d = (await (await import('../core/drawn-sources.js')).drawnSources(P, name, hdl)).find(x => String(x.module).toLowerCase() === String(module || '').toLowerCase());
    throw toolError(d ? `'${d.module}' is made from ${d.path} already: a module of the bench, its HDL made from that drawing` : `no module '${module}' in the project's HDL files`);
  }
  // (a drawing removed from the project is no module's base)
  for (const f of (await P.fileTree(name)).filter(f => VIEW_RE.test(f) && !(pj.excluded || []).includes(f))) {
    try { const d = JSON.parse(await P.readFile(name, f)); if (d.generatedFile === m.file && d.base !== 'hdl') throw toolError(`'${m.name}' is made from ${f} already: its file ${m.file} is generated from that drawing`); } catch (e) { if (e.toolError) throw e; }
  }
  return { name: m.name, file: m.file, lang: m.lang, its };
}

// a file name `${dir}/${base}${ext}` (and module name) not taken in the project (drawings.js freeName)
async function freeName(name, dir, base, ext) {
  const tree = await P.fileTree(name);
  const { compile } = await import('../core/compile.js');
  let mods = [];
  try { mods = [...compile((await P.readSources(name)).filter(s => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'))).modules.values()]; } catch { /* none */ }
  let n = base, k = 1;
  while (tree.includes(`${dir}/${n}${ext}`) || mods.some(x => x.name.toLowerCase() === n.toLowerCase())) n = `${base}${++k}`;
  return n;
}

const elkLayout = async () => { const elk = new (await import('elkjs/lib/elk.bundled.js')).default(); return g => elk.layout(g); };

// a circuit's schematic (#3901), as its menu's Convert to Schematic
async function circuitSchematic(name, rel) {
  if (!/\.circ\.json$/i.test(rel)) throw toolError(`${rel}: a circuit (.circ.json) becomes a schematic (an HDL file's module: convert_module)`);
  await projectText(name, rel, `no drawing '${rel}' in the project '${name}'`);
  const { convertCircuit } = await import('../core/circuit-to-sch-apply.js');
  const r = await convertCircuit(P, name, rel, { layout: await elkLayout() });
  if (r.errors) throw toolError(r.errors.join('\n'));
  return { text: [...r.lines, ...r.warnings.map(w => `WARNING: ${w}`)].join('\n'), data: { project: name, made: [r.path, ...r.hdl], warnings: r.warnings } };
}

export const CONVERT_TOOLS = [
  {
    name: 'convert_module', title: 'Convert a module to a drawing',
    description: 'Convert a module of an HDL file to a drawing, as Convert to Schematic / ASM / State Diagram do: schematic (what can be drawn is drawn, the rest kept as HDL blocks), asm or fsm of its state machine, its conditions in set_notation\'s notation. The drawing becomes the module\'s base: its HDL file is generated from it from then on. Returns the conversion\'s warnings.',
    inputSchema: { type: 'object', properties: { project: PROJECT, module: STR('The module (of an HDL file of the project).'), to: { type: 'string', enum: ['schematic', 'asm', 'fsm'], description: 'The drawing.' }, node: WHOSE }, required: ['project', 'module', 'to'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true },
    async run({ project: name, module, to, node }) {
      const pj = await readProject(name);
      if (!['schematic', 'asm', 'fsm'].includes(to)) throw toolError('to: schematic, asm or fsm');
      const info = await hdlModule(name, pj, module, node);
      // (a module on a device with no hardware view: a microcontroller's, a shield's, #6157)
      const refused = await noGatesRefusal(name, info.file);
      if (refused) throw toolError(refused);
      const tree = await P.fileTree(name);
      if (to === 'schematic') {
        const { convertModuleToSchematic, writeConversion } = await import('../core/hdl-to-sch.js');
        const layout = await elkLayout();
        let r;
        try { r = await convertModuleToSchematic({ sources: info.its(await allSources(name, pj)), module: info.name, layout, exists: p => tree.includes(p) }); } catch (e) { throw toolError(e.message); }
        if (tree.includes(r.schPath)) throw toolError(`${r.schPath} already exists: an earlier drawing of it (delete_file it first)`);
        const doc = withProjectStandard(pj, { ...r.doc });
        delete doc.importDiagnostics;
        const { noted } = await import('./mcp-library-moves.js');
        try { await writeConversion(await noted(), name, r, doc); } catch (e) { throw toolError(e.message); }
        const { blocks, drawn } = r.counts;
        const lines = [`'${info.name}' converted to the schematic ${r.schPath} (${drawn} symbol${drawn === 1 ? '' : 's'} drawn, ${blocks} HDL block${blocks === 1 ? '' : 's'} keeping the HDL that is not drawn): it is now the module's base, ${r.hdlPath} generated from it.`,
          ...Object.keys(r.newFiles).map(p => (p === r.hdlPath ? `'${info.name}' taken out of ${r.kept.join(', ')} into ${p}: the other design units of ${r.kept.length === 1 ? 'that file' : 'those files'} stay there.` : `The other design units of ${r.hdlPath} moved to ${p}.`)),
          ...Object.keys(r.writes).filter(p => r.writes[p] == null).map(p => `${p} removed: what it held is in ${r.hdlPath}.`),
          ...r.warnings.map(w => `WARNING: ${w}`)];
        return { text: lines.join('\n'), data: { project: name, module: info.name, drawing: r.schPath, hdl: r.hdlPath, drawn, blocks, warnings: r.warnings } };
      }
      const target = `${dirOf(info.file)}/${info.name}.${to}.json`;
      if (tree.includes(target)) throw toolError(`${target} already exists: an earlier drawing of it (delete_file it first)`);
      const text = await P.readFile(name, info.file);
      let r;
      if (to === 'asm') {
        const { asmFromHdl } = await import('../core/asm-from-hdl.js');
        // (the conditions it writes in the notation set_notation set, #3915)
        const notation = await notationSetting();
        try { r = asmFromHdl(text, { path: info.file, lang: info.lang, module: info.name, notation }); } catch (e) { throw toolError(`'${info.name}' cannot be shown as an ASM chart: ${e.message}`); }
      } else {
        const { fsmFromHdl } = await import('../core/fsm.js');
        const notation = await notationSetting();
        try { r = fsmFromHdl(text, { path: info.file, module: info.name, lang: info.lang, notation }); } catch (e) { throw toolError(`'${info.name}' cannot be shown as a state diagram: ${e.message}`); }
      }
      // (its HDL file as it is: an edit of the drawing makes it again)
      await P.writeFile(name, target, JSON.stringify(withProjectStandard(pj, { ...r.model, generatedFile: info.file }), null, 2));
      const lines = [`'${info.name}' converted to the ${to === 'asm' ? 'ASM chart' : 'state diagram'} ${target}; it stays in sync with ${info.file}.`,
        ...(r.warnings || []).map(w => `WARNING: ${target}: ${w}`)];
      return { text: lines.join('\n'), data: { project: name, module: info.name, drawing: target, hdl: info.file, warnings: r.warnings || [] } };
    },
  },
  {
    name: 'convert_drawing', title: 'Convert a drawing to another',
    description: 'Make a new drawing from another, as the drawings\' menus do: a state diagram to an ASM chart (asm) or back (fsm), a new module (<name>_asm, <name>_fsm) not linked to its source; or a state diagram to its Boolean algebra (boolean: a truth table of its next-state bits and outputs of the state bits and inputs, in its encoding; unused codes don\'t cares); or a circuit to a schematic of its logic (schematic: <name>_sch beside it, its ICs palette symbols or modules, its switches and LEDs I/O markers; the circuit kept). Returns the conversion\'s warnings.',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: STR('The drawing: a state diagram (.fsm.json), an ASM chart (.asm.json) or a circuit (.circ.json).'), to: { type: 'string', enum: ['asm', 'fsm', 'boolean', 'schematic'], description: 'What to make of it.' } }, required: ['project', 'path', 'to'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, path: rel, to }) {
      const pj = await readProject(name);
      if (!['asm', 'fsm', 'boolean', 'schematic'].includes(to)) throw toolError('to: asm, fsm, boolean or schematic');
      if (to === 'schematic') return circuitSchematic(name, rel);
      const isFsm = /\.fsm\.json$/i.test(rel), isAsm = /\.asm\.json$/i.test(rel);
      if ((to === 'fsm' && !isAsm) || (to !== 'fsm' && !isFsm)) throw toolError(to === 'fsm' ? `${rel}: an ASM chart (.asm.json) becomes a state diagram` : `${rel}: a state diagram (.fsm.json) becomes an ASM chart or Boolean algebra`);
      let m;
      const text = await projectText(name, rel, `no drawing '${rel}' in the project '${name}'`);
      try { m = JSON.parse(text); } catch { throw toolError(`no drawing '${rel}' in the project '${name}'`); }
      const F = await import('../core/fsm.js');
      const dir = dirOf(rel);
      if (to === 'asm') {
        const f = F.normalizeFsm(m);
        const errs = F.fsmErrors(f);
        if (errs.length) throw toolError(errs.map(x => x.message).join('\n'));
        const n = await freeName(name, dir, `${f.name}_asm`, '.asm.json');
        const asm = withProjectStandard(pj, { ...F.fsmToAsm(f), name: n });
        delete asm.generatedFile; delete asm.base;
        await P.writeFile(name, `${dir}/${n}.asm.json`, JSON.stringify(asm, null, 2));
        const warnings = F.fsmToAsmWarnings(f);
        return { text: [`State diagram '${rel}' -> ASM chart ${dir}/${n}.asm.json (module '${n}'; not linked to the diagram).`, ...warnings.map(w => `WARNING: ${dir}/${n}.asm.json: ${w}`)].join('\n'),
          data: { project: name, made: [`${dir}/${n}.asm.json`], warnings } };
      }
      if (to === 'fsm') {
        let f;
        const notation = await notationSetting();
        try { f = F.asmToFsm(m, { notation }); } catch (e) { throw toolError(`${rel.split('/').pop()} cannot be shown as a state diagram: ${e.message}`); }
        const n = await freeName(name, dir, `${m.name || 'fsm'}_fsm`, '.fsm.json');
        f.name = n;
        delete f.generatedFile; delete f.base;
        await P.writeFile(name, `${dir}/${n}.fsm.json`, JSON.stringify(withProjectStandard(pj, f), null, 2));
        return { text: `ASM chart '${rel}' -> state diagram ${dir}/${n}.fsm.json (module '${n}'; not linked to the chart).`, data: { project: name, made: [`${dir}/${n}.fsm.json`] } };
      }
      const f = F.normalizeFsm(m);
      const r = F.truthTablesOf(f);
      if (r.error) throw toolError(r.error);
      const made = [];
      for (const t of r.tables) {
        const n = await freeName(name, dir, t.doc.name, '.bool.json');
        await P.writeFile(name, `${dir}/${n}.bool.json`, JSON.stringify(withProjectStandard(pj, { ...t.doc, name: n }), null, 2));
        made.push(`${dir}/${n}.bool.json`);
      }
      return { text: `State diagram '${rel}' -> Boolean algebra ${made.join(', ')} (next-state and output logic of the ${f.encoding} encoding; unused codes are don't cares).`, data: { project: name, made } };
    },
  },
  {
    name: 'eject', title: 'Eject a drawing\'s HDL',
    description: 'Eject, as the Design pane\'s: a drawing\'s generated HDL file made a source of its own, a variant no longer tied to the drawing: its module named <module>_copy (_copy2… when taken; rename it with rename_module), its file beside the drawing\'s HDL, its text the generated one with its module renamed. A processor\'s drawing\'s C, C++ or MicroPython the same, in its own language (#7725). The drawing and its own HDL file stay as they are.',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: STR('The drawing (.sch.json, .fsm.json, .asm.json, .bool.json, .pn.json, .circ.json) or the HDL file made from it.') }, required: ['project', 'path'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, path: rel }) {
      await readProject(name);
      const files = await P.fileTree(name);
      const { VIEW_RE } = await import('../core/view-hdl.js');
      const linkOf = async (f) => { try { const m = JSON.parse(await P.readFile(name, f)); return typeof m.generatedFile === 'string' ? { drawing: f, file: m.generatedFile, module: m.name } : null; } catch { return null; } };
      let link = VIEW_RE.test(rel) && files.includes(rel) ? await linkOf(rel) : null;
      if (!link) for (const f of files.filter((x) => VIEW_RE.test(x))) { const l = await linkOf(f); if (l?.file === rel) { link = l; break; } }
      if (!link || !files.includes(link.file)) throw toolError(`${rel}: no drawing's HDL to eject (give a drawing, or the HDL file made from it)`);
      const lang = /\.(v|sv)$/i.test(link.file) ? 'verilog' : 'vhdl';
      const module = link.module || link.file.split('/').pop().replace(/\.[^.]+$/, '');
      const taken = (await (await import('../core/rename-module.js')).projectModules(P, name, { parts: true })).map((m) => m.name);
      const r = (await import('../core/eject.js')).ejectHdl({ path: link.file, text: await P.readFile(name, link.file), lang, module, drawing: link.drawing, taken, files });
      if (r.error) throw toolError(r.error);
      await P.writeFile(name, r.path, r.text);
      return { text: (await import('../core/eject.js')).ejectedText(link.file, r, link.drawing, 'rename it with rename_module'), data: { project: name, from: link.file, drawing: link.drawing, path: r.path, module: r.module } };
    },
  },
];
