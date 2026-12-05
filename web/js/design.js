// The Design pane (#405: out of app.js): the hierarchy of the sources in the Implementation or Simulation view, its
// selection and keys, the context menus of the project, its modules and its files, Set as Top Module, removing a
// source, and saving the project's settings (silinx.json) one save at a time.
import { api } from './api.js';
import { icon } from './icons.js';
import { h, confirmDlg, dialog, popupMenu, longPressMenu } from './ui.js';
import * as wiz from './wizards.js';
import { drawnModule } from '/core/view-hdl.js';
import { hierarchyOrder, instanceOrder } from '/core/hier-order.js';
import { isUnisimPrimitive } from '/core/unisim-names.js';
import { S, addToProject, closeDoc, fixMissingTops, instancesOf, moduleInfo, openFile, syncFpgaView,
  viewRoots } from './app.js';
import { appLog, commandInfo, log, uiLog } from './console.js';
import { closeProject, reloadProject } from './project.js';
import { checkUcfFile } from './implement.js';
import { asmContextMenu, clashTip, convertToAsm, convertToFsm, convertToSchematic, fsmContextMenu, openAsm, openFsm,
  isPn, isTt, isCirc, isFsm, openCircuit, openCircuitSchematic, openFsmSchematic, circuitContextMenu, openPetri, openPetriFsm, openSch, openTt, openTtSchematic, openView, petriContextMenu, resolveHdlClash, schContextMenu, drawingCommands,
  ttContextMenu, viewBadge, viewContextMenu, viewIcon, viewKind, viewNoun } from './drawings.js';
import { checkFileSyntax, checkSyntax, markStale, renderProcesses, saveAll } from './processes.js';
import { openSchematic, runSimulation } from './viewers.js';
import { renameDialog } from './rename.js';
import { openWizardModule, wizardLabelOf } from './wizard-modules.js';
import { cBadge, cBadges, cSequential, isC } from './c-source.js';
import { translationBadge } from './translation.js';
import { gitMark, gitMenuItems, gitStartItems, hasGit } from './git.js';
import { checkLabel, designOnly, hdlBadge, shownFiles, withoutHdlBadges } from './design-only.js';
import { editorItem, projectEditorItem } from './open-editor.js';
import { hdlSideFile } from '/core/project-kind.js';
import { topRefusal } from '/core/project-entries.js';
import { fileKind } from './file-kind-icons.js';
import { renderFlowFiles } from './tasks-flow-files.js';
import { compositionOf, compositionRows } from './design-comp.js';
import { syncState } from './state-sync.js';
import { cState } from './state-c.js';
import { panes } from './state-panes.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { docsState } from './state-docs.js';
import { openFocused } from './doc-focus.js';
import { inSelection, multiClick, paint, selectionKeys, selectionMenu, selectOne } from './design-select.js';
import { removal, removeSources } from './design-remove.js';

import { systemProject, systemTop, shownSystem, topRow, psBranch, fileDevices } from './design-system.js';
import { deviceViews } from '/core/source-types.js';
import { checkItem, deviceMenu } from './device-menu.js';
import { cpuBadges, cpuModule } from './design-cpu.js';
import { isSystemFile } from '/core/system-doc.js';
import { inCpuNode } from '/core/drawing-code.js';
import { systemsOn } from '/core/build-channel.js';
import { CONSTRAINTS_FILE } from '/core/flow-files.js';
import { following } from './collab-state.js';
const $ = id => document.getElementById(id);
// the Silinx interface (#799): one tree, no views: the design (as the Implementation view shows it); the test
// benches Simulate's (its Simulation, #1161); no constraints (#1250: the Files page, Implement's and Emulate's Files
// pages have them, #4609)

