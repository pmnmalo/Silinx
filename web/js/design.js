// The Design pane (#405: out of app.js): the hierarchy of the sources in the Implementation or Simulation view, its
// selection and keys, Set as Top Module, removing a source, and saving the project's settings (silinx.json) one save at a
// time. Its context menus (the project's, its modules' and files'): web/js/design-menus.js, loaded once the pane is drawn (#7198, #7274).
import { api } from './api.js';
import { icon } from './icons.js';
import { rowBadges, rowMeta } from './tree-badges.js';
import { h, longPressMenu } from './ui.js';
import * as wiz from './wizards.js';
import { drawnModule } from '/core/view-hdl.js';
import { hierarchyOrder, instanceOrder, placeOf } from '/core/hier-order.js';
import { isUnisimPrimitive } from '/core/unisim-names.js';
import { S, instancesOf, moduleInfo, openFile, syncFpgaView, viewRoots } from './app.js';
import { asmContextMenu, clashTip, fsmContextMenu, openAsm, openFsm, isPn, isTt, isCirc, isFsm, openCircuit, openCircuitSchematic, openFsmSchematic, circuitContextMenu, openPetri, openPetriFsm, openSch, openTt, openTtSchematic, openView, petriContextMenu, resolveHdlClash, schContextMenu, ttContextMenu, viewBadge, viewContextMenu, viewIcon, viewKind, viewNoun } from './drawings.js';
import { renderProcesses } from './processes.js';
import { openWizardModule, wizardLabelOf } from './wizard-modules.js';
import { cBadge, cBadges, cSequential, isC } from './c-source.js';
import { translationBadge } from './translation.js';
import { gitMark } from './git.js';
import { hdlBadge, isHdlBadge } from './design-only.js';
import { noDevice } from '/core/project-devices.js';
import { fileKind } from './file-kind-icons.js';
import { compositionOf, compositionRows } from './design-comp.js';
import { syncState } from './state-sync.js';
import { cState } from './state-c.js';
import { panes } from './state-panes.js';
import { throughGate } from './project-gate.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { openFocused } from './doc-focus.js';
import { treeMove } from './tree-keys.js';
import { inSelection, multiClick, paint, selectionKeys, selectionMenu, selectOne } from './design-select.js';
import { removal } from './design-removal.js';
import { devicesInFolders, topRow, projectNodes, psBranch, fileDevices, isDeviceTop, shownDevices } from './design-bench.js';
import { deviceFamily } from '/packages/silinx-fpga/src/parts.js';
import { deviceViews } from '/core/source-types.js';
import { deviceMenu } from './device-menu.js';
import { cpuBadges, cpuModule } from './design-cpu.js';
import { inBench, inLibrary, nodeOfPath } from '/core/bench-layout.js';
import { drawingKind, VIEW_RE } from '/core/drawing-kinds.js';
import { deviceDir } from '/core/import-source.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { treeName } from './i18n.js';
import { pinsTag } from './design-constraints.js';
import { benchChipRows, circuitChips } from '/core/circuit-rows.js';
import { chipRows, circuitModel } from './design-ics.js';
import { everyModule, hasTwins, lonePlace, loneRoots, moduleAt, moduleOf, placeRoots } from './place-modules.js';
import { BENCH, LIBRARY } from '/core/module-places.js';
const $ = id => document.getElementById(id);
// (the context menus, web/js/design-menus.js, #7198: loaded once the pane is drawn, not at the page's start-up)
// (loaded once the Design pane is drawn, kept: a menu then opened in its right-click's own handler, as before, #7274)
let menusLoaded = null;
const menusModule = () => import('./design-menus.js').then(m => (menusLoaded = m));
const viaMenus = name => (...a) => (menusLoaded ? menusLoaded[name](...a) : menusModule().then(m => m[name](...a)));
const moduleContextMenu = viaMenus('moduleContextMenu'), cpuDrawingMenu = viaMenus('cpuDrawingMenu'), missingContextMenu = viaMenus('missingContextMenu');
export const fileContextMenu = viaMenus('fileContextMenu');
export const projectContextMenu = viaMenus('projectContextMenu');
export const addFromFolderDialog = viaMenus('addFromFolderDialog');
// the other families' primitives (#11069, core/family-primitives.js): loaded with the first instance of a module the project has
// not, on a device of such a family; the pane drawn again once they are
let familyPrims = null;
async function loadFamilyPrims(families) {
  const m = await import('/core/family-primitives.js');
  if (!m.primitivesToLoad(families)) return;
  await m.loadFamilyPrimitives(families);
  familyPrims = m;
  renderHierarchy();
}

// the Silinx interface (#799): one tree, no views: the design (as the Implementation view shows it); the test
// benches Simulate's (its Simulation, #1161); each device's top its [I/O Pins], its I/O Pin Planning (#8302:
// web/js/design-constraints.js; its constraints files no rows, #8069's, the Files view's)

