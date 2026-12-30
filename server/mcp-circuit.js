// The MCP server's tools of a digital circuit (server/mcp.js, #2674, #3897, docs/CIRCUITS.md): circuit_parts (the parts'
// library: each part's pins, its logic and its delay, core/circuit-parts.js) and edit_circuit (parts added, moved,
// turned, deleted, wired, their properties set, as the editor does: core/circuit-edit.js, the same checks and messages);
// the circuit written as its editor saves it, its HDL file made again, its check's messages returned. Its Check is
// check_drawing's, its simulation try_it's (server/mcp-simulate-circuit.js). A project's KiCad parts (#4280,
// core/circuit-kicad.js): import_part (server/mcp-kicad.js), and circuit_parts and edit_circuit with them.
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT, projectText, viewSourcesOf, benchIds } from './mcp-util.js';
import { isNodePart } from '../core/bench-doc.js';
import { benchTexts } from './bench-texts.js';
import { benchNotWritten, untrash, wholeCommand } from './command-store.js';

const SERVER = P;   // (the store of a function given none: no command's, #9369)

// the bench's change of the project `name` (#6906, core/bench-shape.js), its bench `before` its text, `after` its model;
// `named` the ids of its parts placed with a label (#11289)
async function benchShapeChange(name, before, after, named) {
  const pj = await readProject(name), files = (await P.fileTree(name)).filter((f) => !/^build\//.test(f));
  return (await import('../core/bench-shape.js')).benchChange(pj, before, after, { files, named });
}
// the copy that the operation `op` (the `k`th) made of the part op.id given the name op.label (#11586), as an add's: a device's
// by its rename (its folder's name: its settings' paths, its cables), another part's its label; refused with the reason
async function copyNamed(E, m, { parts, ids }, op, k, { rel, names }) {
  const lc = (x) => String(x).toLowerCase(), id = ids[parts.findIndex((p) => lc(p.id) === lc(op.id))], p = m.parts.find((x) => x.id === id), to = String(op.label ?? '').trim();
  const [{ partNodeKind }, { partDefOf }] = await Promise.all([import('../core/bench-doc.js'), import('../core/circuit-parts.js')]);
  const device = !!partNodeKind(p, partDefOf(p)), was = String(p.label || p.id);
  const taken = to && lc(to) !== lc(was) && (m.parts.some((x) => x !== p && lc(x.label || x.id) === lc(to)) || (device && names.some((n) => lc(n) === lc(to))));
  const r = !to ? { error: 'label: the name of the copy' } : taken ? { error: `label: ${to} is the name of another part` } : device ? (await import('../core/bench-node.js')).renameNode(m, id, to, { path: rel }) : E.setProps(m, id, { label: to });
  if (r.error) throw toolError(`operation ${k} (copy): ${r.error} (nothing written)`);
  return r.model;
}
// the bench's change done (its bench written): its plan's bench (a first FPGA's folder and constraints file named on its
// part, no file moved, #7925 A3); its lines
async function applyShape(P, name, r) {
  const { benchChangeText } = await import('../core/bench-shape.js');
  if (r.plan.write) await P.writeFile(name, r.plan.write.path, r.plan.write.text);
  return benchChangeText(name, r).split('\n').map((l) => l.trim()).filter(Boolean);
}

// the sources of the folder `id` back in the project, its top module its folder's one root made so by `setTop(top, file)` (none
// when it refuses it); its line, or null (none back) (#7570, core/device-remove.js, as the interface's)
async function addBack(P, name, id, setTop) {
  const R = await import('../core/device-remove.js');
  const r = R.addDeviceSourcesBack(await readProject(name), await P.fileTree(name), id);
  if (!r.files.length) return null;
  await P.updateProject(name, (pj) => ({ ...pj, files: r.pj.files, excluded: r.pj.excluded }));
  const pj = await readProject(name), { compile } = await import('../core/compile.js'), { hierarchyRoots } = await import('../core/hier-order.js');
  let lib = null;
  try { lib = compile(await viewSourcesOf(name, pj, false)); } catch { /* none */ }
  const roots = lib ? hierarchyRoots(lib, { top: '' }) : [], fileOf = (mod) => [...(lib?.modules.values() ?? [])].find((x) => String(x.name).toLowerCase() === String(mod).toLowerCase())?.file;
  let top = setTop ? R.folderTop(roots, fileOf, id) : null;
  if (top) { try { await setTop(top, fileOf(top)); } catch (e) { if (!e.toolError) throw e; top = null; } }
  return R.addedBackText(id, r.files, top);
}

// the nodes of the bench `after` not on `before` (a node renamed not one): each one's folder's sources back in the project, its
// top module its folder's one root (#7570); their lines
async function placedBack(P, name, before, after, renames) {
  const lines = [];
  const was = new Set((before?.nodes ?? []).map((n) => n.id));
  for (const n of (after?.nodes ?? []).filter((x) => !was.has(x.id) && !renames.some((r) => r.to === x.id))) {
    // (a node with a top module, nodeTop's: an FPGA's; another's refused, no top said)
    const line = await addBack(P, name, n.id, n.module ? null : async (top, file) => (await import('./mcp-bench-top.js')).makeNodeTop(name, top, file, null, P));
    if (line) lines.push(line);
  }
  return lines;
}

// a single device's bench (`before`, `after`: its texts or models; #7570, the maintainer's, 2026-12-06): its device taken
// off, its folder's sources out of the project, its top and test bench unset; a device placed on it empty, its folder's
// sources back, its top found; their lines
async function singleBench(P, name, before, after, given) {
  const pj = await readProject(name);
  if ((await import('../core/project-devices.js')).systemOnBench(pj)) return [];
  const R = await import('../core/device-remove.js');
  const { benchDevices } = await import('../core/bench-shape.js');
  const dev = (m) => benchDevices(m).filter((d) => d.kind !== 'instrument'), was = dev(before), now = dev(after);
  const gone = was.filter((d) => !now.some((x) => x.id === d.id));
  if (gone.length) {
    const r = R.removeDeviceSources(pj, await P.fileTree(name), [R.singleFolder(pj, gone[0].label)], { single: true });
    if (!r.removed.length) return [];
    await P.updateProject(name, (x) => ({ ...x, files: r.pj.files, excluded: r.pj.excluded, constraints: r.pj.constraints, top: '', simTop: '' }));
    return [R.removedText(r.removed[0])];
  }
  const id = !was.length && now.length === 1 ? R.placedFolder(pj, await P.fileTree(name), { ...now[0], given }) : null;
  const line = id && await addBack(P, name, id, async (top) => P.updateProject(name, (x) => ({ ...x, top })));
  return line ? [line] : [];
}

// a multi-device project's System (its .sys.json read, #6328): { file, system }, or null (a Circuit or an FPGA project's bench
// is no System's, #6834)
async function projectSystemOf(name) {
  if (!(await import('../core/project-devices.js')).systemOnBench(await P.readProject(name))) return null;
  const { readBenchModel, benchFileOf } = await import('../core/bench-doc.js');
  const files = await P.fileTree(name), f = benchFileOf(files);
  // (its bench's sub-circuits' devices among its nodes, #7716: their circuits read with it)
  const texts = await benchTexts(name, files, f);
  const system = f ? readBenchModel(texts[f] ?? '', { path: f, project: name, circuits: texts }).system ?? null : null;
  return system ? { file: f, system, texts } : null;
}

// a board added on a System's bench (#6328's third step): its node added to the System, the part labelled with it
// (core/circuit-cables.js placeBoard, as the Circuit editor's); { model, system, line } or null
async function boardNode(m, sys, partId, bench = null) {
  const [{ placeBoard, boardNodeText }, { partDef, partDefOf }, { addNode, freeId }] = await Promise.all([import('../core/circuit-cables.js'), import('../core/circuit-parts.js'),
    import('../core/bench-edit.js')]);
  const r = placeBoard(m, sys, partId, { defOf: partDef, addNode, freeId, bench });
  if (!r || r.error) return r;
  // (every node kind allowed, #6906's phase 4: no profile limits it; an Embedded / SoC project's Terminal too)
  const p = r.model.parts.find((x) => x.id === partId);
  return { ...r, line: boardNodeText(r.id, partDefOf(p).title, partId) };
}

// a bench with no System yet that the operations give a device, whatever its project began as (#7925: no type of
// project, one way to place a device, as the interface's): its System, the bench's, its devices named as its nodes, their
// labels their folders'; else null
async function freshSystem(m, operations) {
  const [D, { benchDevices }, { partDef }] = await Promise.all([import('../core/bench-doc.js'), import('../core/bench-shape.js'), import('../core/circuit-parts.js')]);
  const types = [];
  for (const op of operations) types.push(...(op?.op === 'add' ? [op.type] : op?.op === 'template' ? await templateTypes(op) : []));
  const added = benchDevices({ parts: types.map((type, k) => ({ id: `P${k}`, type })) }).length;
  if (!added) return null;
  return { file: D.BENCH_PATH, system: D.benchModelOf(m, { defOf: partDef }), texts: {}, added };
}

const POINT = { description: 'A place: a grid point [x, y] (0.1 inch steps), a breadboard\'s hole (BB1.f10, BB1.tp3) or a part\'s pin (U1.3, S1.out, D1.A).' };
const OPS = ['add', 'move', 'rotate', 'mirror', 'copy', 'delete', 'wire', 'cable', 'reconnect', 'reshape', 'set', 'interface', 'wires', 'template'];

// a template's parts' types (#7056), its placement checked as an add's; none for a template not known (apply says why)
async function templateTypes(op) {
  try { return [...new Set((await import('../core/circuit-templates.js')).circuitTemplate(op.template, op.params ?? {}).parts.map((p) => p.type))]; } catch { return []; }
}

// the fields a device's part takes when it is added (#7192): its kind's language, as Settings ▸ Device Languages has it
// (config.json's), none for a part that is no device
async function addedLanguage(type) {
  const { partDef } = await import('../core/circuit-parts.js');
  const { partLanguage } = await import('../core/device-languages.js');
  const { loadConfig } = await import('./toolchain.js');
  const d = partDef(String(type ?? ''));
  const f = d ? partLanguage((await loadConfig()).languages, { type }, d) : {};
  return Object.keys(f).length ? f : null;
}

// the sources written by hand of the bench `m`'s part `id`'s node in the project `name` (#7192): its folder's, but the
// drawings' HDL and code Silinx makes (their generatedFile)
async function nodeSourcesOf(name, m, id) {
  const files = await P.fileTree(name);
  const { VIEW_RE } = await import('../core/view-hdl.js');
  const made = new Set();
  for (const f of files.filter((x) => VIEW_RE.test(x))) { try { const g = JSON.parse(await P.readFile(name, f)).generatedFile; if (typeof g === 'string') made.add(g); } catch { /* not read */ } }
  return (await import('../core/bench-node.js')).nodeSources(m, id, files, made);
}

const G = () => import('../core/circuit-group.js');
// (an operation's item, or its items, #7518)
const named = (op) => (Array.isArray(op.ids) ? op.ids.join(', ') : op.id);

// a cable's ends (#7790): an end that names a board's node alone, the board with no interface, given one of the kind
// `op.add` (core/bench-node.js addCableInterface: the Cable tool's menu's, of the other end's kind); { model, sys (its
// interfaces the bench's), a, b, lines } or { error }
async function cableInterfaces(m, sys, op, { isBoard, path, CC }) {
  const { addCableInterface } = await import('../core/bench-node.js');
  const { partDef } = await import('../core/circuit-parts.js');
  const lc = (s) => String(s ?? '').toLowerCase(), lines = [], ends = { a: op.a, b: op.b };
  const now = (model) => CC.withBenchInterfaces(sys, model, { path, defOf: partDef });
  const kindOf = (s, e) => { const [node, iface] = String(e ?? '').split('.'); return s.nodes.find((n) => lc(n.id) === lc(node))?.interfaces?.find((f) => f.name === iface)?.kind ?? null; };
  let model = m, s = now(m);
  for (const [k, other] of [['a', 'b'], ['b', 'a']]) {
    const e = String(op[k] ?? ''), n = !e.includes('.') && s.nodes.find((x) => lc(x.id) === lc(e));
    const part = n && !n.interfaces?.length && model.parts.find((p) => isBoard(p.type) && lc(p.label || p.id) === lc(n.id));
    if (!part) continue;   // (addCable's refusal says why)
    // (its kind a name, uart, or as the interface op's add, { kind: 'uart', ps })
    const key = op.add && typeof op.add === 'object' ? (op.add.ps ? 'ps_uart' : op.add.kind) : op.add ?? null;
    const r = addCableInterface(model, part.id, key, { path, kind: kindOf(s, ends[other]) });
    if (r.error) return r;
    model = r.model; s = now(model); ends[k] = r.end; lines.push(r.line);
  }
  return { model, sys: s, ...ends, lines };
}

/** One operation applied: { model, line } or { error }. `sys`: the project's System (a cable's, #6328), or null. */
async function apply(E, m, op, sys = null) {
  switch (op?.op) {
    // (a multi-device project's bench's communication cable, #6328: core/circuit-cables.js, as the editor's Cable tool)
    case 'cable': {
      if (!sys) return { error: 'a cable joins two boards of the project\'s bench: this circuit is none of its bench' };
      const { partDef } = await import('../core/circuit-parts.js');
      const isBoard = (t) => isNodePart(partDef(t)), CC = await import('../core/circuit-cables.js');
      // (an end naming a board with no interface alone, #7790: one of the kind `add` added to it, as the Cable tool's menu)
      const ends = await cableInterfaces(m, sys, op, { isBoard, path: op.path, CC });
      if (ends.error) return ends;
      const r = CC.addCable(ends.model, ends.sys, { ...op, a: ends.a, b: ends.b }, { isBoard });
      return r.error ? r : { model: (await import('../core/circuit.js')).normalizeCircuit(r.model), line: [...ends.lines, `${r.id}: ${r.model.cables?.some((c) => c.id === r.id) ? 'a cable' : 'an MQTT link'} from ${ends.a} to ${ends.b}`].join('\n') };
    }
    case 'add': { const r = E.addPart(m, { ...op, props: await addedLanguage(op.type) }); return r.error ? r : { model: r.model, line: `${r.id} (${op.type}) added` }; }
    // (the editor's Templates, #7056: a breadboard and its supply, switches and LEDs, an assembly of ICs, below the rest)
    case 'template': return (await import('../core/circuit-templates.js')).insertTemplate(m, op.template, op.params ?? {});
    // (a breadboard with the parts on it; the wires' ends with the part unless keep is false, as the editor's Keep connections, #4059)
    // (several items, `ids`, #7518: a selection's, core/circuit-group.js, as the editor's: moved by [dx, dy], turned about the
    // first part's pin 1, copied, deleted together)
    case 'move': { const r = op.ids != null ? (await G()).moveItems(m, op.ids, op.by, { keep: op.keep !== false }) : E.movePart(m, op.id, op.at, { keep: op.keep !== false }); return r.error ? r : { model: r.model, line: `${named(op)} moved` }; }
    case 'rotate': { const r = op.ids != null ? (await G()).rotateItems(m, op.ids, op.by ?? 1, { keep: op.keep !== false }) : E.rotatePart(m, op.id, op.by ?? 1, { keep: op.keep !== false }); return r.error ? r : { model: r.model, line: `${named(op)} turned` }; }
    // (mirrored, #8554: about its pin 1, left and right swapped, else `vertical` top and bottom; a board, a shield, a breadboard refused)
    case 'mirror': { const o = { vertical: op.vertical === true, keep: op.keep !== false }, r = op.ids != null ? (await G()).mirrorItems(m, op.ids, o) : E.mirrorPart(m, op.id, o); return r.error ? r : { model: r.model, line: `${named(op)} mirrored ${o.vertical ? 'vertically' : 'horizontally'}` }; }
    // (the editor's Copy and Paste, #4066)
    case 'copy': {
      if (op.label !== undefined && op.ids != null) return { error: 'label: the name of one part\'s copy (id), not of several (ids)' };
      const clip = op.ids != null ? (await G()).copyItems(m, op.ids) : E.copyParts(m, op.id);
      if (clip.error) return clip;
      const r = E.pasteParts(m, clip, op.by ?? [2, 2]);
      return r.error ? r : { model: r.model, line: `${named(op)} copied: ${r.ids.join(', ')}`, pasted: { parts: clip.parts, ids: r.ids } };
    }
    case 'delete': { const r = op.ids != null ? (await G()).deleteItems(m, op.ids) : E.deleteItem(m, op.id); if (r.error) return r; const gone = E.cablesGoneText(m, r.model, op.ids ?? [op.id]); return { model: r.model, line: `${named(op)} deleted${gone ? `\n${gone}` : ''}` }; }
    // (in the circuit's style, as the editor draws it, #4083: routed when orthogonal, its route said)
    case 'wire': {
      const r = (await import('../core/circuit-route.js')).addStyledWire(m, op);
      if (r.error) return r;
      const w = r.model.wires.find((x) => x.id === r.id);
      return { model: r.model, line: `${r.id} wired from ${JSON.stringify(op.from)} to ${JSON.stringify(op.to)}${m.wireStyle === 'orthogonal' ? `, routed ${JSON.stringify(w.points)}` : ''}${r.warning ? ` (WARNING: ${r.warning})` : ''}` };
    }
    // (the editor's wire handles, #4930, #4931: an end dragged to another place, the bends set)
    case 'reconnect': {
      const r = (await import('../core/circuit-wire-edit.js')).moveWireEnd(m, op.id, op.end, op.at);
      return r.error ? r : { model: r.model, line: `${op.id}'s ${op.end} reconnected to ${JSON.stringify(op.at)}` };
    }
    case 'reshape': {
      // (a bench's cable, #7818: its route's bend, as the editor's drag of it; core/circuit-cables.js)
      if (op.bend !== undefined) {
        const r = (await import('../core/circuit-cables.js')).setCableBend(m, op.id, op.bend);
        return r.error ? r : { model: r.model, line: `${op.id}: ${r.model.cables.find((c) => c.id.toLowerCase() === String(op.id).toLowerCase()).bend ? `its route's middle moved by [${op.bend.join(', ')}]` : 'its own route'}` };
      }
      const r = (await import('../core/circuit-wire-edit.js')).setWireBends(m, op.id, op.via);
      return r.error ? r : { model: r.model, line: `${op.id} reshaped: ${JSON.stringify(r.model.wires.find((w) => w.id.toLowerCase() === String(op.id).toLowerCase()).points)}` };
    }
    case 'set': {
      // (the circuit's own, no id: its SPI clock, #6658, as the bench's Properties' SPI clock)
      if (op.id == null && 'spiHz' in op) {
        const r = E.setCircuitSpiHz(m, op.spiHz);
        return r.error ? r : { model: r.model, line: r.model.spiHz ? `its SPI clock ${r.model.spiHz} Hz` : 'its SPI clock the default, 3.125 MHz' };
      }
      // (a bench's cable through a level shifter, #5498, as its Properties' Level shifter)
      if ('shifter' in op) {
        const r = (await import('../core/circuit-cables.js')).setCableShifter(m, op.id, op.shifter);
        return r.error ? r : { model: r.model, line: `${op.id}: ${op.shifter ? 'through a level shifter, its levels not compared' : 'through no level shifter'}` };
      }
      // (a board's or an instrument's node settings, #6433: core/bench-node.js, as its Properties' Node fields)
      const { setNodeProps, NODE_FIELDS } = await import('../core/bench-node.js');
      const nodeKeys = [...new Set(Object.values(NODE_FIELDS).flat())].filter((k) => k in op);
      if (nodeKeys.length) {
        const r = setNodeProps(m, op.id, Object.fromEntries(nodeKeys.map((k) => [k, op[k]])), { path: op.path, sources: op.sources ?? null });
        return r.error ? r : { model: r.model, line: `${op.id} (device ${r.node.id}): ${nodeKeys.map((k) => `${k} ${JSON.stringify(op[k])}`).join(', ')}` };
      }
      const props = Object.fromEntries(['label', 'generics', 'color', 'on', 'hz', 'temp', 'hum', 'cm', 'hold', 'retrigger', 'ohms', 'farads', 'pos', 'lux', 'tdiv', 'vdiv', 'vdiv2', 'on1', 'on2', 'pos1', 'pos2', 'source', 'level', 'edge', 'mode', 'vhigh', 'vlow', 'duty', 'wave'].filter((k) => k in op).map((k) => [k, op[k]]));
      const r = E.setProps(m, op.id, props);   // (a part's, or a wire's colour, #4121)
      return r.error ? r : { model: r.model, line: `${op.id}: ${Object.entries(props).map(([k, v]) => `${k} ${JSON.stringify(v)}`).join(', ')}` };
    }
    // (a board's interface added, changed or removed, #6656: core/bench-node.js, as its Properties' Interfaces)
    case 'interface': {
      const r = (await import('../core/bench-node.js')).editInterface(m, op.id, op, { path: op.path });
      return r.error ? r : { model: r.model, line: `${op.id} (device ${r.node.id}): ${r.id} ${op.add ? 'added' : op.remove != null ? 'removed' : `changed: ${Object.entries(op.fields ?? {}).map(([k, v]) => `${k} ${JSON.stringify(v)}`).join(', ')}`}` };
    }
    // (the editor's ⋮ Wires, #4064, #4080)
    case 'wires': { const r = E.setWireStyle(m, op.style); return r.error ? r : { model: r.model, line: `the wires drawn ${op.style}` }; }
    default: return { error: `op: one of ${OPS.join(', ')}` };
  }
}

// the parts `query` finds (#4495): every word of it in a part's type, title, chip or function, or the function's
// Portuguese (a KiCad part's by the vocabulary); its case and accents aside
async function findParts(all, query) {
  const { foldText, functionPt } = await import('../core/part-function.js');
  const words = foldText(query).split(/\s+/).filter(Boolean);
  return all.filter((p) => {
    const text = foldText(`${p.type} ${p.title} ${p.chip ?? ''} ${p.kicad?.value ?? ''} ${p.function ?? ''} ${p.kicad && p.function ? functionPt(p.function) ?? '' : ''}`);
    return words.every((w) => text.includes(w));
  });
}

// edit_circuit's operations `fn(store, did)` on the project `name`, all of them or nothing (#9369); those that rename a device and
// change nothing else but the bench, one noted change (core/whole-change.js, #11712: `did(renames)` says which), settled when a stop
// leaves it halfway, as one device's language alone (#11714: `language(node)` says whose); devices copied alone, #11716 (`ownFiles(copies)`); devices deleted alone, #11717 (`gone(names)`); with a device placed, one copied or a
// language changed beside other operations, step by step
const BESIDE = ['add', 'copy', 'delete', 'template'];
async function editWhole(name, rel, operations, fn) {
  const ops = Array.isArray(operations) ? operations : [];
  // (one device's language alone, #11714: its bench and its drawings one noted change too)
  const inLanguage = (op) => op?.op === 'set' && !('label' in op) && ['lang', 'vhdlStandard', 'verilogStandard'].some((k) => k in op);
  if (ops.length && rel === 'bench.circ.json' && ops.every(inLanguage) && new Set(ops.map((op) => String(op.id).toLowerCase())).size === 1) {
    const [{ asOneChange }, { languageNote }, { commitChange }] = await Promise.all([import('../core/whole-change.js'), import('../core/device-language.js'), import('./change-note.js')]);
    let node = null;
    return asOneChange({ ...SERVER, untrash, commitChange }, name, () => (node ? languageNote(node) : null), (P) => fn(P, () => {}, (n) => { node = n; }));
  }
  // (devices copied alone, #11716: their files and the bench one noted change; ordinary parts, the bench alone)
  if (ops.length && ops.every((op) => op?.op === 'copy')) {
    const [{ asOneChange }, { copyNote }, { commitChange }] = await Promise.all([import('../core/whole-change.js'), import('../core/device-copy.js'), import('./change-note.js')]);
    let own = [];
    return asOneChange({ ...SERVER, untrash, commitChange: async (n, c) => { try { return await commitChange(n, c); } catch (e) { throw toolError(benchNotWritten(e)); } } }, name, () => copyNote(own),
      (P) => fn(P, () => {}, () => {}, (l) => { own = l; }));
  }
  // (devices deleted alone, #11717: the bench, the project without their sources, their folders in the trash last)
  if (ops.length && ops.every((op) => op?.op === 'delete')) {
    const [{ asOneChange }, { deletionNote }, { commitChange }] = await Promise.all([import('../core/whole-change.js'), import('../core/device-remove-apply.js'), import('./change-note.js')]);
    let gone = [], trashed = [];
    const store = { ...SERVER, untrash, commitChange: async (n, c) => { try { return await commitChange(n, c); } catch (e) { throw toolError(benchNotWritten(e)); } } };
    const r = await asOneChange(store, name, () => deletionNote(gone), (P) => fn(P, () => {}, () => {}, () => {}, (l) => { gone = l; }), (w) => { trashed = [...w?.trashed ?? []]; });
    // (where each folder went, known once it is there, in their order)
    return { ...r, text: r.text.replace(/^folder (.+)\/ moved to the trash$/gm, (l) => { const at = trashed.shift(); return at ? `${l} (${at})` : l; }) };
  }
  if (!ops.some((op) => op?.op === 'set' && 'label' in op) || ops.some((op) => BESIDE.includes(op?.op) || (op?.op === 'set' && ['lang', 'vhdlStandard', 'verilogStandard'].some((k) => k in op)))) return wholeCommand(name, fn);
  let renames = null;
  const { asOneChange } = await import('../core/whole-change.js');
  const { emptyFolder, renameNote } = await import('../core/device-rename.js');
  const { commitChange } = await import('./change-note.js');
  const commit = async (n, c) => { try { return await commitChange(n, c); } catch (e) { throw toolError(benchNotWritten(e)); } };
  const r = await asOneChange({ ...SERVER, untrash, commitChange: commit }, name, () => (renames ? renameNote(renames) : null), (P) => fn(P, (l) => { renames = l; }));
  if (renames) await emptyFolder(SERVER, name, renames);
  return r;
}

export const CIRCUIT_TOOLS = [
  {
    name: 'circuit_parts', title: 'The parts of a digital circuit',
    description: 'The library of a circuit\'s parts (.circ.json): each part\'s type, title, kind (breadboard, supply, input, pull, output, probe, ic), pins (number, name, direction, place dx, dy from pin 1 in 0.1 inch steps, unturned), an IC\'s chip, gates and typical delay (ns); a KiCad part\'s function. query: parts by their words. Chips (chip:<part>-<package>): by query or type. One type: its details too (info: function, family, package, supply pins, logic, delay, open-collector outputs, open inputs, each pin\'s role), as Part info. A breadboard\'s holes: a1 to j30 (full: j63; a–e one strip per column, f–j another), rails tp, tn, bn, bp 1 to 30 (63).',
    inputSchema: { type: 'object', properties: { type: STR('One part\'s type (7400, led…, a project\'s KiCad part parts/<library>.kicad_sym#<symbol>); default: every part.'),
      project: STR('A project whose own parts are listed too, after the library\'s: its KiCad parts (its parts/ folder, import_part) and its modules, each a part (module:<name>, #6839); default: the library\'s only.'),
      query: STR('Words to find in the parts\' types, titles, chips and functions (English or Portuguese: inverter, flip-flop, monoestável), as the Parts panel\'s search; default: every part.') }, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ type, project: name, query } = {}) {
      const { partsList, setProjectParts } = await import('../core/circuit-parts.js');
      let kicad = null;
      if (name != null) { await readProject(name); kicad = await (await import('../core/circuit-kicad.js')).useProjectParts(P, name); } else { setProjectParts([]); (await import('../core/circuit-parts.js')).setModuleParts([]); }
      const all = partsList();
      if (type != null && query != null) throw toolError('query: not with type');
      // (a device's own chip, #6840, #7730: chip:<part>-<package>, made from its package, as the Parts panel's Chips group: a
      // query finds them, the list names them in one line; a microcontroller's tables loaded first, #7662)
      await (await import('../core/mcu-chip-index.js')).loadMcuChips();
      const { partDef, partEntry } = await import('../core/circuit-parts.js');
      const { CHIP_TYPES } = await import('../core/chip-parts.js');
      const chip = type != null && partDef(String(type))?.kind === 'chip' ? [partEntry(partDef(String(type)))] : [];
      const chips = () => CHIP_TYPES.map((t) => partEntry(partDef(t)));
      const list = type != null ? [...all.filter((p) => p.type === String(type)), ...chip] : query != null ? await findParts([...all, ...chips()], query) : all;
      if (!list.length && query != null) return { text: `No part matches '${query}'.`, data: { parts: [] } };
      if (!list.length) throw toolError(`no part '${type}' (the parts: ${all.map((p) => p.type).join(', ')})`);
      // (a module of the project, #6839)
      // (a schematic's palette block: the palette's symbol, its module the one placed; a level of its composition, #7052)
      const as = (p) => (p.level ? ` [a level of the ${p.level} symbol's composition]` : p.module ? ` [${p.symbol ? 'the palette\'s symbol, ' : ''}the project's module ${p.module}${p.file ? `, ${p.file}` : ''}]` : !p.kicad ? '' : p.behavesAs ? ` [KiCad ${p.kicad.value}, as the ${p.behavesAs}]` : ` [KiCad ${p.kicad.value}, drawn only]`);
      // (a KiCad part: what it is, #4495, when its title does not say it)
      const fn = (p) => (p.kicad && p.function && p.function.toLowerCase() !== p.title.toLowerCase() ? ` — ${p.function}` : '');
      // (a chip found by a query: its pins' count, its pins asked by its type)
      const pins = (p) => (p.kind === 'chip' && type == null ? `; ${p.pins.length} pins` : p.pins.length ? `; pins ${p.pins.map((q) => `${q.n} ${q.name} ${q.dir}`).join(', ')}` : '');
      const text = list.map((p) => `${p.type}: ${p.title}${fn(p)}${as(p)}${p.chip ? ` (${p.chip}, ${p.tpd} ns)` : ''}${pins(p)}${p.gates ? `; gates ${p.gates.join('; ')}` : ''}`);
      // (after the library's parts, before the project's own: its KiCad parts, its modules)
      const own = list.findIndex((p) => /^(parts\/|module:)/.test(p.type));
      if (type == null && query == null) text.splice(own < 0 ? text.length : own, 0, `chip:<part>-<package>: the ${CHIP_TYPES.length} chips (the FPGAs', the microcontrollers'), found by query (xc3s250e, atmega328p), their pins by type`);
      // (a project's symbols that are no part, and its libraries not read)
      const more = kicad && type == null ? [...kicad.skipped.map((x) => `${x.type}: not a part: ${x.reason}`), ...kicad.notes.map((x) => `WARNING: ${x}`), ...kicad.errors.map((x) => `ERROR: ${x}`)] : [];
      const extra = kicad ? { project: name, skipped: kicad.skipped, notes: kicad.notes, errors: kicad.errors } : {};
      const untrusted = kicad?.defs.length || more.length ? 'the project\'s KiCad parts: their names and texts' : undefined;
      if (type == null) return { text: [...text, ...more].join('\n'), data: { parts: list, ...(query == null ? { chips: CHIP_TYPES } : {}), ...extra }, untrusted };
      // (one part: its details too, as the editor's Part info, #4126)
      const info = (await import('../core/circuit-part-info.js')).partInfo(String(type));
      const k = info.kicad, src = k && [k.source && `from ${k.source}`, k.author && `by ${k.author}`, k.licence && `licence ${k.licence}`].filter(Boolean).join(', ');
      const lines = [info.about, info.note, k && `KiCad symbol ${k.symbol} of ${k.library}${k.datasheet ? `; datasheet ${k.datasheet}` : ''}${src ? `; ${src}` : ''}`, info.chip && `Chip ${info.chip}, ${info.family}, ${info.package}; supply ${info.power}`, ...(info.logic || []),
        info.delay && `Typical delay ${info.delay} ns`, info.openCollector && 'Outputs: open collector', info.openInput && `An input left open reads ${info.openInput}`,
        `Pins: ${info.pins.map((q) => `${q.n} ${q.name} (${q.role})`).join(', ')}`,
        // (a board, a shield, an instrument: on a project's bench alone, #6809, as edit_circuit and the Parts panel)
        ['board', 'node', 'shield'].includes(list[0].kind) && 'Placed on a project\'s bench (bench.circ.json) alone, never in a circuit inside a device'].filter(Boolean);
      return { text: [text[0], ...lines].join('\n'), data: { parts: list, info, ...extra }, untrusted };
    },
  },
  {
    name: 'edit_circuit', title: 'Edit a digital circuit',
    description: 'Edit a circuit (.circ.json) as its editor does, in order (all or none): add { type, at, rot, label, id } (pin 1; a breadboard\'s a1); move { id, at, keep }; rotate { id, by, keep } / mirror { id, vertical, keep } (wires follow unless keep); copy { id, by, label }; delete { id } (wires stay); wires { style: direct|orthogonal|curved }; wire { from, to, via, color, id }; cable { a, b, id, add } (device.interface ends); reconnect { id, end, at }; reshape { id, via | bend }; set { id, label, color, on, hz, hold, retrigger, temp, circuit_parts\' values, sense, choices, settings (ohms "4k7"), a board\'s: firmware, module, mcu, lang (\'\': default)… }; interface (see op). Written, HDL remade, checked.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, path: STR('The circuit: a .circ.json file of the project.'),
      operations: { type: 'array', maxItems: 200, items: { type: 'object', properties: { op: { type: 'string', enum: OPS, description: 'interface { id, add: { kind, name… } | change: name, fields | remove: name }: a board\'s interface added, changed or removed, as its Properties do; template { template, params }: Templates…, new_source\'s circuit templates, below the rest.' }, at: POINT, from: POINT, to: POINT, bend: { type: 'array', items: { type: 'integer' }, description: 'reshape a bench\'s cable: its route\'s middle moved by [dx, dy] grid steps from its own ([0, 0]: its own)' }, vertical: { type: 'boolean', description: 'mirror: top and bottom swapped (default: left and right; a board, a shield, a breadboard: refused, they turn)' }, ids: { type: 'array', items: { type: 'string' }, description: 'move, rotate, mirror, copy, delete: several items together (a selection) for id; move\'s by [dx, dy] for at; turned about the first part\'s pin 1' }, add: { type: ['string', 'object'], description: 'cable: an end a board with no interface, named by its device alone: the kind to give it (uart, gpio, spi, i2c, mqtt, ps_uart), as the Cable tool\'s menu; interface: { kind, name… }' }, shifter: { type: 'boolean', description: 'set a bench\'s cable: it goes through a level shifter on the real bench (Check Bench compares no levels on it)' }, spiHz: { type: ['number', 'null'], description: 'set with no id: the bench\'s SPI clock, Hz (null: 3.125 MHz)' } } }, description: 'rot, rotate\'s by: quarter turns clockwise; copy\'s by: [dx, dy]; set: a switch\'s on (a DIP\'s a list or { lever, on }), a clock\'s hz, a colour (red, black, blue, green, yellow, orange, white, purple; a wire\'s default red to VCC, black to GND, or blue).' },
      delete_folders: { type: 'boolean', description: 'A board of the bench deleted: its device\'s folder to the trash (else kept).' },
    }, required: ['project', 'path', 'operations'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    // (all of it or nothing, #9369: a device renamed or removed, its folder and silinx.json with it)
    run: ({ project: name, path: rel, operations, delete_folders: deleteFolders = false }) => editWhole(name, rel, operations, async (P, did = () => {}, language = () => {}, ownFiles = () => {}, gone = () => {}) => {
      await readProject(name);
      if (!/\.circ\.json$/i.test(rel)) throw toolError(`${rel}: not a circuit (.circ.json)`);
      if (!Array.isArray(operations) || !operations.length) throw toolError('operations: a list of { op, … }');
      const text = await projectText(name, rel, `no file '${rel}' in the project '${name}'`);
      const renamed = async (l, said) => { did(l); try { return (await (await import('../core/device-rename.js')).renameFolders(P, name, l, m)).folders; } catch (e) { throw toolError(said(e)); } };
      const C = await import('../core/circuit.js');
      const E = await import('../core/circuit-edit.js');
      await (await import('../core/circuit-kicad.js')).useProjectParts(P, name);   // (its KiCad parts, #4280)
      let m;
      try { m = C.normalizeCircuit(JSON.parse(text)); } catch (e) { throw toolError(`${rel}: ${e.message}`); }
      const lines = [], relanguaged = new Set();
      // (the project's System, a cable's ends its nodes' interfaces, #6328; a bench's board added its node, its System
      // written with the circuit)
      let S = operations.some((op) => ['cable', 'add', 'set', 'delete', 'copy'].includes(op?.op)) ? await projectSystemOf(name) : null;
      const fresh = !S && rel === 'bench.circ.json' ? (S = await freshSystem(m, operations)) : null;
      let sys = S?.system ?? null;
      const bench = !!sys?.nodes.some((n) => n.circuit === rel), before = sys;
      const D = await import('../core/bench-doc.js');
      const [MP, { partDef }, { subCircuitRefusal }, { inLibrary }] = await Promise.all([import('../core/mode-parts.js'),
        import('../core/circuit-parts.js'), import('../core/bench-flatten.js'), import('../core/bench-layout.js')]);
      const pj = await P.readProject(name), inBench = MP.benchPlace(rel, pj);
      // (a circuit of a multi-device project's bench, #7716: its devices the System's, named, cabled among themselves)
      const sub = !!S && !bench && rel !== D.BENCH_PATH && inBench;
      // (the project's circuits, read once when a circuit holding devices is placed)
      let circs = null;
      let whoseOf = null;
      const chipWhose = async (type) => (/^module:/i.test(type) ? (await import('../core/device-sources.js')).chipNameRefusal(type, rel, ...(whoseOf ??= [await (await import('../core/drawn-sources.js')).sourcesWithDrawn(P, name), await benchIds(name, pj)])) : null);
      const circuitTexts = async () => (circs ??= S?.texts ?? await benchTexts(name, await P.fileTree(name), D.BENCH_PATH));
      // (a bench-only project's, #6477: a board's label its node's id, renamed with its folder; a board deleted, its node)
      const benchOnly = bench && S.file === rel, renames = [];
      // (a single device's renamed: its folder with it, #7529, as a node's)
      let singleMove = null;
      const named = [];   // (the devices placed with a label: their names, #11289)
      const copied = [];   // (the devices copied: their files with them once the bench is written, #11299)
      for (const [k, op] of operations.entries()) {
        // (a bench-only project's System its bench's as edited so far: an interface added or a node renamed by an operation
        // before, a cable's end, #6590)
        if (benchOnly && k) sys = D.readBenchModel(JSON.stringify(m), { path: rel, project: name, circuits: S.texts }).system ?? sys;
        // (a circuit of the bench, #7716: its own devices its cables' ends, its board's interfaces)
        if (sub) sys = D.benchModelOf(m, { path: rel, defOf: partDef });
        const had = new Set(m.parts.map((p) => p.id));
        if (!benchOnly && rel === D.BENCH_PATH && op?.op === 'set' && 'label' in op) {
          const { deviceDir } = await import('../core/import-source.js');
          const pj = await P.readProject(name), dev = deviceDir(pj);
          const p = dev ? m.parts.find((x) => x.id.toLowerCase() === String(op.id).toLowerCase() && String(x.label) === dev) : null;
          if (p) {
            const r = (await import('../core/device-folder.js')).deviceRename(pj, op.label, await P.fileTree(name));
            if (r?.error) throw toolError(`operation ${k} (set): ${r.error} (nothing written)`);
            if (r) {
              // (its label, and its settings' paths on it, #7191: its constraints, its PS program…, with its folder)
              Object.assign(p, (await import('../core/device-folder.js')).renamedDevicePart(p, r.from, r.to));
              singleMove = r; lines.push(`The device ${r.from} renamed ${r.to}, its folder with it.`);
            }
            const rest = Object.fromEntries(Object.entries(op).filter(([x]) => x !== 'label'));
            if (Object.keys(rest).length <= 2) continue;   // (op and id alone)
            Object.assign(op, rest); delete op.label;
          }
        }
        // (a device copied by an operation before beside a single one too, #11586)
        const part = (benchOnly || (rel === D.BENCH_PATH && copied.length)) && op?.op === 'set' && 'label' in op ? m.parts.find((p) => p.id.toLowerCase() === String(op.id).toLowerCase()) : null;
        if (part && D.partNodeKind(part, (await import('../core/circuit-parts.js')).partDefOf(part))) {
          const { renameNode } = await import('../core/bench-node.js');
          const rn = renameNode(m, op.id, op.label, { path: rel });
          if (rn.error) throw toolError(`operation ${k} (set): ${rn.error} (nothing written)`);
          m = C.normalizeCircuit(rn.model);
          if (rn.rename) { renames.push(rn.rename); lines.push(`${op.id}: its device ${rn.rename.from} renamed ${rn.rename.to}`); }
          const rest = Object.fromEntries(Object.entries(op).filter(([x]) => x !== 'label'));
          if (Object.keys(rest).length <= 2) continue;   // (op and id alone)
          Object.assign(op, rest); delete op.label;
        }
        // (a board, a shield or an instrument its project's mode does not allow, #6590, or not on its bench, #6809: the Parts
        // panel's rule; a copy's as a paste's)
        const placed = op?.op === 'add' && op.type ? [op.type] : op?.op === 'copy' ? (Array.isArray(op.ids) ? op.ids : [op.id]).map((id) => m.parts.find((p) => p.id === id)?.type).filter(Boolean)
          : op?.op === 'template' ? await templateTypes(op) : [];
        // (a C / C++ source's module: no chip of a bench nor of a circuit, #7194, said as such)
        if (op?.op === 'add' && /^module:/i.test(String(op.type ?? '')) && !(await import('../core/circuit-parts.js')).partDef(op.type)) {
          // (its source a C / C++ file of the project named after it, as Silinx HLS names its top function's module)
          const want = String(op.type).slice(7).toLowerCase();
          const c = (await P.fileTree(name)).find((f) => /\.(c|cpp|cc|cxx)$/i.test(f) && f.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase() === want);
          if (c) throw toolError(`operation ${k} (add): ${want} (${c}): ${(await import('../core/circuit-modules.js')).C_ON_BENCH} (nothing written)`);
        }
        for (const type of placed) {
          const why = MP.partRefusal(type, m, rel, { inBench });
          if (why) throw toolError(`operation ${k} (${op.op}): ${why} (nothing written)`);
          // (a chip whose module's name does not say whose it is, #11308)
          const whose = await chipWhose(type);
          if (whose) throw toolError(`operation ${k} (${op.op}): ${whose} (nothing written)`);
          // (a circuit holding devices, #7716: never in a device's circuit; one out of the Library placed once)
          const once = subCircuitRefusal(type, m, rel, await circuitTexts(), { inBench, defOf: partDef });
          if (once) throw toolError(`operation ${k} (${op.op}): ${once} (nothing written)`);
        }
        // (a device's language changed, #7192: its node's sources written by hand checked; its drawings made again once written)
        const relang = op?.op === 'set' && (op.lang !== undefined || op.vhdlStandard !== undefined || op.verilogStandard !== undefined) ? await nodeSourcesOf(name, m, op.id) : null;
        if (relang) relanguaged.add(op.id);
        const r = await apply(E, m, ['set', 'interface', 'cable'].includes(op?.op) ? { ...op, path: rel, ...(relang ? { sources: relang } : {}) } : op, sys);
        if (r.error) throw toolError(`operation ${k} (${op?.op ?? '?'}): ${r.error} (nothing written)`);
        m = r.model;
        lines.push(r.line);
        if (op.op === 'add' && op.label) named.push(...m.parts.filter((x) => !had.has(x.id)).map((x) => x.id));
        if (r.pasted && inBench && !inLibrary(rel)) {
          const c = (await import('../core/device-copy.js')).copiedDevices(m, r.pasted.parts, r.pasted.ids, { files: await P.fileTree(name), names: (S?.system?.nodes ?? []).map((n) => n.id).filter((n) => !m.parts.some((p) => (p.label || p.id) === n)) });
          m = C.normalizeCircuit(c.model);
          copied.push(...c.copies.map((x) => ({ ...x, of: r.pasted.parts.find((p) => String(p.label || p.id) === x.from)?.id })));
        }
        if (r.pasted && op.label !== undefined) m = C.normalizeCircuit(await copyNamed(E, m, r.pasted, op, k, { rel, names: inBench ? (S?.system?.nodes ?? []).map((n) => n.id) : [] }));
        for (const p of bench && op.op === 'add' ? m.parts.filter((x) => !had.has(x.id)) : []) {
          // (the one device placed on a bench that had no System: labelled by its folder, as the interface's, #7925; several
          // at once named as a System's nodes, fpga, fpga2)
          if (fresh?.added === 1) m = (await import('../core/device-folder.js')).firstDeviceLabelled(m, p.id, [...new Set(((await P.readProject(name)).files ?? []).map((f) => String(f.path)).filter((f) => f.includes('/')).map((f) => f.split('/')[0]))]);   // (the folders the project holds: one of a device taken off, its sources out, its again, #7570)
          const b = await boardNode(m, sys, p.id, sys.nodes.find((n) => n.circuit === rel)?.id ?? null);
          if (b?.error) throw toolError(`operation ${k} (add): ${b.error} (nothing written)`);
          if (b) { m = C.normalizeCircuit(b.model); sys = b.system; lines.push(b.line); }
        }
        // (a device in a circuit of the bench, #7716: named as a node, free among the circuit's own and, out of the Library
        // (its placements' prefixed), the project's)
        for (const p of sub && op.op === 'add' ? m.parts.filter((x) => !had.has(x.id)) : []) {
          const names = inLibrary(rel) ? sys : { ...sys, nodes: [...sys.nodes, ...(S?.system?.nodes ?? [])] };
          const b = await boardNode(m, names, p.id);
          if (b?.error) throw toolError(`operation ${k} (add): ${b.error} (nothing written)`);
          if (b) { m = C.normalizeCircuit(b.model); lines.push(b.line.replace(': on the bench,', `: in ${rel.split('/').pop()}, a circuit of the bench,`)); }
        }
      }
      // (the bench decides what the project is, #6906: a device placed makes a circuit a single device, a second one a
      // multi-device project; one taken off stays what it is, nothing deleted, its sources out of the project, #7570)
      if (rel === D.BENCH_PATH) gone((await import('../core/device-remove-apply.js')).devicesGone(JSON.parse(text), m));
      const shape = rel === D.BENCH_PATH ? await benchShapeChange(name, text, m, named) : null;
      if (shape?.plan?.error) throw toolError(`${shape.plan.error} (nothing written)`);
      // (what the project is changed: a version of it kept first, as the interface's Place Device, #7536: `versions`
      // restores it; a warning line when none could be)
      if (shape) {
        const v = await (await import('./versions.js')).versionBefore(SERVER, name, 'before-mode', { author: 'MCP' });
        if (v?.error) lines.push(`WARNING: no version of '${name}' kept before it: ${v.error}.`);
      }
      // (its nodes' folders first, #5488, #6477: a node renamed its folder renamed, one deleted its folder kept or trashed; one
      // that cannot be renamed, the bench not written)
      if (benchOnly) {
        const { layoutPlan } = await import('../core/bench-layout.js');
        const plan = layoutPlan(D.readBenchModel(text, { path: rel }).system, D.readBenchModel(JSON.stringify(m), { path: rel }).system, renames);
        // (what the project keeps by their names too, #9826: their ticks, models, triggers; one noted change when it is alone, #11712)
        if (plan.renames.length) lines.push(...(await renamed(plan.renames, benchNotWritten)).map(([a, b]) => `folder ${a}/ renamed ${b}/`));
        try { lines.push(...await (await import('./bench-folders.js')).applyNodeFolders(name, { renames: [], removed: plan.removed }, { deleteFolders, P })); } catch (e) { throw toolError(`${benchNotWritten(e)}`); }
      }
      if (singleMove) await renamed([singleMove], (e) => `${singleMove.from}/ cannot be renamed ${singleMove.to}/: ${benchNotWritten(e)}`);
      // (a device copied: its files its own, #11299; its name and the original's as the operations after it left them)
      if (copied.length) {
        const now = (id) => { const p = m.parts.find((x) => x.id === id); return p ? String(p.label || p.id) : null; };
        for (const c of copied) c.now = now(c.id);   // (its sources in the project as the original's: not placed back)
        const own = copied.filter((c) => now(c.id)).map((c) => ({ ...c, from: now(c.of) ?? c.from, to: now(c.id), extra: c.extra.map((x) => ({ ...x, to: now(c.id) + x.to.slice(c.to.length) })) }));
        ownFiles(own);
        try { lines.push(...await (await import('../core/device-copy.js')).copyDeviceFiles(P, name, own, { path: rel, text: JSON.stringify(m, null, 2) })); } catch (e) { throw toolError(`${benchNotWritten(e)}`); }
      } else await P.writeFile(name, rel, JSON.stringify(m, null, 2));
      if (shape) lines.push(...await applyShape(P, name, shape));
      // (a single device's, or one a circuit's device placed again made: its folder's sources back, #7570, #7925)
      if (rel === D.BENCH_PATH && !benchOnly && (!shape || shape.to === 'single')) lines.push(...await singleBench(P, name, text, shape?.plan.write ? JSON.parse(shape.plan.write.text) : m, !!shape));
      // (a device placed again in a folder of its name: its sources back, its top its folder's one root, #7570)
      if (benchOnly) lines.push(...await placedBack(P, name, D.readBenchModel(text, { path: rel }).system, D.readBenchModel(JSON.stringify(m), { path: rel }).system, [...renames, ...copied.map((c) => ({ to: c.now }))]));
      // (a Zynq node's PS program named and not in the project: its starter, as the bench's save writes it, #6674, #6590)
      if (bench) {
        const now = benchOnly ? D.readBenchModel(JSON.stringify(m), { path: rel }).system : sys;
        for (const w of (await import('../core/zynq-ps.js')).psWrites(now, await P.fileTree(name))) { await P.writeFile(name, w.path, w.text); lines.push(`${w.path}: the PS's starter program written`); }
      }
      // (a device whose language changed, #7192: its drawings' code made again in it)
      for (const id of relanguaged) { const p = m.parts.find((x) => x.id.toLowerCase() === String(id).toLowerCase()); if (p) language(String(p.label || p.id)); }
      for (const id of relanguaged) lines.push(...await (await import('../core/device-language.js')).drawingsAfterLanguage(P, name, m, id));
      const { syncDrawing } = await import('./drawing-sync.js');
      const sync = await syncDrawing(P, name, rel);
      const { checkDrawing } = await import('./mcp-check.js');
      const check = await checkDrawing(rel, m, await (await import('./drawing-sync.js')).projectHdl(P, name));
      return { text: [...lines, ...check.lines, ...(sync?.messages || [])].join('\n'),
        data: { project: name, path: rel, parts: m.parts.length, wires: m.wires.length, ...(m.cables ? { cables: m.cables.length } : {}), errors: check.errors, warnings: check.warnings, ...(sync ? { hdl: { file: sync.target, written: !!sync.written } } : {}) } };
    }),
  },
  {
    name: 'implement_in', title: 'Implement a virtual chip of the bench in a device',
    description: 'Implement in…, as the Circuit editor\'s: a virtual chip of the project\'s bench (a module of the project) moved into a device of the bench (an FPGA or a microcontroller, its id): the chip and the wires on its pins leave the bench; an FPGA\'s constraints get each port on the package pin of the board\'s pin its wire reaches (wire each pin to one of the board\'s pins first); the module moves into the device as move_module does (a Library module listed; one the bench still uses: keep), a drawing\'s code made in the device\'s language. Drawings go in any device; a hand-written VHDL or Verilog module in an FPGA. The device\'s top is not changed: instantiate the module in it.',
    inputSchema: { type: 'object', properties: { project: PROJECT, chip: STR('The virtual chip on the bench (its part\'s id or label).'), device: STR('The device on the bench (its id on the bench, or its part\'s id).'), keep: { type: 'string', enum: ['copy', 'library'], description: 'A module the bench still uses (another chip of it, #7724), as move_module: copy (a copy <module>_<device> for the device) or library (the module into the Library, the device listing it).' } }, required: ['project', 'chip', 'device'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true },
    async run({ project: name, chip, device, keep = null }) {
      await readProject(name);
      const { noted } = await import('./mcp-library-moves.js');   // (one noted change, #11672)
      let r;
      try { r = await (await import('../core/implement-in-apply.js')).implementIn(await noted(), name, chip, device, { keep }); } catch (e) { throw toolError(e.message); }
      return { text: r.lines.join('\n'), data: { project: name, chip, device: r.device, module: r.module, moved: r.moved, constraints: r.constraints } };
    },
  },
];
