// The MCP server's New Source (server/mcp.js, #2674), as the interface's New Source wizard makes each type
// (web/js/new-source.js): a module (its ports), a VHDL package, a test bench of a module, a .mem
// file, a C or C++ function (Silinx HLS), an empty schematic, state diagram, ASM chart, Petri net, circuit (a breadboard and its supply, #3897) or truth table, a
// guided lab (#3179: core/labs.js newLab), a microcontroller's sketch, C, C++, assembly or Python file (#5873); from
// the wizard's own templates (core/templates.js, c-templates.js: they import nothing) and the drawings' models, with
// its checks: a file name, a name that is not a reserved word, a module or a drawing's HDL file that is not taken. A
// file that exists is not replaced.
import fs from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT, cpuRefusal, viewSourcesOf, benchIds } from './mcp-util.js';
import { NAME_RE, sourceBase, fileNameRefusal, newSourceRefusal, sourceLocation } from '../core/ident.js';
import { CIRCUIT_TEMPLATES } from '../core/circuit-templates.js';
import { FSM_TEMPLATES } from '../core/chart-templates.js';
import { projectBenchModel } from '../core/project-bench-model.js';
import { projectDeviceInfo } from '../core/project-device-info.js';
import { benchFileOf, BENCH_PATH } from '../core/bench-doc.js';
import { nodeOfPath, inLibrary } from '../core/bench-layout.js';
import { deviceKind, devicePlace, sourceTypeRefusal, sourceExtOf } from '../core/source-types.js';
import { systemOnBench } from '../core/project-devices.js';

import { SOURCE_LANGUAGE_VALUES, asSourceChoice, hdlExtOf, hdlOf, languageName, languageOf, pathDeviceLanguage, sourceLanguageIn } from '../core/preferred-language.js';
import { deviceSub, deviceDir, inDeviceLocation } from '../core/import-source.js';
import { benchLoneOf, benchNodesOf, pathProject } from '../core/bench-devices.js';
import { LIBRARY_NODE } from '../core/bench-layout.js';
import { projectNames, takenMessage } from '../core/module-names.js';
import { benchTexts } from './bench-texts.js';
import { wholeCommand } from './command-store.js';
/** The device a new or imported source goes to (#5873, core/source-types.js devicePlace): a multi-device project's node `node`,
 *  else the node whose folder `location` is in, else its first FPGA node (else its first with sources); a project with
 *  one device its own. { place (core/bench-layout.js sourcePlace's; null: not a multi-device project, or a location in no
 *  node's folder), kind (its kind of device), device (an FPGA's: silinx.json's, a System node's board's, #6096) }. New
 *  Source's and Import Source's. */