export function renderHierarchy() {
  const host = $('hier');
  const focused = host.contains(document.activeElement) ? (document.activeElement.closest('.badge') ? 'badge' : 'tree') : null;
  host.replaceChildren();
  // (no project: nothing, its Design page is not shown then: the Start page's New Project and Open Project, #5284)
  if (!S.project) return;
  const pj = S.project;
  const tree = h('ul', { class: 'tree', role: 'tree', tabindex: '0', 'aria-label': 'Design hierarchy', onkeydown: treeKeys });
  // (a project read with no device, its bench holding none, format 6, #7925: no device row's name)
  const dev = pj.device ? `${pj.device.part}${pj.device.speed}-${pj.device.package}` : '';
  const mark = gitMark(filesState.git ? filesState.git.files.map(f => f.path) : []);
  // (the top row from the project's nodes, #5443: a design and simulation project's Design, #3780, its drawings and test
  // benches under it; an FPGA project's device; a multi-device project's System row, its nodes' branches, #4700, #5414)
  // (the device's row: its own menu, #5878: Add Source… (#6417), I/O Pin Planning, Check Design, web/js/device-menu.js)
  // (a project is its bench, #6834: its bench's row the project's, named after it, its menu the project's)
  const project = { name: pj.name, mark, select: () => select({ type: 'project' }), as: s => select(s), menu: (e, extra) => projectContextMenu(e, extra) };
  const top = topRow(treeItem, select, { dev, menu: e => deviceMenu(e, { pins: false, remove: true }), project });
  const sysRow = top.fill ? top : null, devItem = top.item;
  const root = top.project ? top.outer ?? top.item : treeItem({ label: pj.name, ico: 'project', open: true, mark, onSelect: project.select, key: 'project', onContext: e => projectContextMenu(e) });
  tree.append(root.li);
  if (!top.project) root.ul.append((top.outer ?? devItem).li);

  // (not compiled yet: an empty library, #6082: a follower's page draws the owner's tree while its project, opened, is not
  // compiled yet; the compile draws it again)
  const lib = designState.lib ?? { packages: new Map(), parsed: [], modules: new Map() };
  const topName = pj.top;
  // (a multi-device project's: each FPGA node's top module, #5583)
  // (`node`: the device of the row, #8299: that device's top alone, a Library top being the top of one device and listed by
  // another)
  const isTopName = (n, node = null) => (!!topName && String(n).toLowerCase() === String(topName).toLowerCase()) || (node != null ? sysRow?.topOf(node) === String(n).toLowerCase() : !!sysRow?.tops?.has(String(n).toLowerCase()));
  // a root row's device in a multi-device project (#8299): its path's `<device>:` (a device's row of a Library module), else
  // its file's folder's; null: none (the System's, the Library's)
  const rowDevice = (path, file) => { if (!sysRow) return null; const at = /^([^:/]+):/.exec(path)?.[1]; return at && sysRow.ids.includes(at) ? at : file ? nodeOfPath(file, sysRow.ids) ?? null : null; };
  // (the top first, then in natural order: x_2 before x_10, #3819)
  // (the bench none of them, its top row's, #6834)
  // (the Library's modules none of a device's, #7429: the Library's row's)
  // (a Library module the device's top: its row under the device, the top's, #7516)
  // (the bench's own modules none of a device's either, #7429: the bench's row's)
  const inImpl = m => inView(m.role, false), lone = sysRow ? null : lonePlace();   // (lone: an FPGA alone, another place having a module of a name of its, #11301)
  const ownRoots = sysRow ? [] : hierarchyOrder(viewRoots(false), topName).filter(r => !top.owned.includes(moduleInfo(r)?.file) && (!inLibrary(moduleInfo(r)?.file) || isTopName(r)) && (noDevice(S.project) || !inBench(moduleInfo(r)?.file)));
  const roots = lone == null ? ownRoots : hierarchyOrder(loneRoots(lone, ownRoots, inImpl, topName), topName).filter(r => !top.owned.includes(moduleAt(r, lone)?.file));
  // (a device's modules no top instantiates greyed, under its top's tree, #7429: a device with a top, not a design project's)
  const hasTops = !noDevice(S.project) && (!!topName || !!sysRow?.tops?.size);
  // (a source's kind of device, its node's: the views its drawing shows beside it, #6157)
  const deviceOf = fileDevices();
  // (a row's device's family, #11069: its node's; a row of no node's, the project's device's or every node's)
  const nodeDevices = shownDevices()?.nodes, wanted = new Set();
  const familiesOf = path => { const id = rowDevice(path), of = nodeDevices ? nodeDevices.filter(n => !id || n.id === id).map(n => n.device) : [S.project.device]; return [...new Set(of.map(deviceFamily).filter(Boolean))]; };
  // (cpu: a CPU node's base language's name, #5488: its drawing's last badge that language's, not its HDL's, and no
  // hardware view of it, a schematic; its code is generated from it by #5486)
  // (above: the modules above it, #7195: no depth limit, a module that holds itself a leaf where it comes back)
  // (inLib: a module's row in the Library's row or a chip of the bench, #7516: its own icon, never the top's, and no target
  // language's badge)
  // (tags: the row's own beside the Library's, a virtual chip's Virtual, #7429; arch: the architecture its instance names,
  // whose instances are under it, #10264)
  // (each place's own module of a name two places have, #11301: a row's place its path's, a device's `<device>:`, the bench's
  // `bench:` and `chip:`, the Library's row's)
  const twins = hasTwins(), everyMod = everyModule(), drawnRows = new Set();
  const placeAt = (path, inLib) => rowDevice(path) ?? (/^(bench|chip):/.test(path) ? BENCH : inLib ? LIBRARY : lone);
  const addModule = (parentUl, modName, instName, depth, path, cpu = null, above = [], inLib = false, tags = [], arch = null) => {
    const info = twins ? moduleAt(modName, placeAt(String(path), inLib)) : moduleInfo(modName);
    if (twins && info) for (const f of [info.file, info.mod.file]) drawnRows.add(`${f}:${info.name}`);
    // a device primitive (#4188): the device's, a leaf, not a module missing from the project
    const families = info ? null : familiesOf(String(path)), own = families && familyPrims?.familyPrimitive(modName, families);
    const prim = !info && (!!own || isUnisimPrimitive(modName));
    if (prim) modName = own || String(modName).toUpperCase();
    else if (families) families.forEach(f => wanted.add(f));
    // (the root's row only: the top's instances are plain rows, #2877; a Circuit project's top a chip of its bench, its chip's
    // row, #8223)
    const isTop = (!inLib && !instName && isTopName(modName, rowDevice(String(path), info?.file))) || (String(path).startsWith('chip:') && !path.includes('/') && noDevice(S.project) && isTopName(modName));
    // (a palette symbol's block, its HDL generated: shown as its composition, #4984)
    const blk = instName && compositionOf(info);
    if (blk && !blk.comp) return;   // (an atomic symbol's, a flip-flop's: no row, as a gate, #5033)
    if (blk) { compositionRows(parentUl, { blk, instName, path, depth, treeItem, select: () => select({ type: 'module', module: modName, file: info.file, path, instName }) }); return; }
    const file = info?.file || '?';
    // "label - module" like ISE; just the name when the instance is labelled with the module name
    const label = instName && instName.toLowerCase() !== String(modName).toLowerCase() ? `${instName} : ${modName}` : modName;
    // a drawn source without an HDL file (#177): the module is the drawing itself
    const drawn = info && VIEW_RE.test(file) ? file : null;
    const sch = drawn || (info && viewOfModule(info.name, file));
    // (what its device shows beside a drawing, #6157: an FPGA its gate-level schematic and its HDL, a design project its
    // schematic, a microcontroller its program, a node that is no device (a shield) its drawing alone)
    const views = deviceViews(deviceOf(sch || file));
    // an HDL module a wizard wrote from its settings (#793): the wizard is its base, the HDL generated from it
    const wz = !sch && info ? wizardLabelOf(file) : null;
    // one row per module: its base's icon (the drawing's when it has one: its HDL is generated from it),
    // then a badge for each of its views: the drawing's first (the base's, marked), its HDL's last, named
    // by the file's language (#207, #220); a truth table's schematic, generated from it, in between (#694)
    // a C source (#1531): the C the base, its HDL generated from it; an HDL file in the other language: the preferred
    // language's badge after its own, the file translated, read-only (#2693)
    const cSrc = info && isC(file) ? file : null;
    // the row's menu, the same on its name and on every badge (#2872): the module's, or a drawing's own (one with no
    // HDL file)
    // (a drawing on a device with no HDL: its drawing's menu, #6157)
    // (a missing module's, #7940: its Remove takes its references away, no file of it)
    const missing = !info && !prim;
    // (a drawing of the bench, a module with no HDL file, #8219: the module's, its drawing's commands in it; the bench's
    // files those of the root's own folders, core/module-places.js placeOfFile's)
    const benchDrawing = drawn && views.hdl && (!drawn.includes('/') || /^(src|sim|labs)\//i.test(drawn));
    const rowMenu = e => rowContextMenu(e, () => (missing ? missingContextMenu(e, modName) : (drawn && !benchDrawing) || (sch && !views.hdl) ? viewContextMenu(e, drawn || sch) : moduleContextMenu(e, modName, file)));
    const badges = !info ? [] : cSrc ? cBadges(cSrc, info.lang, rowMenu) : [
      sch ? { text: viewBadge(sch), base: true, title: drawn || !views.hdl || cpu ? 'Open' : 'Base: its HDL is generated from it', open: () => openView(sch), context: rowMenu } : null,
      !cpu && views.gates && isTt(sch) ? { text: 'Schematic', title: 'Generated from the Boolean algebra, in its HDL logic form', open: () => openTtSchematic(sch), context: rowMenu } : null,
      // (a circuit's, #4069: drawings-circ-sch.js)
      !cpu && views.gates && isCirc(sch) ? { text: 'Schematic', title: 'Generated from the circuit, in its HDL logic form', open: () => openCircuitSchematic(sch), context: rowMenu } : null,
      // (a state diagram's: its gate-level implementation, #4910: drawings-fsm-sch.js)
      !cpu && views.gates && isFsm(sch) ? { text: 'Schematic', title: 'Its gate-level implementation: the state flip-flops and the logic in gates', open: () => openFsmSchematic(sch), context: rowMenu } : null,
      isPn(sch) ? { text: 'FSM', title: 'The state machine of the Petri net: its state space (read-only)', open: () => openPetriFsm(sch), context: rowMenu } : null,   // (#2696)
      wz ? { text: wz, base: true, title: 'Base: its HDL is generated by the wizard', open: () => openWizardModule(file), context: rowMenu } : null,
      cpu && sch ? { text: cpu, title: `The device's base language: ${cpu}`, open: () => openView(sch), context: rowMenu }
        : drawn || (sch && !views.hdl) ? null : { text: hdlBadge(info.lang, file), base: !sch && !wz, title: sch ? `Generated from the ${viewNoun(sch)}` : wz ? `Generated by the ${wz}` : 'Open', open: () => openFile(file, info.line), context: rowMenu },
      drawn || sch || wz ? null : translationBadge(file, rowMenu),
      drawn ? clashBadge(drawn) : null,
    ].filter(Boolean);
    // (no HDL in a design project, #3780; in the Library and on the bench no target language, its source's type and its
    // drawing's views kept, #7516: a device's row its language)
    badges.splice(0, badges.length, ...badges.filter(b => !inLib || b.base || !isHdlBadge(b.text)));
    // (a device's top: its [I/O Pins], I/O Pin Planning for that device and module, #8302; none on a Circuit's chip)
    const pinsAt = isTop && !noDevice(S.project) ? rowDevice(String(path), info?.file) : null;
    const pins = !isTop || noDevice(S.project) ? null : sysRow ? (pinsAt && sysRow.topOf(pinsAt) ? pinsTag({ id: pinsAt, module: modName }) : null) : pinsTag();
    const it = treeItem({
      // (its file in its tip, not on the row: its badges say what it is drawn as, #7576; a primitive's, a missing one's said)
      label, meta: info ? null : prim ? '(primitive)' : '(missing)', title: info ? (sch || file) : null, ico: isTop ? 'moduleTop' : sch ? viewIcon(sch) : cSrc ? 'file' : info ? (info.lang === 'vhdl' ? 'vhdl' : 'verilog') : prim ? 'chip' : 'err',
      cls: isTop ? 'top-mod' : !instName && depth === 0 && hasTops && !inLibrary(file) ? 'unused' : '', key: `m:${path}`, open: depth < 2, badges, tags: [...(info && inLibrary(sch || file) ? [LIBRARY_TAG] : []), ...tags, ...(pins ? [pins] : [])], module: modName, mark: info ? gitMark([sch, file]) : null, source: info ? { file: drawn || file, pair: true } : missing ? { missing: modName } : null,
      onSelect: () => select(drawn ? { type: viewKind(drawn), file: drawn, module: modName, path, instName } : { type: 'module', module: modName, file, path, instName, sch, wizard: wz }),
      // (a design project's test bench, its HDL hidden: simulated, #3780)
      onOpen: () => info && (sch ? openView(sch) : wz ? openWizardModule(file) : openFile(file, info.line)),
      onContext: rowMenu,
    });
    parentUl.append(it.li);
    // (a Library module's row its use there, #7625: its Remove takes it out of that place alone; its Library row's the module
    // everywhere, an instance in another module's none)
    if ((info && inLibrary(drawn || file)) || missing) it.row.dataset.use = libraryUse(path, inLib, it.li);   // (a missing one's too, #7940)
    if (info && !above.includes(placeOf(modName, arch))) {
      const up = [...above, placeOf(modName, arch)];
      // (a circuit's: its chips by its drawing, #8223, each IC an instance, `U1 : SN74LS04`, each virtual chip its module's
      // row, where its HDL's part modules were none of its rows, #4216: web/js/design-ics.js)
      if (isCirc(sch)) {
        const chips = circuitChips(circuitModel(sch));
        if (!chips.length) it.setLeaf();
        chipRows(it.ul, sch, chips, { treeItem, select, add: addModule, depth: depth + 1, pathOf: id => `${path}/${id}`, above: up });
        return;
      }
      // (by their names in natural order, then their modules', #3819; a circuit's part modules none, #4216)
      const kids = instanceOrder(instancesOf(info.mod, arch)).filter(k => !designState.partModules?.has(String(k.module).toLowerCase()));
      if (!kids.length) it.setLeaf();
      for (const k of kids) addModule(it.ul, k.module, k.name, depth + 1, `${path}/${k.name}`, null, up, false, [], k.arch);
    } else it.setLeaf();
  };
  // (a Circuit project's bench, its row the project's, #8223: its chips first, then its modules no chip uses, as a bench's row's)
  const benchOf = noDevice(S.project) && !sysRow && top.project ? benchChipRows(circuitModel(BENCH_PATH), roots) : roots.map(module => ({ kind: 'module', module }));
  chipRows(devItem.ul, BENCH_PATH, benchOf.filter(r => r.kind !== 'module'), { treeItem, select, add: addModule, depth: 1, pathOf: id => `chip:${id}`, inLib: true, tags: [VIRTUAL_TAG] });
  for (const r of benchOf.filter(r => r.kind === 'module')) addModule(devItem.ul, r.module, null, 0, r.module);
  // (a single device project on a Zynq board: its processing system's row, its program's files, #4686)
  const ps = !sysRow ? psBranch(treeItem, fileRow, null, select) : null;
  if (ps) devItem.ul.append(ps.li);
  // (a multi-device project's nodes, each its branch: its module's rows, its files', #5414)
  // (grouped by node, #5488: each node's folder's root modules under it, the others' under the System)
  sysRow?.fill(addModule, fileRow, f => everyMod.find(m => m.file === f)?.name, sysRow ? hierarchyOrder(viewRoots(false), null).filter(r => (!inLibrary(moduleInfo(r)?.file) || isTopName(r)) && !inBench(moduleInfo(r)?.file)) : [], cpuRow, twins ? id => hierarchyOrder(placeRoots(id, inImpl), null) : null);
  // (the bench's row, after the devices', #7429: its virtual chips, each its label : its module, then its own modules (src/) no chip uses)
  // (none a node's own, #7666: a System's circuit node's drawing in src/ is its node's row, not the bench's too)
  const nodeOwn = new Set((sysRow?.owned ?? []).flatMap(p => [everyMod.find(m => m.file === p)?.name, designState.viewModule?.[p]]).filter(Boolean));
  if (!noDevice(S.project)) benchRows(root.ul, addModule, hierarchyOrder(twins ? placeRoots(BENCH, inImpl) : viewRoots(false), null).filter(r => inBench((twins ? moduleAt(r, BENCH) : moduleInfo(r))?.file) && !nodeOwn.has(r)));
  // (the Library's row, #7429: its modules, shared by the devices and the bench, each with its uses; its [Add] a Library
  // module's; last under the project's row, after the bench's and the devices' rows, #7516)
  const libMods = (everyMod || []).filter(m => m.kind !== 'package' && inLibrary(m.file)).map(m => m.name);
  let libRow = null;
  if (libMods.length) {
    const libItem = treeItem({ label: treeName('Library'), meta: '(lib/)', ico: 'folder', open: true, key: 'library', onSelect: project.select,
      tags: [{ id: 'add', text: 'Add', title: 'Add Source…', run: () => wiz.newSourceWizard({ node: 'lib' }) }] });
    for (const m of hierarchyOrder(libMods, null)) addModule(libItem.ul, m, null, 0, m, null, [], true);
    libRow = libItem;
  }
  // (the devices' listings: of the Library's modules, and of a missing one, #7940)
  libraryUses(new Set(libMods.map(m => m.toLowerCase())), { ulOf: id => (sysRow ? sysRow.ulOf(`${id}/x`) : devItem.ul), add: addModule });
  // (a row under its file's node in a multi-device project, #5488, else under the top row)
  const under = f => sysRow?.ulOf(f) ?? devItem.ul;

  // packages, ASM charts and other files
  for (const p of lib.packages.values()) {
    const fi = S.project.files.find(f => f.path === p.file);
    if (!inView(fi?.role, false)) continue;
    const it = treeItem({ label: p.name, meta: `(${p.file.split('/').pop()})`, ico: 'vhdl', key: `pkg:${p.name}`, source: { file: p.file, pair: false }, onSelect: () => select({ type: 'file', file: p.file }), onOpen: () => openFile(p.file, p.loc?.line), onContext: e => fileContextMenu(e, p.file) });
    it.setLeaf(); under(p.file).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => drawingKind(f) === 'sch' && !designState.schOwners?.[f] && !everyMod.some(m => m.file === f))) {
    const owned = null;
    const it = treeItem({ label: f.split('/').pop(), meta: owned ? `(→ ${owned.split('/').pop()})` : '', ico: 'schematic', key: `sch:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'sch', file: f }), onOpen: () => openSch(f), onContext: e => schContextMenu(e, f) });
    it.setLeaf(); under(f).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => drawingKind(f) === 'asm' && !designState.schOwners?.[f] && !everyMod.some(m => m.file === f) && !top.owned.includes(f))) {
    const it = treeItem({ label: f.split('/').pop(), ico: 'asm', key: `asm:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'asm', file: f }), onOpen: () => openAsm(f), onContext: e => asmContextMenu(e, f) });
    it.setLeaf(); under(f).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => isTt(f) && !designState.schOwners?.[f] && !everyMod.some(m => m.file === f) && !top.owned.includes(f))) {
    const it = treeItem({ label: f.split('/').pop(), ico: 'algebra', key: `tt:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'tt', file: f }), onOpen: () => openTt(f), onContext: e => ttContextMenu(e, f) });
    it.setLeaf(); under(f).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => isFsm(f) && !designState.schOwners?.[f] && !everyMod.some(m => m.file === f) && !top.owned.includes(f))) {
    const it = treeItem({ label: f.split('/').pop(), ico: 'fsm', key: `fsm:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'fsm', file: f }), onOpen: () => openFsm(f), onContext: e => fsmContextMenu(e, f) });
    it.setLeaf(); under(f).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => isPn(f) && !designState.schOwners?.[f] && !everyMod.some(m => m.file === f) && !top.owned.includes(f))) {
    const it = treeItem({ label: f.split('/').pop(), ico: 'petri', key: `pn:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'pn', file: f }), onOpen: () => openPetri(f), onContext: e => petriContextMenu(e, f) });
    it.setLeaf(); under(f).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => isCirc(f) && !designState.schOwners?.[f] && !everyMod.some(m => m.file === f) && !top.owned.includes(f))) under(f).append(fileRow(f).li);   // (a circuit, #3897)
  // a C source whose HDL cannot be made (#2995: a C error, a blackbox refused): its row, marked, its errors in the Console;
  // [No HDL] opens the first one's file
  for (const [f, c] of Object.entries(cState.cFailed || {})) {
    if (everyMod.some(m => m.file === f)) continue;
    const at = c.diagnostics[0], menu = e => fileContextMenu(e, f);
    // (its file its tip, as a module's row's, #7576; a C file with no module named, its name its label)
    const it = treeItem({ label: c.module || f.split('/').pop(), meta: null, title: f, ico: 'err', cls: c.module && isTopName(c.module) ? 'top-mod' : '', key: `c:${f}`, source: { file: f, pair: false }, mark: gitMark([f]),
      badges: [{ text: cBadge(f), base: true, title: 'Open', open: () => openFile(f), context: menu },
        { text: 'No HDL', warn: true, title: 'Its HDL cannot be made: its errors are in the Console', open: () => openFile(at?.file || f, at?.line), context: menu }],
      onSelect: () => select({ type: 'file', file: f }), onOpen: () => openFile(f), onContext: menu });
    it.setLeaf(); under(f).append(it.li);
  }
  // files that failed to parse into any unit
  const withUnits = new Set(lib.parsed.filter(p => p.units.length).map(p => p.file));
  for (const f of S.project.files.filter(f => !withUnits.has(f.path))) {
    const it = treeItem({ label: f.path.split('/').pop(), meta: '(no units)', ico: f.lang === 'vhdl' ? 'vhdl' : 'verilog', key: `f:${f.path}`, source: { file: f.path, pair: false }, mark: gitMark([f.path]), onSelect: () => select({ type: 'file', file: f.path }), onOpen: () => openFile(f.path), onContext: e => fileContextMenu(e, f.path) });
    it.setLeaf(); under(f.path).append(it.li);
  }
  // a module defined again in another file (#1303): the library uses the last one ("module … redefined", a warning); the
  // other file's row kept, marked, so that the clash is seen and its source opened; another device's of its name is no
  // clash (#10308), nor the bench's (#9242): its own row, unmarked, its menu with its module's top and moves
  const devices = sysRow?.ids ?? (lone == null ? null : [lone]), place = f => (devices ? nodeOfPath(f, devices) ?? (inLibrary(f) ? 'lib/' : 'bench/') : null);
  const isTwin = (a, b) => !!place(a) && !!place(b) && place(a) !== place(b);
  for (const p of lib.parsed) for (const u of p.units) {
    const used = u.kind === 'module' && !u.entityOnly ? lib.modules.get(u.name) : null;
    if (!used || used === u || used.file === p.file) continue;
    const f = S.project.files.find(x => x.path === p.file);
    if (!f) continue;
    const drawn = designState.hdlToSch?.[p.file];
    const twin = isTwin(p.file, used.file);
    if (twin && (drawnRows.has(`${p.file}:${u.name}`) || !inView(f.role, false))) continue;   // (its row its own place's; a test bench the Simulation tab's, #11301)
    const name = (drawn || p.file).split('/').pop();
    const it = treeItem({ label: u.name, meta: twin ? `(${name})` : `(${name}, redefined in ${used.file.split('/').pop()})`, ico: twin ? (/\.vhdl?$/i.test(p.file) ? 'vhdl' : 'verilog') : 'warn', key: `dup:${p.file}:${u.name}`, source: { file: p.file, pair: false },
      onSelect: () => select({ type: 'file', file: p.file }), onOpen: () => (drawn ? openView(drawn) : openFile(p.file, u.loc?.line)), onContext: e => (twin ? rowContextMenu(e, x => fileContextMenu(x, p.file, { mod: u.name })) : fileContextMenu(e, p.file)) });
    it.setLeaf(); under(p.file).append(it.li);
  }
  if (wanted.size) loadFamilyPrims([...wanted]).catch(() => {});   // (not loaded, the network gone: its rows as they are)
  sysRow?.finish();   // (a node's branch with no row: a leaf, #5488)
  if (libRow) root.ul.append(libRow.li);   // (the Library's row last, #7516)
  host.append(tree);
  // restore selection (a test bench's: the Test page's tree, #1016)
  const key = panes.selKey;
  const row = key && host.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (row) markSelRow(row);
  else {
    const first = host.querySelector(`[data-key^="m:"]`);
    if (first) first.dispatchEvent(new MouseEvent('click'));
  }
  // (redrawn while the user was in it from the keyboard: the focus stays there)
  if (focused) (focused === 'badge' && host.querySelector('.row.sel .badge') || tree).focus({ preventScroll: true });
  // (its Modules under it, #7198: web/js/design-modules.js, loaded now, not at the page's start-up)
  import('./design-modules.js').then(m => m.renderModules(), () => {});
  if (!menusLoaded) menusModule().catch(() => {});   // (its menus ready before the first right-click, #7274)
}

// a Library module where a device uses it (#7492): one a device lists in its Modules and its top does not instantiate (a
// microcontroller's drawn module) a row under the device, its Library row's (tagged, its file lib/'s). `lib` the Library's
// modules (lower case); ulOf(device's id) the device's branch, add the tree's addModule
function libraryUses(lib, { ulOf, add }) {
  let m = null;
  try { m = JSON.parse(designState.viewTexts?.[BENCH_PATH] ?? ''); } catch { return; }
  const shown = (ul, name, at = '') => [...ul.querySelectorAll(`${at}.row[data-module]`)].some(r => r.dataset.module.toLowerCase() === name.toLowerCase());
  for (const p of m?.parts ?? []) {
    const id = String(p.label || p.id);
    const ul = (p.modules ?? []).length ? ulOf(id) : null;
    // (a listing of a module that is gone shown missing, tagged Library, #7940: its Remove drops it)
    // (its own row even where its instances are, missing too: theirs have no Remove)
    for (const name of ul ? p.modules.filter(x => (lib.has(String(x).toLowerCase()) ? !shown(ul, x) : !moduleInfo(x) && !shown(ul, x, ':scope > li > '))) : []) add(ul, name, null, 1, `${id}:${name}`, null, [], false, lib.has(String(name).toLowerCase()) ? [] : [LIBRARY_TAG]);
  }
}

// a Library module's row's use (#7625, web/js/ui.js removeItems): a chip of the bench's 'chip:<its label>', an instance in
// another module 'instance', its Library row's '' (the module itself), else (a device's top, a module it lists) 'node:<the
// device's id>', the row `li`'s device's
function libraryUse(path, inLib, li) {
  if (path.startsWith('chip:')) return `chip:${path.slice(5)}`;
  if (path.includes('/')) return 'instance';
  if (inLib) return '';
  for (let x = li.parentElement?.closest('li'); x; x = x.parentElement?.closest('li')) {
    const key = x.querySelector(':scope > .row')?.dataset.key ?? '';
    if (key.startsWith('node:')) return `node:${key.split(':').pop()}`;
    if (key === 'device') return `node:${deviceDir(S.project)}`;
  }
  return '';
}

// the bench's rows (#7429) under `ul`: its chips in the natural order of their labels (#8223: each IC `U1 : SN74LS04`; each
// virtual chip of a module, its label : its module, tagged Virtual, a Library module's tagged Library too), then the bench's
// own modules `own` (its root modules of src/) no chip uses; no target language, the bench has none (#7516). add the
// tree's addModule
function benchRows(ul, add, own) {
  const rows = benchChipRows(circuitModel(BENCH_PATH), own);
  chipRows(ul, BENCH_PATH, rows.filter(r => r.kind !== 'module'), { treeItem, select, add, depth: 1, pathOf: id => `chip:${id}`, inLib: true, tags: [VIRTUAL_TAG] });
  for (const r of rows.filter(r => r.kind === 'module')) add(ul, r.module, null, 0, `bench:${r.module}`, null, [], true);
}

// a drawing without its HDL file because a file is in the way (#230): a warning badge, its tip says
// why; a click resolves it (Generate HDL File…)
// a file's row of its own: a circuit's drawing (#3897), or a System node's file (a firmware, #5414): a plain file's
function fileRow(f) {
  const it = isCirc(f)
    ? treeItem({ label: f.split('/').pop(), ico: 'circuit', key: `circ:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'circ', file: f }), onOpen: () => openCircuit(f), onContext: e => circuitContextMenu(e, f) })
    : treeItem({ label: f.split('/').pop(), ico: fileKind(f).icon, title: fileKind(f).tip, key: `nf:${f}`, source: { file: f, pair: false }, mark: gitMark([f]), onSelect: () => select({ type: 'file', file: f }), onOpen: () => openFile(f), onContext: e => fileContextMenu(e, f) });   // (opened by a double-click, its kind's icon and tip: #6125, #6126)
  it.setLeaf();
  return it;
}