export function renderHierarchy() {
  const host = $('hier');
  const focused = host.contains(document.activeElement) ? (document.activeElement.closest('.badge') ? 'badge' : 'tree') : null;
  host.innerHTML = '';
  // (the Silinx interface's Implement and Emulate Files page, #4609)
  renderFlowFiles();
  // (no project: nothing, its Design page is not shown then: the Start page's New Project and Open Project, #5284)
  if (!S.project) return;
  const pj = S.project;
  const tree = h('ul', { class: 'tree', role: 'tree', tabindex: '0', 'aria-label': 'Design hierarchy', onkeydown: treeKeys });
  const dev = `${pj.device.part}${pj.device.speed}-${pj.device.package}`;
  const mark = gitMark(filesState.git ? filesState.git.files.map(f => f.path) : []);
  // (the top row from the project's nodes, #5443: a design and simulation project's Design, #3780, its drawings and test
  // benches under it; an FPGA project's device; a multi-device project's System row, its nodes' branches, #4700, #5414)
  // (the device's row: its own menu, #5878: Add Source… (#6417), I/O Pin Planning, Check Design, web/js/device-menu.js)
  // (a project is its bench, #6834: its bench's row the project's, named after it, its menu the project's)
  const project = { name: pj.name, mark, select: () => select({ type: 'project' }), as: s => select(s), menu: (e, extra) => projectContextMenu(e, extra) };
  const top = topRow(treeItem, select, { dev, menu: e => deviceMenu(e, { pins: false }), project });
  const sysRow = top.fill ? top : null, devItem = top.item;
  const root = top.project ? top.outer ?? top.item : treeItem({ label: pj.name, ico: 'project', open: true, mark, onSelect: project.select, key: 'project', onContext: e => projectContextMenu(e) });
  tree.append(root.li);
  if (!top.project) root.ul.append((top.outer ?? devItem).li);

  // (not compiled yet: an empty library, #6082: a follower's page draws the owner's tree while its project, opened, is not
  // compiled yet; the compile draws it again)
  const lib = designState.lib ?? { packages: new Map(), parsed: [], modules: new Map() };
  const topName = pj.top;
  // (a multi-device project's: each FPGA node's top module, #5583)
  const isTopName = n => (!!topName && String(n).toLowerCase() === String(topName).toLowerCase()) || !!sysRow?.tops?.has(String(n).toLowerCase());
  // (the top first, then in natural order: x_2 before x_10, #3819)
  // (the bench none of them, its top row's, #6834)
  const roots = sysRow ? [] : hierarchyOrder(viewRoots(false), topName).filter(r => !top.owned.includes(moduleInfo(r)?.file));
  // (a source's kind of device, its node's: the views its drawing shows beside it, #6157)
  const deviceOf = fileDevices();
  // (cpu: a CPU node's base language's name, #5488: its drawing's last badge that language's, not its HDL's, and no
  // hardware view of it, a schematic; its code is generated from it by #5486)
  // (above: the modules above it, #7195: no depth limit, a module that holds itself a leaf where it comes back)
  const addModule = (parentUl, modName, instName, depth, path, cpu = null, above = []) => {
    const info = moduleInfo(modName);
    // a device primitive (#4188): the device's, a leaf, not a module missing from the project
    const prim = !info && isUnisimPrimitive(modName);
    if (prim) modName = String(modName).toUpperCase();
    const isTop = !instName && isTopName(modName);   // (the root's row only: the top's instances are plain rows, #2877)
    // (a palette symbol's block, its HDL generated: shown as its composition, #4984)
    const blk = instName && compositionOf(info);
    if (blk && !blk.comp) return;   // (an atomic symbol's, a flip-flop's: no row, as a gate, #5033)
    if (blk) { compositionRows(parentUl, { blk, instName, path, depth, treeItem, select: () => select({ type: 'module', module: modName, file: info.file, path, instName }) }); return; }
    const file = info?.file || '?';
    // "label - module" like ISE; just the name when the instance is labelled with the module name
    const label = instName && instName.toLowerCase() !== String(modName).toLowerCase() ? `${instName} - ${modName}` : modName;
    // a drawn source without an HDL file (#177): the module is the drawing itself
    const drawn = info && /\.(sch|asm|tt|bool|fsm|pn|circ|regs)\.json$/.test(file) ? file : null;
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
    const rowMenu = e => (drawn || (sch && !views.hdl && !designOnly()) ? viewContextMenu(e, drawn || sch) : moduleContextMenu(e, modName, file));
    const badges = !info ? [] : cSrc ? cBadges(cSrc, info.lang, rowMenu) : [
      sch ? { text: viewBadge(sch), base: true, title: drawn || !views.hdl || cpu ? 'Open' : 'Base: its HDL is generated from it', open: () => openView(sch), context: rowMenu } : null,
      !cpu && views.gates && isTt(sch) ? { text: 'Schematic', title: designOnly() ? 'Generated from the Boolean algebra' : 'Generated from the Boolean algebra, in its HDL logic form', open: () => openTtSchematic(sch), context: rowMenu } : null,
      // (a circuit's, #4069: drawings-circ-sch.js)
      !cpu && views.gates && isCirc(sch) ? { text: 'Schematic', title: designOnly() ? 'Generated from the circuit' : 'Generated from the circuit, in its HDL logic form', open: () => openCircuitSchematic(sch), context: rowMenu } : null,
      // (a state diagram's: its gate-level implementation, #4910: drawings-fsm-sch.js)
      !cpu && views.gates && isFsm(sch) ? { text: 'Schematic', title: 'Its gate-level implementation: the state flip-flops and the logic in gates', open: () => openFsmSchematic(sch), context: rowMenu } : null,
      isPn(sch) ? { text: 'FSM', title: 'The state machine of the Petri net: its state space (read-only)', open: () => openPetriFsm(sch), context: rowMenu } : null,   // (#2696)
      wz ? { text: wz, base: true, title: 'Base: its HDL is generated by the wizard', open: () => openWizardModule(file), context: rowMenu } : null,
      cpu && sch ? { text: cpu, title: `The node's base language: ${cpu}`, open: () => openView(sch), context: rowMenu }
        : drawn || (sch && !views.hdl) ? null : { text: hdlBadge(info.lang, file), base: !sch && !wz, title: sch ? `Generated from the ${viewNoun(sch)}` : wz ? `Generated by the ${wz}` : 'Open', open: () => openFile(file, info.line), context: rowMenu },
      drawn || sch || wz ? null : translationBadge(file, rowMenu),
      drawn ? clashBadge(drawn) : null,
    ].filter(Boolean);
    badges.splice(0, badges.length, ...withoutHdlBadges(badges));   // (no HDL in a design project, #3780)
    const it = treeItem({
      label, meta: info ? `(${(sch || file).split('/').pop()})` : prim ? '(primitive)' : '(missing)', ico: isTop ? 'moduleTop' : sch ? viewIcon(sch) : cSrc ? 'file' : info ? (info.lang === 'vhdl' ? 'vhdl' : 'verilog') : prim ? 'chip' : 'err',
      cls: isTop ? 'top-mod' : '', key: `m:${path}`, open: depth < 2, badges, module: modName, mark: info ? gitMark([sch, file]) : null, source: info ? { file: drawn || file, pair: true } : null,
      onSelect: () => select(drawn ? { type: viewKind(drawn), file: drawn, module: modName, path, instName } : { type: 'module', module: modName, file, path, instName, sch, wizard: wz }),
      // (a design project's test bench, its HDL hidden: simulated, #3780)
      onOpen: () => info && (sch ? openView(sch) : wz ? openWizardModule(file) : designOnly() ? runSimulation(modName) : openFile(file, info.line)),
      onContext: rowMenu,
    });
    parentUl.append(it.li);
    if (info && !above.includes(String(modName).toLowerCase())) {
      // (by their names in natural order, then their modules', #3819; a circuit's ICs none of its rows, #4216)
      const kids = instanceOrder(instancesOf(info.mod)).filter(k => !designState.partModules?.has(String(k.module).toLowerCase()));
      if (!kids.length) it.setLeaf();
      for (const k of kids) addModule(it.ul, k.module, k.name, depth + 1, `${path}/${k.name}`, null, [...above, String(modName).toLowerCase()]);
    } else it.setLeaf();
  };
  for (const r of roots) addModule(devItem.ul, r, null, 0, r);
  // (a single device project on a Zynq board: its processing system's row, its program's files, #4686)
  const ps = !sysRow ? psBranch(treeItem, fileRow, null, select) : null;
  if (ps) devItem.ul.append(ps.li);
  // (a multi-device project's nodes, each its branch: its module's rows, its files', #5414)
  // (grouped by node, #5488: each node's folder's root modules under it, the others' under the System)
  sysRow?.fill(addModule, fileRow, f => designState.modules.find(m => m.file === f)?.name, sysRow ? hierarchyOrder(viewRoots(false), null) : [], cpuRow);
  // (a row under its file's node in a multi-device project, #5488, else under the top row)
  const under = f => sysRow?.ulOf(f) ?? devItem.ul;

  // packages, ASM charts and other files
  for (const p of lib.packages.values()) {
    const fi = S.project.files.find(f => f.path === p.file);
    if (!inView(fi?.role, false)) continue;
    const it = treeItem({ label: p.name, meta: `(${p.file.split('/').pop()})`, ico: 'vhdl', key: `pkg:${p.name}`, source: { file: p.file, pair: false }, onSelect: () => select({ type: 'file', file: p.file }), onOpen: () => openFile(p.file, p.loc?.line), onContext: e => fileContextMenu(e, p.file) });
    it.setLeaf(); under(p.file).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => /\.sch\.json$/.test(f) && !designState.schOwners?.[f] && !designState.modules.some(m => m.file === f))) {
    const owned = null;
    const it = treeItem({ label: f.split('/').pop(), meta: owned ? `(→ ${owned.split('/').pop()})` : '', ico: 'schematic', key: `sch:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'sch', file: f }), onOpen: () => openSch(f), onContext: e => schContextMenu(e, f) });
    it.setLeaf(); under(f).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => /\.asm\.json$/.test(f) && !designState.schOwners?.[f] && !designState.modules.some(m => m.file === f) && !top.owned.includes(f))) {
    const it = treeItem({ label: f.split('/').pop(), ico: 'asm', key: `asm:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'asm', file: f }), onOpen: () => openAsm(f), onContext: e => asmContextMenu(e, f) });
    it.setLeaf(); under(f).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => /\.(tt|bool)\.json$/.test(f) && !designState.schOwners?.[f] && !designState.modules.some(m => m.file === f) && !top.owned.includes(f))) {
    const it = treeItem({ label: f.split('/').pop(), ico: 'algebra', key: `tt:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'tt', file: f }), onOpen: () => openTt(f), onContext: e => ttContextMenu(e, f) });
    it.setLeaf(); under(f).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => /\.fsm\.json$/.test(f) && !designState.schOwners?.[f] && !designState.modules.some(m => m.file === f) && !top.owned.includes(f))) {
    const it = treeItem({ label: f.split('/').pop(), ico: 'fsm', key: `fsm:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'fsm', file: f }), onOpen: () => openFsm(f), onContext: e => fsmContextMenu(e, f) });
    it.setLeaf(); under(f).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => /\.pn\.json$/.test(f) && !designState.schOwners?.[f] && !designState.modules.some(m => m.file === f) && !top.owned.includes(f))) {
    const it = treeItem({ label: f.split('/').pop(), ico: 'petri', key: `pn:${f}`, source: { file: f, pair: true }, badges: [clashBadge(f)].filter(Boolean), mark: gitMark([f]), onSelect: () => select({ type: 'pn', file: f }), onOpen: () => openPetri(f), onContext: e => petriContextMenu(e, f) });
    it.setLeaf(); under(f).append(it.li);
  }
  for (const f of (filesState.fileTree || []).filter(f => isCirc(f) && !designState.schOwners?.[f] && !designState.modules.some(m => m.file === f) && !top.owned.includes(f))) under(f).append(fileRow(f).li);   // (a circuit, #3897)
  // a C source whose HDL cannot be made (#2995: a C error, a blackbox refused): its row, marked, its errors in the Console;
  // [No HDL] opens the first one's file
  for (const [f, c] of Object.entries(cState.cFailed || {})) {
    if (designState.modules.some(m => m.file === f)) continue;
    const at = c.diagnostics[0], menu = e => fileContextMenu(e, f);
    const it = treeItem({ label: c.module || f.split('/').pop(), meta: `(${f.split('/').pop()})`, ico: 'err', cls: c.module && isTopName(c.module) ? 'top-mod' : '', key: `c:${f}`, source: { file: f, pair: false }, mark: gitMark([f]),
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
  // other file's row kept, marked, so that the clash is seen and its source opened
  for (const p of lib.parsed) for (const u of p.units) {
    const used = u.kind === 'module' && !u.entityOnly ? lib.modules.get(u.name) : null;
    if (!used || used === u || used.file === p.file) continue;
    const f = S.project.files.find(x => x.path === p.file);
    if (!f) continue;
    const drawn = designState.hdlToSch?.[p.file];
    const it = treeItem({ label: u.name, meta: `(${(drawn || p.file).split('/').pop()}, redefined in ${used.file.split('/').pop()})`, ico: 'warn', key: `dup:${p.file}:${u.name}`, source: { file: p.file, pair: false },
      onSelect: () => select({ type: 'file', file: p.file }), onOpen: () => (drawn ? openView(drawn) : openFile(p.file, u.loc?.line)), onContext: e => fileContextMenu(e, p.file) });
    it.setLeaf(); under(p.file).append(it.li);
  }
  sysRow?.finish();   // (a node's branch with no row: a leaf, #5488)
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
function cpuRow(f, lang, node) {
  const menu = e => viewContextMenu(e, f);
  const badges = cpuBadges(f, { lang, node, badge: viewBadge(f), noun: viewNoun(f), open: () => openView(f), openCode: c => openFile(c), menu });
  const it = treeItem({ label: cpuModule(f), meta: `(${f.split('/').pop()})`, ico: viewIcon(f), key: `cpu:${f}`, source: { file: f, pair: true }, badges, mark: gitMark([f]), onSelect: () => select({ type: viewKind(f), file: f }), onOpen: () => openView(f), onContext: menu });
  it.setLeaf();
  return it;
}

function clashBadge(f) {
  const c = syncState.hdlClash?.[f];
  return c ? { text: designOnly() ? 'Not made' : 'No HDL', warn: true, title: clashTip(c), open: () => resolveHdlClash(f), context: e => viewContextMenu(e, f) } : null;
}

// the view a module of an HDL file is synchronized with: only the module that drawing makes, not the
// other modules of its file (a schematic's blocks, #175, are plain HDL modules, #207)
/** A module's badges as its Design row has them ({ text, base }: the drawing's first, a truth table's schematic, a wizard's,
 *  its HDL's last; the base marked): Simulate's tree shows them too (#1316). */
export function moduleBadges(name) {
  const info = moduleInfo(name);
  if (!info) return [];
  const drawn = /\.(sch|asm|tt|bool|fsm|pn|circ|regs)\.json$/.test(info.file) ? info.file : null;
  const sch = drawn || viewOfModule(info.name, info.file);
  const wz = !sch ? wizardLabelOf(info.file) : null;
  if (isC(info.file)) return [{ text: cBadge(info.file), base: true }, ...(cSequential(info.file) ? [{ text: 'ASM' }] : []), { text: hdlBadge(info.lang) }];   // (#1531, #1575)
  const views = deviceViews(fileDevices()(sch || info.file));   // (its device's, #6157)
  return withoutHdlBadges([sch ? { text: viewBadge(sch), base: true } : null, views.gates && (isTt(sch) || isCirc(sch)) ? { text: 'Schematic' } : null, isPn(sch) ? { text: 'FSM' } : null, wz ? { text: wz, base: true } : null,
    drawn || (sch && !views.hdl) ? null : { text: hdlBadge(info.lang, info.file), base: !sch && !wz }].filter(Boolean));
}
/** A module's source opened as its Design row's double-click opens it: its drawing, its wizard, else its HDL (SSim's Go
 *  To Source in the Tasks interface, #1385). */
export function openModuleSource(name) {
  const info = moduleInfo(name);
  if (!info) return;
  const drawn = /\.(sch|asm|tt|bool|fsm|pn|circ|regs)\.json$/.test(info.file) ? info.file : null;
  const sch = drawn || viewOfModule(info.name, info.file);
  const wz = !sch ? wizardLabelOf(info.file) : null;
  return sch ? openView(sch) : wz ? openWizardModule(info.file) : openFile(info.file, info.line);
}
function viewOfModule(name, file) {
  const v = designState.hdlToSch?.[file];
  if (!v) return null;
  const mods = designState.modules.filter(m => m.file === file && m.kind !== 'package').map(m => ({ name: m.name, instances: instancesOf(m.mod).map(i => i.module) }));
  return String(drawnModule(mods, designState.viewModule?.[v])).toLowerCase() === String(name).toLowerCase() ? v : null;
}

// badges: the views of a module ({ text, base, title, open, context }), after its name: a click opens
// that view, a right-click shows its commands; the base's is marked. Tab reaches the selected row's badges.
// mark: git's (#3195, web/js/git.js gitMark): M changed, N new, C in conflict since the last commit, at the row's end
// source: the file a row stands for ({ file, pair }: Remove from Project's, a module's drawing with its HDL file when pair),
// in a selection of several rows (#5720, design-select.js)
export function treeItem({ label, meta, ico, title = null, open = false, onSelect, onOpen, onContext, cls = '', key, badges = [], tags = [], module = null, mark = null, source = null }) {
  // (a tree's item, #4761: its row the selection, said by the tree's aria-activedescendant; expanded or not, when it has
  // items under it)
  const li = h('li', { role: 'treeitem', id: `tree-item-${++treeIds}`, 'aria-selected': 'false' });
  // what the user collapsed / expanded is remembered across redraws
  if (key && panes.treeOpen.has(key)) open = panes.treeOpen.get(key);
  const tw = h('span', { class: 'twisty', 'aria-hidden': 'true' }, open ? '▾' : '▸');
  const views = badges.map(b => {
    const el = h('button', { type: 'button', class: `badge${b.base ? ' base' : ''}${b.warn ? ' warn' : ''}`, tabindex: '-1', title: b.title }, b.text);
    el.addEventListener('click', e => { e.stopPropagation(); selectRow(row, key, onSelect); b.open(); });
    el.addEventListener('dblclick', e => e.stopPropagation());
    el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); if (inSelection(row)) return selectionMenu(e, row); selectRow(row, key, onSelect); b.context(e); });
    return el;
  });
  // (a device's row: its [Add Source], #5873, #6417: Add Source for that device)
  const acts = tags.map(t => {
    const el = h('button', { type: 'button', class: 'row-tag', tabindex: '-1', title: t.title, 'data-tag': t.id }, t.text);
    el.addEventListener('click', e => { e.stopPropagation(); selectRow(row, key, onSelect); t.run(); });
    el.addEventListener('dblclick', e => e.stopPropagation());
    return el;
  });
  // (the badges next to the name, the file in brackets last: in a narrow pane it gives way first)
  // (a module's row: its module's name, which a link's top= selects, #2871)
  // (title: the row's tip, a file's kind, #6126)
  const row = h('div', { class: `row ${cls}`, 'data-key': key, ...(module ? { 'data-module': module } : {}), ...(title ? { title } : {}) }, tw, icon(ico), h('span', { class: 'lbl' }, label),
    views.length ? h('span', { class: 'badges' }, views) : null, meta ? h('span', { class: 'meta' }, meta) : null,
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
  const rows = [...tree.querySelectorAll('.row')].filter(r => r.getClientRects().length);
  const cur = tree.querySelector('.row.sel');
  const i = rows.indexOf(cur);
  const go = r => { if (!r) return; r.click(); r.scrollIntoView({ block: 'nearest' }); };
  const tw = cur?.querySelector('.twisty');
  const sub = cur?.nextElementSibling;
  if (e.key === 'ArrowDown') go(rows[Math.min(i + 1, rows.length - 1)] || rows[0]);
  else if (e.key === 'ArrowUp') go(rows[Math.max(i - 1, 0)]);
  else if (e.key === 'ArrowRight' && cur) { if (sub?.childElementCount && sub.hidden) tw.click(); else if (sub?.childElementCount) go(sub.querySelector('.row')); }
  else if (e.key === 'ArrowLeft' && cur) { if (sub?.childElementCount && !sub.hidden) tw.click(); else go(cur.parentElement.parentElement.closest('li')?.querySelector(':scope > .row')); }
  else if (e.key === 'Enter' && cur) openFocused(() => { cur.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return cur.opening; }, tree);   // (its document takes the keyboard, #5300)
  else if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && cur) {
    const b = cur.getBoundingClientRect();
    cur.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 24, clientY: b.bottom }));
  } else return;
  e.preventDefault();
}