export async function sourceDevice(name, pj, { node = null, dir = 'src', location = null } = {}) {
  // (a location that names the Library's or the bench's place, as New Source's list of places does, #7592: lib/…, the
  // root's src/ and sim/ in a project of device folders)
  const at0 = location == null ? '' : String(location).trim().replace(/^\.\//, '');
  const files = await P.fileTree(name), doc = benchFileOf(files);
  const texts = await benchTexts(name, files, doc);
  // (by what its bench holds, #7925: its lone device's layout, else its devices', each in its folder)
  const lone = benchLoneOf(pj, { files, texts });
  if (node == null && at0 && inLibrary(`${at0}/`)) node = LIBRARY_NODE.id;
  else if (node == null && /^(src|sim)(\/|$)/i.test(at0) && (deviceDir(pj) || (lone === undefined ? systemOnBench(pj) : !lone))) node = 'bench';
  const { model, implicit } = lone === undefined ? projectBenchModel(pj, { files, texts })
    : lone ? { model: { nodes: [lone] }, implicit: true } : { model: { nodes: benchNodesOf(pj, { files, texts }) }, implicit: false };
  // (the bench's own modules, any project's: at the root, its src/ and sim/, #7427)
  if (node === 'bench') {
    const place = devicePlace({ nodes: [{ id: 'bench', kind: 'circuit', circuit: BENCH_PATH, bench: true }] }, { id: 'bench', dir, preferred: pj.preferredLanguage });
    return { place: location != null ? { ...place, location: String(location).replace(/\/+$/, '') } : place, kind: 'bench', device: null };
  }
  // (the Library's modules, shared by the devices and the bench: lib/, a test bench lib/sim/, #7428)
  if (node === LIBRARY_NODE.id) {
    const place = devicePlace({ nodes: [LIBRARY_NODE] }, { id: LIBRARY_NODE.id, dir, preferred: pj.preferredLanguage });
    return { place: location != null ? { ...place, location: String(location).replace(/\/+$/, '') } : place, kind: 'library', device: null };
  }
  if (!model || implicit) {
    // (a lone device's own id names the place it is in, #8612: Add Source from its row; another refused, its bench's ids said)
    const own = model?.nodes[0] && deviceKind(model.nodes[0]) !== 'design' ? model.nodes[0].id : null;
    if (node != null && node !== own) throw toolError(`node: no device '${node}' on the bench (${own ? `${own}, ` : ''}bench)`);
    // (its node's kind: design when its bench holds no device, #7892)
    const design = deviceKind(model?.nodes[0]) === 'design';
    return { place: null, kind: design ? 'design' : 'fpga', device: design ? null : model?.nodes[0]?.device ?? pj.device ?? null };
  }
  const ids = model.nodes.map(n => n.id), at = location != null ? nodeOfPath(`${String(location).replace(/\/+$/, '')}/x`, ids) : null;
  if (node != null) {
    const n = model.nodes.find(x => x.id === node);
    if (!n) throw toolError(`node: no device '${node}' on the bench (${ids.join(', ')})`);
    if (!deviceKind(n)) throw toolError(`node: ${n.id} has no sources of its own`);
    if (location != null && at !== n.id) throw toolError(`location: not in the device ${n.id}'s folder`);
  }
  const place = devicePlace(model, { id: node ?? at, dir, preferred: pj.preferredLanguage });
  // (sys: its devices, their languages resolved (an FPGA of none of its own the project's, #7629), #7727)
  return { place: location != null && !at ? null : place, kind: place?.kind ?? 'fpga', device: place ? place.device : pj.device ?? null, sys: { nodes: projectDeviceInfo(pj, { files, texts }).nodes } };
}

const TYPES = {
  module: { label: 'Module (HDL)', ext: null, dir: 'src' },
  test_bench: { label: 'Test Bench', ext: null, dir: 'sim' },
  package: { label: 'VHDL Package', ext: '.vhd', dir: 'src' },
  mem: { label: 'Memory Initialization File (.mem)', ext: '.mem', dir: 'src' },
  c: { label: 'C Function (HLS)', ext: '.c', dir: 'src' },
  cpp: { label: 'C++ Function (HLS)', ext: '.cpp', dir: 'src' },
  ps: { label: 'PS Program (Zynq)', ext: '.c', dir: 'ps' },   // (a Zynq board's PS's program, #4686)
  schematic: { label: 'Schematic', ext: '.sch.json', dir: 'src' },
  fsm: { label: 'Finite State Machine (FSM)', ext: '.fsm.json', dir: 'src' },
  asm: { label: 'Algorithmic State Machine (ASM)', ext: '.asm.json', dir: 'src' },
  petri: { label: 'Petri Net', ext: '.pn.json', dir: 'src' },
  boolean: { label: 'Boolean Algebra', ext: '.bool.json', dir: 'src' },
  circuit: { label: 'Digital Electronic Circuit', ext: '.circ.json', dir: 'src' },   // (New Source's name, #4061)
  regmap: { label: 'Register Map', ext: '.regs.json', dir: 'src' },   // (a System's peripheral, #5288)
  lab: { label: 'Guided Lab', ext: '.lab.json', dir: 'labs' },
  // a microcontroller's program (#5873: core/source-types.js)
  sketch: { label: 'Arduino Sketch', ext: '.ino', dir: 'src' },
  c_source: { label: 'C Source', ext: '.c', dir: 'src' },
  cpp_source: { label: 'C++ Source', ext: '.cpp', dir: 'src' },
  assembly: { label: 'Assembly', ext: '.asm', dir: 'src' },   // (a PIC24's a .s: sourceExtOf, #6093)
  c_header: { label: 'C Header', ext: '.h', dir: 'src' },
  python: { label: 'Python Program', ext: '.py', dir: 'src' },
};
const ident = n => n.replace(/[^A-Za-z0-9_]/g, '_');
const DRAWN = ['schematic', 'fsm', 'asm', 'petri', 'boolean', 'circuit', 'regmap'];

// the source's text, as the wizard's Finish writes it: core/new-source-text.js, the interface's (#4751)
async function sourceText(type, opts) {
  if (!Object.hasOwn(TYPES, type)) throw toolError(`type: one of ${Object.keys(TYPES).join(', ')}`);
  return (await import('../core/new-source-text.js')).sourceText(type, opts);
}

// a module's ports from the tool's [{ name, dir, msb, lsb }] (a bus when msb is given)
function portsOf(list) {
  if (list === undefined) return [{ name: 'clk', dir: 'in', bus: false, msb: '', lsb: '' }, { name: 'rst', dir: 'in', bus: false, msb: '', lsb: '' }];
  if (!Array.isArray(list)) throw toolError('ports: a list of { name, dir (in, out, inout), msb, lsb }');
  return list.map(p => {
    if (!p || typeof p.name !== 'string') throw toolError('ports: each one { name, dir, msb, lsb }');
    const dir = p.dir || 'in';
    if (!['in', 'out', 'inout'].includes(dir)) throw toolError(`port '${p.name}': dir in, out or inout`);
    const bus = p.msb !== undefined && p.msb !== null;
    if (bus && !(Number.isInteger(+p.msb) && Number.isInteger(+(p.lsb ?? 0)))) throw toolError(`port '${p.name}': msb and lsb are integers`);
    return { name: p.name.trim(), dir, bus, msb: bus ? String(+p.msb) : '', lsb: bus ? String(+(p.lsb ?? 0)) : '' };
  });
}

export const NEW_SOURCE_TOOLS = [
  {
    name: 'new_source', title: 'New Source',
    description: 'Add a new source, as New Source does, of a type the device takes (a device of the bench: node), in VHDL or Verilog (default: the Preferred Language), from the wizard\'s templates; edit it with write_file. An existing file is kept.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, type: { type: 'string', enum: Object.keys(TYPES), description: 'package: VHDL; c, cpp: Silinx HLS; ps: a Zynq PS program; schematic to regmap: empty drawings (boolean a truth table, circuit a breadboard); lab: labs/<name>.lab.json; sketch to python: a microcontroller\'s (assembly: AVR, PIC24 .s; c_header: PIC24).' },
      name: STR('Its file name, without the extension (letters, digits, _ and -; a letter first).'),
      location: STR('Its folder in the project (default: src, sim for a test bench).'),
      node: STR('A device of the bench, the source in its folder (default: the location\'s, else the first FPGA); bench: the bench\'s own module (src/, sim/); lib: a Library module, shared (lib/, lib/sim/).'),
      language: { type: 'string', enum: SOURCE_LANGUAGE_VALUES, description: 'Its language (a module, a test bench, a drawing), kept as its own; project: the Preferred Language (default); vhdl as before.' },
      module: STR('A module: its name (default: the file name). A test bench: the module it tests (default: the project\'s top).'),
      architecture: STR('A VHDL module: its architecture\'s name (default Behavioral).'),
      template: { type: 'string', enum: [...new Set([...CIRCUIT_TEMPLATES, ...FSM_TEMPLATES].map((t) => t.id))], description: 'An fsm: the FSM Wizard\'s (empty, counter, updown, enable, ring, johnson: N states, detector: a pattern\'s, traffic). A circuit: the circuit wizard\'s setup (the others, counter).' },
      template_params: { type: 'object', description: 'An fsm\'s: counter, updown, enable, ring, johnson {n}; detector {pattern: bits or a regular expression over 0 and 1, overlap: yes|no, type: moore|mealy}. A circuit\'s: boards {n: 1-4, size: half|full}, io {n, m: 1-8}, others {chip} as the wizard.' },
      ports: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, dir: { type: 'string', enum: ['in', 'out', 'inout'] }, msb: { type: 'integer' }, lsb: { type: 'integer' } }, required: ['name'] }, description: 'A module: its ports (a bus with msb and lsb; default: clk and rst).' },
    }, required: ['project', 'type', 'name'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, type, name: file, location, node, language, module, architecture, ports: portList, template, template_params: tparams }) {
      const pj = await readProject(name);
      const t = TYPES[type];
      if (!t) throw toolError(`type: one of ${Object.keys(TYPES).join(', ')}`);
      const { reservedError } = await import('../core/reserved.js');
      file = sourceBase(file);
      const bad = fileNameRefusal(file);
      if (bad) throw toolError(bad);
      const { place, kind, sys = null } = await sourceDevice(name, pj, { node, dir: t.dir, location });
      // (a type a microcontroller takes no source of, a schematic, a module, an STM32's state diagram (#7863): refused below
      // by the guard's words, the interface's (core/source-guard.js, #8952), once its file's path is known; the bench's and
      // an FPGA's here, by the table's)
      const refused = sourceTypeRefusal(kind, type, t.label);
      if (refused && ['fpga', 'design', 'bench', 'library'].includes(kind)) throw toolError(refused);
      // (a device's folder, #7013; one typed outside it there, #7341; the bench's own at the root, #7427)
      const loc = kind === 'bench' || kind === 'library' ? sourceLocation(location ?? place.location) : inDeviceLocation(pj, sourceLocation(location ?? place?.location ?? deviceSub(pj, t.dir)));
      const why = newSourceRefusal(file, loc, { lab: type === 'lab' });   // (the interface's check, #6271)
      if (why) throw toolError(why);
      // (a Zynq board's PS's program, #4686: in its device's folder's ps/, #7200, alone or beside others, #11686)
      const Z = type === 'ps' ? await import('../core/zynq-ps-new.js') : null, files = Z && await P.fileTree(name), bench = Z && { files, texts: await benchTexts(name, files, benchFileOf(files)) };
      if (Z) { const why = Z.newPsRefusal(pj, `${loc}/${file}${t.ext}`, bench); if (why) throw toolError(why); }
      // (the bench's and the Library's have no language: a module's comes when it is part of a device, #7483)
      if (language != null && (kind === 'bench' || kind === 'library')) throw toolError(`language: ${kind === 'bench' ? 'the bench\'s' : 'a Library'} source has no language: a module takes its device's when it is part of one`);
      // (the four choices, #6801: what it is given, else none of its own: its device's language, a multi-device project's
      // FPGA's (#7727, as New Source's, #7710), else the project's; `resolved` the language it is in)
      // (a language given is that language, the project's own included: asSourceChoice says it as none, '')
      const choice = asSourceChoice(pj, language ?? ''), given = language != null && !['', 'project'].includes(String(language).trim().toLowerCase());
      const resolved = choice || given ? sourceLanguageIn(pj, choice) : pathDeviceLanguage(pj, sys, `${loc}/x`) ?? languageOf(pj);
      if (type === 'package' && hdlOf(resolved) === 'verilog') throw toolError('a package is VHDL\'s');
      const lang = hdlOf(resolved);
      const ext = sourceExtOf(kind, type, t.ext) ?? hdlExtOf(resolved);   // (SystemVerilog's .sv, #8034)
      const rel = `${loc}/${file}${ext}`;
      const tree = await P.fileTree(name);
      if (fs.existsSync(path.join(P.projectDir(name), rel))) throw toolError(`${rel} already exists: choose another name.`);
      // (a source its microcontroller does not take: the guard's words, as Import Files and the moves say it, #7863, #8952;
      // a schematic, a circuit, a register map: hardware, refused in a CPU node, #5486)
      if (refused) throw toolError(await (await import('../core/source-guard.js')).storeRefusal(P, name, rel) ?? refused);
      const refusal = DRAWN.includes(type) ? (await (await import('../core/source-guard.js')).storeRefusal(P, name, rel)) ?? await cpuRefusal(name, rel) : null;
      if (refusal) throw toolError(refusal);
      // the project's modules (its HDL files')
      const { compile } = await import('../core/compile.js');
      const hdl = (await P.readSources(name)).filter(s => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'));
      let lib = null;
      try { lib = compile(hdl); } catch { /* none */ }
      const mods = lib ? [...lib.modules.values()] : [];
      const names = await projectNames(P, name), taken = m => names.taken(m, rel);   // (in its place, or the Library's, #9242)
      // the module named as the file (a drawing, a test bench, a package, a C function): not a reserved word
      if (!['module', 'mem', 'lab', 'ps', 'sketch', 'c_source', 'cpp_source', 'assembly', 'c_header', 'python'].includes(type)) {
        const r = reservedError(ident(file));
        if (r) throw toolError(`${r}: choose another name.`);
      }
      // a drawing: its module (named as the file) and its HDL file free (#230)
      if (DRAWN.includes(type)) {
        if (taken(ident(file))) throw toolError(takenMessage(ident(file), taken(ident(file)), rel));
        const { drawnHdlPath } = await import('../core/view-hdl.js');
        const hdl = drawnHdlPath(rel, ident(file), lang);
        if (tree.includes(hdl)) throw toolError(`${hdl} already exists: the HDL generated from the new source would be written there. Choose another name.`);
      }
      const doc = benchFileOf(tree), opts = { file, lang, pj: pathProject(pj, rel, { files: tree, texts: await benchTexts(name, tree, doc) }).project, device: kind };   // (its device's, #11286)
      if (type === 'module') {
        opts.entity = String(module ?? file).trim();
        if (!NAME_RE.test(opts.entity)) throw toolError('Invalid module name.');
        opts.ports = portsOf(portList);
        const r = reservedError(opts.entity) || opts.ports.map(p => reservedError(p.name)).find(Boolean);
        if (r) throw toolError(`${r}: choose another name.`);
        for (const p of opts.ports) if (!NAME_RE.test(p.name)) throw toolError(`Invalid port name '${p.name}'.`);
        if (new Set(opts.ports.map(p => p.name.toLowerCase())).size !== opts.ports.length) throw toolError('Duplicate port names.');
        if (taken(opts.entity)) throw toolError(takenMessage(opts.entity, taken(opts.entity), rel));
        opts.arch = String(architecture || 'Behavioral').trim();
        if (lang === 'vhdl' && !NAME_RE.test(opts.arch)) throw toolError('Invalid architecture name.');
      } else if (portList !== undefined || architecture !== undefined) throw toolError('ports and architecture: a module\'s');
      if (type === 'test_bench') {
        const uutName = module || pj.top;
        const same = x => x.kind !== 'package' && x.name.toLowerCase() === String(uutName || '').toLowerCase();
        // (of a device's folder, that device's module of the name, #11287)
        const { deviceSources, devicesWith, twinRefusal } = await import('../core/device-sources.js'), ids = await benchIds(name, pj), at = ids.length > 1 ? nodeOfPath(rel, ids) : null;
        const twins = ids.length > 1 && uutName ? devicesWith(hdl, uutName, ids) : [];
        if (twins.length > 1 && !twins.includes(at)) throw toolError(twinRefusal(uutName, twins));
        let m = (at != null && lib ? [...compile(deviceSources(hdl, at)).modules.values()] : mods).find(same);
        // (the bench that holds a circuit, a design module of the simulation, #9135: its HDL made in memory, no file)
        if (!m && uutName) {
          const benchHdl = (await viewSourcesOf(name, pj, false, null, { bench: true })).filter(s => s.path === BENCH_PATH);
          try { m = benchHdl.length ? [...compile(benchHdl).modules.values()].find(same) ?? null : null; } catch { m = null; }
        }
        // (a bench has no HDL test bench, #8219: its drawings' modules, which have no HDL file, and its HDL files')
        const B = await import('../core/bench-hdl.js'), onBench = await B.benchDrawingsOf(P, name);
        const drawn = m ? null : (await (await import('../core/rename-module.js')).projectModules(P, name)).find(x => x.name.toLowerCase() === String(uutName || '').toLowerCase());
        if ((m || drawn) && onBench((m || drawn).file)) throw toolError(B.benchTestBenchRefusal((m || drawn).name));
        if (!m) throw toolError(uutName ? `no module '${uutName}' in the project's HDL files` : 'module: the module the test bench tests (the project has no top)');
        if (taken(ident(file))) throw toolError(takenMessage(ident(file), taken(ident(file)), rel));
        const { uutInfo } = await import('../core/uut-info.js');
        opts.uut = uutInfo({ name: m.name, lang: m.lang, mod: m });
      } else if (module !== undefined && type !== 'module') throw toolError('module: a module\'s name, or the module a test bench tests');
      if (template !== undefined || tparams !== undefined) {
        if (type !== 'circuit' && type !== 'fsm') throw toolError('template and template_params: a circuit\'s or a state diagram\'s (fsm)');
        const C = await import('../core/chart-templates.js');
        const list = type === 'fsm' ? FSM_TEMPLATES : CIRCUIT_TEMPLATES;
        const id = template ?? list[0].id;
        if (!list.some((t) => t.id === id)) throw toolError(`template: one of ${list.map((t) => t.id).join(', ')}`);   // (no empty circuit, #4161)
        const params = { ...C.templateDefaults(type, id), ...(tparams || {}) };
        if (type === 'fsm' && params.pattern !== undefined) params.pattern = String(params.pattern).trim();   // (as the wizard's field)
        const e = C.templateError(type, id, params);
        if (e) throw toolError(e);
        opts.template = { id, params };
      }
      const text = await sourceText(type, opts);
      // (a drawing of the bench, its lone FPGA's folder still empty: that folder made first, so the drawing is the bench's
      // and has no HDL file, #8939; a circuit there is the bench's already, #8391)
      const folder = kind === 'bench' && DRAWN.includes(type) && type !== 'circuit' ? await (await import('../core/bench-hdl.js')).giveLoneFolder(P, name) : null;
      // (a PS program of a device beside others: its part's too, in the same command, #11686)
      const psNode = Z?.psDevice(pj, rel, bench) ?? null;
      try { await (psNode ? wholeCommand(name, (W) => Z.newPsProgram(W, name, psNode, rel, text)) : P.writeFile(name, rel, text)); } catch (e) { throw toolError(e.message); }
      if (['module', 'test_bench', 'package', ...DRAWN].includes(type)) await (await import('./drawing-sync.js')).keepSourceLanguage(P, name, rel, choice);   // (its own, #6801)
      if (type === 'ps' && !psNode) { const { withBoardPs } = await import('../core/zynq-ps.js'); await P.updateProject(name, p => withBoardPs(p, rel)); }
      // a drawing: its HDL file, as the interface gives it (#3184; an empty state diagram or ASM chart has none yet)
      const adopted = DRAWN.includes(type) ? await (await import('./drawing-sync.js')).adoptDrawing(P, name, rel) : null;
      const entry = (await P.readProject(name)).files.find(f => f.path === (adopted?.target || rel));
      return { text: [`Created ${t.label}${t.ext ? '' : ` (${languageName(resolved)})`} '${rel}'.`, ...(folder ? [folder] : []), ...(adopted?.stale ? [] : adopted?.messages || [])].join('\n'),   // (a new drawing's errors, empty: none said, as the interface's)
        data: { project: name, type, path: rel, language: lang, role: entry?.role || null, ...(adopted?.written ? { hdl: adopted.target } : {}) } };
    },
  },
];