// a drawing in a System's CPU node (#5486, design-cpu.js): its module's name, its drawing's badge, its node's language's
// (its module the name the moves know it by, its file's, #7803: dragged out of its node, Move to ▸ in its menu)
function cpuRow(f, lang, node) {
  const mod = f.split('/').pop().replace(/\.\w+\.json$/i, '');
  const menu = e => cpuDrawingMenu(e, f, mod);
  const badges = cpuBadges(f, { lang, node, badge: viewBadge(f), noun: viewNoun(f), open: () => openView(f), openCode: c => openFile(c), menu });
  const it = treeItem({ label: cpuModule(f), meta: null, title: f, ico: viewIcon(f),   // (its file its tip, #7576)
    key: `cpu:${f}`, module: mod, source: { file: f, pair: true }, badges, mark: gitMark([f]), onSelect: () => select({ type: viewKind(f), file: f }), onOpen: () => openView(f), onContext: menu });
  it.setLeaf();
  return it;
}

function clashBadge(f) {
  const c = syncState.hdlClash?.[f];
  return c ? { text: 'No HDL', warn: true, title: clashTip(c), open: () => resolveHdlClash(f), context: e => viewContextMenu(e, f) } : null;
}

// the view a module of an HDL file is synchronized with: only the module that drawing makes, not the
// other modules of its file (a schematic's blocks, #175, are plain HDL modules, #207)
/** A module's badges as its Design row has them ({ text, base }: the drawing's first, a truth table's schematic, a wizard's,
 *  its HDL's last; the base marked): Simulate's tree shows them too (#1316). */