export function select(sel) {
  panes.sel = sel;
  renderProcesses();
  syncFpgaView(sel);
}

// Test Bench Wizard (loaded on first use)
export async function testBench(mod) {
  const { testBenchWizard } = await import('./tbwizard.js');
  return testBenchWizard({ module: mod });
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
// microcontroller's, a node that is no device (#6157)
export const topMenuItem = (mod, set, file = null) => (file && !deviceViews(fileDevices()(file)).gates ? null
  : mod && S.project?.top && mod.toLowerCase() === S.project.top.toLowerCase()
    ? { label: 'Unset as Top Module', action: () => unsetTop() } : { label: 'Set as Top Module', action: set });
export async function unsetTop() {
  const old = S.project?.top;
  if (!old) return;
  S.project.top = '';
  await saveProjectJson();
  markStale();
  renderHierarchy();
  renderProcesses();
  uiLog(`Top-level module '${old}' unset: the project has no top module (Set as Top Module makes one).`, 'info');
}

// the commands of a module's own drawing (its view, not a block of a drawing's HDL), or none
function ownDrawingCommands(mod, file) {
  const v = viewOfModule(mod, file);
  return v ? drawingCommands(v) : [];
}
function moduleContextMenu(e, mod, file) {
  const isSimView = designState.view === 'sim';
  popupMenu([
    topMenuItem(mod, () => setTop(mod, false)),
    // (what a double-click opens: its drawing, else its HDL, #2872)
    { label: 'Open', action: () => openModuleSource(mod) },
    // (its HDL or C in the user's editor, #4017: not a drawing's, which the drawing makes)
    designState.hdlToSch?.[file] || designOnly() ? null : editorItem(file),
    { label: 'Rename…', action: () => renameDialog(file, mod) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (a copy of its module, #5862)
    // (a drawing's HDL made a source of its own, #7193: web/js/eject-ui.js)
    designState.hdlToSch?.[file] && !designOnly() ? { label: 'Eject', action: () => import('./eject-ui.js').then(m => m.ejectFile(file)) } : null,
    { label: 'Remove…', command: 'Remove from Project', action: () => removeModule(file) },   // (after Duplicate, #5897)
    { label: checkLabel(), action: () => checkSyntax(mod, isSimView) },
    designOnly() ? null : { label: 'View RTL Schematic', action: () => openSchematic(mod) },   // (none in a design project, #3891)
    // (its symbol in the schematics, the Symbol Editor's: its pins' order and sides, #3755)
    { label: 'Edit Symbol', action: () => import('./symbol-doc.js').then(m => m.editSymbol(mod)) },
    // (its equivalence with a reference module, #3177: the Silinx interface's way to it, the ISE style's Processes too)
    { label: 'Verify Equivalence…', action: () => import('./verify.js').then(m => m.verifyProcess(mod)) },
    { label: 'Verify Assertions…', action: () => import('./verify.js').then(m => m.assertProcess(mod)) },
    // (its test benches on the Test page, New; not here)
    // a plain HDL module can be drawn (the drawing then its base); a drawing's module has the drawing's commands
    // (#2872: here, on its name and on every badge alike); a block of a drawing's HDL (#175: its file is the
    // drawing's) neither
    ...(designState.hdlToSch?.[file] ? ownDrawingCommands(mod, file) : designOnly() ? [] : [
      { label: 'Convert to Schematic (editable)…', action: () => convertToSchematic(mod) },
      { label: 'Convert to State Machine (ASM)…', action: () => convertToAsm(mod) },
      { label: 'Convert to State Diagram (FSM)…', action: () => convertToFsm(mod) },
    ]),
    isSimView ? { label: 'Simulate Behavioral Model', action: () => runSimulation(mod) } : null,
    // (no Share Module… since #5897: Share Project… chooses the module and the view in its window)
    '-',
    { label: 'Add Source…', action: () => wiz.newSourceWizard() },   // (New Source and Import Source in one, #6417)
    '-',
    // (its file's versions, #6529: a drawn module's are its drawing's, its HDL made from it)
    versionsItem(designState.hdlToSch?.[file] || file),
    { label: 'Source Properties…', action: () => wiz.sourceProperties(file) },
  ].filter(Boolean), e.clientX, e.clientY);
}
// a source's Versions… (#6529): the versions that changed its file (none on a follower's page: the owner keeps them)
const versionsItem = file => (following() ? null : { label: 'Versions…', action: () => import('./versions.js').then(m => m.fileVersionsDialog(file)) });
// a file the user's editor opens as text (#4017): not a drawing, a symbol, an image, a design project's HDL
const textFile = file => !/\.(json|png|jpe?g|gif|bmp|svg|pdf|zip|bit|bin|wcfg|xise)$/i.test(file) && !(designOnly() && hdlSideFile(file));
// the Files page's: Add to Project… (the folder's files not in the project) and Add Copy to Project…, its bar's before
// #5939 (`free`: none of the first, a file not in the project having its own Add to Project)
export const filesPageItems = ({ free = true } = {}) => ['-', free ? { label: 'Add to Project…', action: () => addFromFolderDialog() } : null,
  { label: 'Add Copy to Project…', command: 'Add Copy to Project', action: () => wiz.addSourceDialog() }].filter(Boolean);
/** A file's menu (`files`: the Files page's, its Add to Project… and Add Copy to Project… too, #5939). */
export function fileContextMenu(e, file, { files = false } = {}) {
  if (!filesState.fileTree.includes(file)) {   // a file of the folder that is not in the project
    popupMenu([
      { label: 'Add to Project', action: () => addToProject(file).then(added => added !== false && uiLog(`${file} added to the project.`, 'ok')) },
      isSystemFile(file) && !systemProject() && systemsOn() ? { label: 'Set as Top Module', action: async () => (await import('./system-top-ui.js')).makeSystemTop(file) } : null,
      { label: 'Open', action: () => openFile(file) },
      textFile(file) ? editorItem(file) : null,
      '-',
      { label: 'Delete File…', action: () => deleteFile(file) },
      ...(files ? filesPageItems({ free: false }) : []),
    ].filter(Boolean), e.clientX, e.clientY);
    return;
  }
  popupMenu([
    { label: 'Open', action: () => openFile(file) },
    textFile(file) ? editorItem(file) : null,   // (#4017)
    { label: 'Rename…', action: () => renameDialog(file) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (#5862)
    { label: 'Remove…', command: 'Remove from Project', action: () => removeFile(file) },   // (after Duplicate, #5897)
    // (a System of an FPGA project: the project made a multi-device project, it its top, #5402)
    isSystemFile(file) && !systemProject() && systemsOn() ? { label: 'Set as Top Module', action: async () => (await import('./system-top-ui.js')).makeSystemTop(file) } : null,
    // (a microcontroller's program source: its node's program, its top, #7197)
    systemProject() && /\.(ino|c|cpp|s|asm|py)$/i.test(file) && inCpuNode(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} })(file) === true
      ? { label: 'Set as Top Module', action: async () => (await import('./system-top-ui.js')).makeNodeTop(null, file) } : null,
    /\.(vhdl?|v|sv|c)$/i.test(file) && !designOnly() ? { label: 'Check Syntax', action: () => checkFileSyntax(file) } : null,   // (.c: Silinx HLS, #1524)
    CONSTRAINTS_FILE.test(file) ? { label: 'Check Syntax', action: () => checkUcfFile(file) } : null,
    { label: 'Delete File…', action: () => deleteFile(file) },
    versionsItem(file),   // (#6529)
    { label: 'Source Properties…', action: () => wiz.sourceProperties(file), disabled: !S.project.files.some(f => f.path === file) && designState.viewTexts?.[file] === undefined },
    ...(files ? filesPageItems() : []),
  ].filter(Boolean), e.clientX, e.clientY);
}
// Delete File…: out of the project if it was in it, and off the project folder (#1215; Remove from Project keeps the
// file in the project folder): into the workspace's .trash, from where it can be moved back (#3364), or, in a browser's
// storage, which has no .trash, deleted for good
async function deleteFile(file) {
  const trash = !api.standalone || api.keepsTrash;
  if (!await confirmDlg('Delete File', trash ? `Delete '${file}'?\n(It is moved to the workspace's .trash folder, from where you can move it back. Remove from Project keeps the file in the project folder.)`
    : `Delete '${file}' from the disk?\n(It cannot be undone: Remove from Project keeps the file in the project folder.)`)) return;
  if (!await saveAll()) return;
  for (const d of [...docsState.docs]) if (d.path === file || String(d.id || '').endsWith(`:${file}`)) { d.dirty = false; clearTimeout(d._autosave); await closeDoc(d); }
  return serialOp(async () => {
    const pj = S.project;
    pj.files = pj.files.filter(x => x.path !== file);
    if (pj.constraints === file) pj.constraints = '';
    pj.excluded = (pj.excluded || []).filter(f => f !== file);
    await saveProjectJson();
    try {
      const r = await api.deleteFile(pj.name, file, { trash });
      log(r?.trashed ? `${file} deleted (moved to the workspace's .trash folder: ${r.trashed}).` : `${file} deleted.`, 'ok');
    } catch (e) { uiLog(`ERROR: cannot delete ${file}: ${e.message}`, 'err'); }
    await reloadProject();
    await fixMissingTops();
  });
}
/** Add to Project…: the files of the project folder that are not in the project, chosen and added (#1214). */
export async function addFromFolderDialog() {
  if (!S.project) return;
  const listed = new Set(filesState.fileTree);
  const free = shownFiles((filesState.diskTree || []).filter(f => !listed.has(f))).sort((a, b) => a.localeCompare(b));   // (no HDL in a design project, #3780)
  if (!free.length) return commandInfo('Add to Project', 'Every file of the project folder is in the project.');
  const boxes = free.map(f => h('input', { type: 'checkbox', value: f }));
  const r = await dialog({
    title: 'Add to Project', width: 480,
    body: h('div', {}, h('div', { class: 'hint' }, 'The files of the project folder that are not in the project:'),
      h('div', { class: 'add-free-list' }, ...free.map((f, i) => h('label', { style: { display: 'block' } }, boxes[i], ` ${f}`)))),
    buttons: [{ label: 'OK', primary: true, value: true }, { label: 'Cancel', value: null }],
  });
  if (!r) return;
  for (const b of boxes.filter(x => x.checked)) {
    await addToProject(b.value);
    uiLog(`${b.value} added to the project.`, 'ok');
  }
}
/** The project's row's menu (the Tasks interface's hierarchies' too, #5878: `extra`, the task's own items, first). */
export function projectContextMenu(e, extra = []) {
  popupMenu([
    ...extra, ...(extra.length ? ['-'] : []),
    { label: 'Add Source…', action: () => wiz.newSourceWizard() },   // (New Source and Import Source in one, #6417)
    projectEditorItem(),   // (its folder in the user's editor, #4017)
    // (Check Design: the top's Check Syntax; a multi-device project's Check Bench; under the tree before, #5939)
    checkItem({ system: systemTop() ? shownSystem()?.file : null }),
    '-',
    // (the project's own properties, its name and mode, #6808: Design Properties are its device's, on the device's row)
    { label: 'Project Properties…', action: () => import('./project-properties.js').then(m => m.projectPropertiesDialog()) },
    { label: 'Share Project…', action: () => import('./share-how.js').then(m => m.shareDialog()) },   // (a copy, #2826, or live, #3479: chosen in its window, #3698)
    // (the project's versions, #6529: the ISE style's Project menu's before, #5740)
    { label: 'Save Version…', action: () => import('./versions.js').then(m => m.saveVersionDialog()) },
    { label: 'Versions…', action: () => import('./versions.js').then(m => m.versionsDialog()) },
    // (Store Project in a GitHub Repository…, Sign in with GitHub…: where they apply, before the Git submenu that has them too, #3534)
    ...gitStartItems().map(({ label, action }) => ({ label, action })),
    // (git, the server editions: here in both interfaces, the Silinx one having no File menu, #3195)
    hasGit() ? { label: 'Git', submenu: gitMenuItems() } : null,
    '-',
    { label: 'Rename Project…', action: () => import('./project-rename.js').then(m => m.renameProjectDialog()) },   // (#4641)
    { label: 'Close Project', action: () => closeProject() },   // (#1300)
  ].filter(Boolean), e.clientX, e.clientY);
}

export async function setTop(mod, sim = designState.view === 'sim') {
  // (core/project-entries.js topRefusal, the MCP's set_top's rule, #4733: a module of the view, even one with errors; a C
  // source's module not made for now too, #2995)
  const same = n => String(n || '').toLowerCase() === String(mod).toLowerCase();
  const has = () => { const m = moduleInfo(mod); return (!!m && inView(m.role || 'design', sim)) || Object.values(cState.cFailed || {}).some(c => same(c.module)); };
  const refusal = topRefusal(mod, sim, has);
  if (refusal) { uiLog(`ERROR: Set as Top Module: ${refusal}.`, 'err'); return; }
  // (a module of a multi-device project: the top module of the FPGA node whose folder holds it, the System still the project's
  // top, #5583)
  if (!sim && systemProject()) return (await import('./system-top-ui.js')).makeNodeTop(mod, moduleInfo(mod)?.file ?? Object.entries(cState.cFailed || {}).find(([, c]) => same(c.module))?.[0] ?? null);
  if (sim) S.project.simTop = mod; else S.project.top = mod;
  await saveProjectJson();
  markStale();
  renderHierarchy();
  appLog(`Top-level ${sim ? 'simulation ' : ''}module set to '${mod}'.`, 'info');   // (in the interface's language, #5223)
}

// project.json saved one save at a time, in the order asked (#593): two saves in flight together (the stimuli
// save at each click) could reach the server in the other order, an older project written last. A save's answer
// replaces S.project only when no later save waits and S.project is still the one sent: the later save sends
// S.project as it is then, and the answer of an earlier one would lose the changes made meanwhile.
let projectSaves = Promise.resolve(), projectSavesWaiting = 0;
export function saveProjectJson() {
  projectSavesWaiting++;
  const run = async () => {
    projectSavesWaiting--;
    const pj = S.project;
    const saved = await api.saveProject(pj.name, pj);
    if (!projectSavesWaiting && S.project === pj) S.project = saved;
  };
  return (projectSaves = projectSaves.then(run, run));
}
/** The saves asked so far done (a reload reads the project after them, #2281). */
export const projectSaved = () => projectSaves;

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
export const removeFile = file => removeSources([removal(file, false)]);
// Remove from Project of a module in the Design pane (its row, its badges): a drawing and its HDL file,
// generated from it (#207, #220), leave the project together, one command (one Undo brings both back,
// linked as before, #234).
export const removeModule = file => removeSources([removal(file)]);