export function moduleBadges(name, of = null) {
  const info = moduleOf(name, of);
  if (!info) return [];
  const drawn = VIEW_RE.test(info.file) ? info.file : null;
  const sch = drawn || viewOfModule(info.name, info.file);
  const wz = !sch ? wizardLabelOf(info.file) : null;
  if (isC(info.file)) return [{ text: cBadge(info.file), base: true }, ...(cSequential(info.file) ? [{ text: 'ASM' }] : []), { text: hdlBadge(info.lang) }];   // (#1531, #1575)
  const views = deviceViews(fileDevices()(sch || info.file));   // (its device's, #6157)
  return [sch ? { text: viewBadge(sch), base: true } : null, views.gates && (isTt(sch) || isCirc(sch)) ? { text: 'Schematic' } : null, isPn(sch) ? { text: 'FSM' } : null, wz ? { text: wz, base: true } : null,
    drawn || (sch && !views.hdl) ? null : { text: hdlBadge(info.lang, info.file), base: !sch && !wz }].filter(Boolean);
}
/** A module's source opened as its Design row's double-click opens it: its drawing, its wizard, else its HDL (SSim's Go
 *  To Source in the Tasks interface, #1385); `of` its row's file, or a file of its place's (#11301: several places with one
 *  of that name), as moduleBadges'. */
export function openModuleSource(name, of = null) {
  const info = moduleOf(name, of);
  if (!info) return;
  const drawn = VIEW_RE.test(info.file) ? info.file : null;
  const sch = drawn || viewOfModule(info.name, info.file);
  const wz = !sch ? wizardLabelOf(info.file) : null;
  return sch ? openView(sch) : wz ? openWizardModule(info.file) : openFile(info.file, info.line);
}
export function viewOfModule(name, file) {
  const v = designState.hdlToSch?.[file];
  if (!v) return null;
  const mods = everyModule().filter(m => m.file === file && m.kind !== 'package').map(m => ({ name: m.name, instances: instancesOf(m.mod).map(i => i.module) }));
  return String(drawnModule(mods, designState.viewModule?.[v])).toLowerCase() === String(name).toLowerCase() ? v : null;
}

// badges: the views of a module ({ text, base, title, open, context }), after its name: a click opens
// that view, a right-click shows its commands; the base's is marked. Tab reaches the selected row's badges.
// mark: git's (#3195, web/js/git.js gitMark): M changed, N new, C in conflict since the last commit, at the row's end
// source: the file a row stands for ({ file, pair }: Remove from Project's, a module's drawing with its HDL file when pair),
// in a selection of several rows (#5720, design-select.js)
// a Library module's tag, on its row and on each of its uses (#7428: lib/, shared by the devices and the bench that list it)
const LIBRARY_TAG = { id: 'library', text: 'Library', title: 'A Library module (lib/): one file, shared by the devices and the bench that list it' };
const VIRTUAL_TAG = { id: 'virtual', text: 'Virtual', title: 'A virtual chip of the bench: its module simulated on the bench, no device\'s' };

export function treeItem({ label, meta, ico, title = null, open = false, onSelect, onOpen, onContext, cls = '', key, badges = [], tags = [], module = null, mark = null, source = null }) {
  // (a tree's item, #4761: its row the selection, said by the tree's aria-activedescendant; expanded or not, when it has
  // items under it)
  const li = h('li', { role: 'treeitem', id: `tree-item-${++treeIds}`, 'aria-selected': 'false' });
  // what the user collapsed / expanded is remembered across redraws
  if (key && panes.treeOpen.has(key)) open = panes.treeOpen.get(key);
  const tw = h('span', { class: 'twisty', 'aria-hidden': 'true' }, open ? '▾' : '▸');
  // (its badges and its meta: drawn as the tasks' trees draw theirs, #7660: web/js/tree-badges.js)
  const views = rowBadges(badges, { pick: () => selectRow(row, key, onSelect),
    context: (e, b) => { if (inSelection(row)) return selectionMenu(e, row); selectRow(row, key, onSelect); b.context(e); } });
  // (a device's row: its [Add Source], #5873, #6417: Add Source for that device)
  const acts = tags.map(t => {
    // (an informative tag, nothing to run, the Library's: a note, outlined, no button, #7516)
    if (!t.run) return h('span', { class: 'row-tag row-note', title: t.title, 'data-tag': t.id }, t.text);
    const el = h('button', { type: 'button', class: 'row-tag', tabindex: '-1', title: t.title, 'data-tag': t.id }, t.text);
    el.addEventListener('click', e => { e.stopPropagation(); selectRow(row, key, onSelect); throughGate(t.title, t.run); });
    el.addEventListener('dblclick', e => e.stopPropagation());
    return el;
  });
  // (the badges next to the name, the file in brackets last: in a narrow pane it gives way first)
  // (a module's row: its module's name, which a link's top= selects, #2871)
  // (title: the row's tip, a file's kind, #6126)
  const row = h('div', { class: `row ${cls}`, 'data-key': key, ...(module ? { 'data-module': module } : {}), ...(title ? { title } : {}) }, tw, icon(ico), h('span', { class: 'lbl' }, label),
    views, rowMeta(meta),
    acts.length ? h('span', { class: 'row-tags' }, acts) : null,
    mark ? h('span', { class: `git-mark git-${mark.state}`, title: mark.title }, mark.text) : null);
  const ul = h('ul', { role: 'group' });
  if (!open) ul.hidden = true;
  li.append(row, ul);
  // (expanded or not: once it has items under it)
  new MutationObserver(() => expanded()).observe(ul, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  const expanded = () => { if (ul.childElementCount) li.setAttribute('aria-expanded', String(!ul.hidden)); else li.removeAttribute('aria-expanded'); };
  tw.addEventListener('click', e => {
    e.stopPropagation();
    ul.hidden = !ul.hidden;
    tw.textContent = ul.hidden ? '▸' : '▾';
    if (key) panes.treeOpen.set(key, !ul.hidden);
  });
  tw.addEventListener('dblclick', e => e.stopPropagation());
  row.source = source;
  row.openIt = onOpen;
  row.selectKept = () => selectRow(row, key, onSelect, true);
  // (Ctrl / Cmd, Shift: the selection of several rows, #5720)
  row.addEventListener('click', e => { if (!multiClick(e, row, r => r.selectKept())) selectRow(row, key, onSelect); });
  // (what it opens kept, for Enter's document to take the keyboard, #5300)
  row.addEventListener('dblclick', () => { row.opening = onOpen ? onOpen() : null; if (!onOpen && ul.childElementCount) tw.click(); });
  row.addEventListener('contextmenu', e => { e.preventDefault(); if (inSelection(row)) return selectionMenu(e, row); row.click(); onContext?.(e); });
  longPressMenu(row);   // (its badges' menus too: a touch's long press, #263)
  return { li, ul, row, setLeaf() { tw.textContent = ''; } };
}
let treeIds = 0;
// (keep: the selection of several rows kept, the row its current one, #5720)
function selectRow(row, key, onSelect, keep = false) {
  if (!keep) selectOne(row);
  markSelRow(row);
  if (row.closest('#hier')) panes.selKey = key;
  onSelect?.();
}
function markSelRow(row) {
  const tree = row.closest('.tree');
  tree?.querySelectorAll('.row.sel').forEach(r => { r.classList.remove('sel'); r.parentElement.setAttribute('aria-selected', 'false'); });
  tree?.querySelectorAll('.badge[tabindex="0"]').forEach(b => b.setAttribute('tabindex', '-1'));
  row.classList.add('sel');
  row.parentElement.setAttribute('aria-selected', 'true');
  if (tree && row.parentElement.id) tree.setAttribute('aria-activedescendant', row.parentElement.id);
  row.querySelectorAll('.badge').forEach(b => b.setAttribute('tabindex', '0'));
  paint(tree);
}

// The Design tree from the keyboard (it takes the focus): ↑ / ↓ select, → / ← expand / collapse (←
// on a collapsed or leaf row: its parent), Enter opens (as a double-click; its document takes the keyboard, #5300), the context-menu key or
// Shift+F10 shows the row's menu, Tab reaches the selected row's badges (Enter opens that view); Esc takes a selection of
// several rows back to one, Delete removes the selection, or the row, from the project (#5720).
function treeKeys(e) {
  if (e.target.closest?.('.badge') || e.altKey || e.ctrlKey || e.metaKey) return;
  const tree = e.currentTarget;
  // (Esc: the selection back to one row; Delete: Remove from Project of the selection, #5720)
  if (selectionKeys(e, tree, tree.querySelector('.row.sel'))) { e.preventDefault(); return; }
  // (Enter: its document takes the keyboard, #5300)
  treeMove(e, tree, cur => openFocused(() => { cur.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return cur.opening; }, tree));
}

export function select(sel) {
  panes.sel = sel;
  renderProcesses();
  syncFpgaView(sel);
}

// Test Bench Wizard (loaded on first use)
export async function testBench(mod, file = null) {
  const { testBenchWizard } = await import('./tbwizard.js');
  return testBenchWizard({ module: mod, file });
}

// is a source of association `role` part of the view? design = both views ("All"),
// sim = simulation only, impl = implementation only (synthesis, not simulated)
export function inView(role, sim) {
  if (role === 'sim') return sim;
  if (role === 'impl') return !sim;
  return true;
}

// Set as Top Module, or on the top module Unset as Top Module (#1220): the project has no top then; in the one design
// tree whatever the view a test bench made left (#6161); none for a drawing (`file`) on a device with no top: a
// microcontroller's, a node that is no device (#6157); a device's top in a multi-device project (`file` its module's or its
// drawing's): Unset as Top Module of that device's (#7533)
export const topMenuItem = (mod, set, file = null, node = rowNode) => (file && !deviceViews(fileDevices()(file)).gates ? null
  : mod && S.project?.top && mod.toLowerCase() === S.project.top.toLowerCase()
    ? { label: 'Unset as Top Module', action: () => unsetTop() }
    : isDeviceTop(mod, file ?? moduleInfo(mod)?.file, node) ? { label: 'Unset as Top Module', action: () => unsetTop(mod, file ?? moduleInfo(mod)?.file, node) }
    : { label: 'Set as Top Module', action: async () => { topNode = node; try { return await set(); } finally { topNode = null; } } });
// the device whose Design pane row's menu is open (#8228: its Set / Unset as Top Module that device's, a Library module's
// file being no device's folder), while the menu is made; the one its Set as Top Module chose, until setTop reads it
let rowNode = null, topNode = null;
// a row's menu (made by menu(e)), its row's device known to its Set / Unset as Top Module (#8228)
function rowContextMenu(e, menu) {
  rowNode = devicesInFolders() && menusLoaded ? menusLoaded.deviceOfRow(e?.target) : null;   // (design-menus.js's, loaded with the pane)
  try { return menu(e); } finally { rowNode = null; }
}
/** The device of the Design pane's selected row in a bench of several (#11302: the menu bar's and the search box's commands are its):
 *  a device's own row, its folder's file, else the branch the row is in (a Library module's); null: none, or one device alone. */
export function selectedDevice() {
  const s = panes.sel;
  if (!s || !devicesInFolders()) return null;
  if (s.type === 'node') return s.node;
  const own = s.file ? nodeOfPath(s.file, projectNodes().map((n) => n.id)) : null, row = own ? null : document.querySelector('#hier .row.sel');
  return own ?? (row && (row.dataset.module ?? null) === (s.module ?? null) ? menusLoaded?.deviceOfRow(row) ?? null : null);
}
/** Unset as Top Module (#1220): the project's top, or a device's (web/js/project-top-ui.js, loaded on first use, #8258). */
export const unsetTop = async (...a) => (await import('./project-top-ui.js')).unsetTop(...a);

// the Files page's: Add to Project… (the folder's files not in the project) and Add Copy to Project…, its bar's before
// #5939 (`free`: none of the first, a file not in the project having its own Add to Project)
export const filesPageItems = ({ free = true } = {}) => ['-', free ? { label: 'Add to Project…', action: () => addFromFolderDialog() } : null,
  { label: 'Add Copy to Project…', command: 'Add Copy to Project', action: () => wiz.addSourceDialog() }].filter(Boolean);

/** Set as Top Module of the module `mod` (web/js/project-top-ui.js, loaded on first use, #8258); its row's device the
 *  one its menu's Set as Top Module chose (#8228). */
export async function setTop(mod, sim = designState.view === 'sim', node = null, file = null) {   // (file: its row's, #11302)
  node ??= topNode; topNode = null;   // (its row's device, #8228)
  return (await import('./project-top-ui.js')).setTop(mod, sim, node, file);
}

// project.json saved one save at a time, in the order asked (#593): two saves in flight together (the stimuli
// save at each click) could reach the server in the other order, an older project written last. A save's answer
// replaces S.project only when no later save waits and S.project is still the one sent: the later save sends
// S.project as it is then, and the answer of an earlier one would lose the changes made meanwhile.
let projectSaves = Promise.resolve(), projectSavesWaiting = 0, projectSavesAsked = 0;
export function saveProjectJson() {
  projectSavesWaiting++; projectSavesAsked++;
  const run = async () => {
    projectSavesWaiting--;
    const pj = S.project;
    const saved = await api.saveProject(pj.name, pj);
    if (!projectSavesWaiting && S.project === pj) S.project = saved;
  };
  return (projectSaves = projectSaves.then(run, run));
}
/** The saves asked so far done, or failed, which their askers say (a reload reads the project after them, #2281, #9369). */
export const projectSaved = () => projectSaves.catch(() => {});
/** How many saves were asked so far: a reload reads the project again when one was asked while it read (#7982). */
export const projectSavesCount = () => projectSavesAsked;

// Remove from Project (design-remove.js): the file stays in the project folder (as in ISE), or is deleted too (#5720);
// Undo / Add to Project bring it back. HDL files leave the file list; other files (diagrams, tables, UCF) are listed in
// project.excluded so that the project ignores them.
// project-list changes (remove / undo / add) run one at a time: an Undo clicked while the removal
// is still being saved waits for it
export function serialOp(fn) {
  const run = () => fn();
  filesState.opChain = (filesState.opChain || Promise.resolve()).then(run, run);
  return filesState.opChain;
}

/** Remove from Project of one file (the Files view's: a drawing's HDL file alone leaves the drawing a module by itself,
 *  [No HDL], #231; a drawing alone leaves its HDL file a plain HDL module): asked first, kept or deleted (#5720,
 *  design-remove.js). */
const removeSources = (...a) => import('./design-remove.js').then(m => m.removeSources(...a));   // (loaded when used, #8302)
export const removeFile = (file, how = null) => removeSources([removal(file, false)], how);
// Remove from Project of a module in the Design pane (its row, its badges): a drawing and its HDL file,
// generated from it (#207, #220), leave the project together, one command (one Undo brings both back,
// linked as before, #234).
// (`use`: a Library module's use, its row's place, #7625: removed from there alone)
export const removeModule = (file, how = null, use = null) => removeSources([{ ...removal(file), use }], how);
