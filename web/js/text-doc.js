// A text file's document, out of web/js/app.js: a project's file opened, in the HDL / text editor with its toolbar, its checks
// as it is typed, its menu and its save; a drawing or another kind of file by its own editor.
import { VIEW_RE } from '/core/drawing-kinds.js';
import { api } from './api.js';
import { icons } from './icons.js';
import { h, popupMenu, longPressMenu } from './ui.js';
import { instTemplate, snippetsFor } from './editor-templates.js';
import { cRunButtons, cpuDiagnostics, cpuOf, cpuOfFile, debuggable, functionMoves, isC, mcuOfFile, partAt, deviceFor } from './c-source.js';
import { loadPrimitives } from '/core/unisim-lazy.js';
import { phoneNotice } from './phone-readonly.js';
import { isConstraintsFile } from '/core/file-kinds.js';
import { isLabFile } from '/core/labs.js';
import { primitiveTemplates } from '/core/prim-templates.js';
import { deviceFamily } from '/packages/silinx-fpga/src/parts.js';
import { logError, renderDiagnostics } from './console.js';
import { reloadProject, refreshBlackboxes } from './project.js';
import { checkUcfFile, constraintsData, constraintsTargetOf, ucfDiagnostics } from './implement.js';
import { openView, refreshSyncBanner, syncBanner, viewTitle } from './drawings.js';
import { loadDesignChecks } from './diaghelp.js';
import { checkFileSyntax, ownChecker, hdlDiagnostics, liveHdlDiagnostics, markStale } from './processes.js';
import { renderHierarchy } from './design.js';
import { renameSymbolIn } from './rename.js';
import { keepCursor, keptCursor } from './doc-cursor.js';
import { following, followNotice, editsHere } from './collab-state.js';
import { openPinPlanner } from './impl-views.js';
import { filesState } from './state-files.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';
import { procState } from './state-proc.js';
import { textClip } from './edit-clip.js';
import { findDoc, openDoc, activateDoc, setDirty, flushDoc } from './documents.js';
import { S, circuitsReady, compileProject } from './app.js';

// the messages of one file checked again (after a quick fix), when the tabs list some of them
async function recheckFile(path) {
  if (!S.project || !procState.diags.some(x => x.file === path)) return;
  await Promise.all([loadPrimitives(), loadDesignChecks()]);   // (the primitives' libraries, #7107, the design checks, #9697)
  const doc = docsState.docs.find(o => o.path === path && o.editor);
  let fresh;
  try { fresh = hdlDiagnostics(path, doc ? doc.editor.getValue() : null).filter(x => x.file === path); } catch { return; }
  procState.diags = [...procState.diags.filter(x => x.file !== path), ...fresh];
  renderDiagnostics();
  doc?.editor.setDiagnostics(fresh);
}

// the Language Templates' Device Primitives (#792): an instantiation template of each primitive of the project's family,
// its count on the part in its comment; none for a family without them
function primTemplatesMenu(d, lang) {
  const part = partAt(d.path), list = primitiveTemplates(part?.family || deviceFamily(deviceFor(d.path)), lang, part);
  return { label: 'Device Primitives', disabled: !list.length, submenu: list.map(t => ({ label: t.name, action: () => d.editor.insertText(t.text) })) };
}

// (no task of its own since #8545: one task, Design, its documents every one; Simulate's from the Simulation tree before,
// #1332)
export async function openFile(path, line, col) {
  if (!S.project) return;
  if (VIEW_RE.test(path)) return openView(path);   // (a drawing, its name in any case, #10707)
  // (a System document of before, not migrated onto a bench, #6678: a text file, the console saying why)
  if (path.endsWith('.sys.json') && !findDoc(`file:${path}`)) import('./bench-doc-note.js').then(m => m.noteSystemDoc(path));
  if (/\.sym\.json$/i.test(path)) return (await import('./symbol-doc.js')).openSymbol(path);   // (a module's symbol, #3755)
  if (/\.silinx-part\.json$/i.test(path)) return (await import('./part-doc.js')).openPart(path);   // (a part package, the Part editor, #6394)
  if (path.endsWith('.exercise.json')) return (await import('./exercise-view.js')).openExercise(path);   // (#3192)
  if (/(^|\/)([^/]+\.)?grades\.json$/i.test(path)) return (await import('./grade-results-view.js')).openResultsFile(path);   // (a class's results, #3864)
  const id = `file:${path}`;
  let doc = findDoc(id);
  const fresh = !doc;
  if (!doc) {
    const pj = S.project.name;
    let text;
    try { text = await api.readFile(pj, path); }
    catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
    // (the editor, CodeMirror, loaded when a text file is first opened, not at the page's start: #5093; Rename Symbol with it, #10526)
    const [{ createEditor, viewMenu, tryButton, tryHdlButton }] = await Promise.all([import('./editor.js'), import('./refactor.js')]);
    if (S.project?.name !== pj) return;   // another project opened during the read (or the editor's load): not its file (#1231)
    // (an assembly program, a JSON or TOML file: checked as it is typed, by its own checker, #6465, #6475)
    const own = await ownChecker(path);
    let consTarget = null;   // (a System's FPGA node's constraints file's target, #6476: liveUcf's)
    // (its Language Templates: an HDL's and Silinx HLS's, else its own: a processor's C and assembly, Python, constraints…,
    // core/source-templates.js, #6532)
    const cpuNow = cpuOf(path), hdlTemplates = !/\.ucf$/i.test(path) && !cpuNow ? snippetsFor(/\.(vhd|vhdl)$/i.test(path) ? 'vhdl' : /\.(v|vh|sv)$/i.test(path) ? 'verilog' : isC(path) ? 'c' : '', path) : null;
    const templates = hdlTemplates ?? (await import('/core/source-templates.js')).templatesOf(path, cpuOfFile(path), mcuOfFile(path));
    const cpu = cpuOf(path), lang = /\.(vhd|vhdl)$/i.test(path) ? 'vhdl' : /\.(v|vh|sv)$/i.test(path) ? 'verilog' : isConstraintsFile(path) ? 'ucf' : isC(path) || cpu ? 'c' : 'text';   // (ucf: every family's constraints file, its check, #6475; c: Silinx HLS, #1524; C++ too, #1590; a processor's C, its own checks, #6127)
    doc = openDoc({
      id, path, title: path.split('/').pop(), tooltip: path, icon: /\.ucf$/i.test(path) ? 'ucf' : (await import('./file-kind-icons.js')).fileKind(path).icon,   // (its kind's, #6126)
      create(el, d) {
        // the HDL generated from a drawing is read-only: the drawing is the base, edited instead (#1176)
        // (on a phone, #5121: read only, the phone's notice; a generated or followed file's own notice instead)
        const phone = designState.hdlToSch?.[path] || following() ? null : phoneNotice();
        const generated = () => !!designState.hdlToSch?.[path] || (following() && !editsHere(path)) || !!phone;   // (a project followed, #3181: read only too, but an editor's text files, #3182)
        const tplBtn = h('button', { class: 'btn', style: { minWidth: '0' }, title: 'Language Templates' }, 'Templates ▾');
        // (no Undo / Redo, the main toolbar's; no path, the tab's tip: #2514)
        const editing = [];
        const bar = h('div', { class: 'editor-bar' },
          h('button', { class: 'tb-btn', title: 'Find (Ctrl+F)', html: icons.find, onclick: () => d.editor.exec('findToggle') }),   // (again: closed, #1328)
          templates ? tplBtn : null,   // (C / C++ too, #1855; HLS's: not a processor's; every language's own, #6532)
          ...(lang === 'c' && !cpu ? cRunButtons(path) : []),   // (C Simulation, C/RTL Co-simulation: #1528; HLS's)
          cpuOfFile(path) ? tryButton(d, el, path, cpuOfFile(path)) : lang === 'vhdl' || lang === 'verilog' ? tryHdlButton(path, () => d.editor.getCursor().line + 1) : null,   // (a processor's assembly routine tried, #6577; a sketch's C function, #6592; an MSP430's .S, #7432; an HDL module, #9243)
          (lang === 'vhdl' || lang === 'verilog' || lang === 'ucf' || lang === 'c' || own || isLabFile(path)) ? h('button', { class: 'btn', style: { minWidth: '0' }, title: 'Check Syntax of this file',   // (a guided lab's: #3179)
            onclick: () => (lang === 'ucf' ? constraintsTargetOf(path).then(t => checkUcfFile(path, t ? { target: t } : {})) : isLabFile(path) ? import('./lab-view.js').then(m => m.checkLabFile(path)) : checkFileSyntax(path)) }, h('span', { class: 'ico-inline', html: icons.ok }), ' Check Syntax') : null,
          syncBanner(path), followNotice(path), phone);
        editing.push(tplBtn);
        const hdlLang = lang === 'vhdl' || lang === 'verilog';
        tplBtn.addEventListener('click', e => {
          const r = tplBtn.getBoundingClientRect();
          popupMenu([
            ...templates.map(s => ({ label: s.name, action: () => d.editor.insertText(s.text) })),
            hdlLang ? '-' : null,
            hdlLang ? primTemplatesMenu(d, lang) : null,
            hdlLang ? { label: 'Instantiate module', submenu: designState.modules.filter(m => m.file !== path).map(m => ({ label: m.name, action: () => d.editor.insertText(instTemplate(m, lang) + '$0') })) } : null,
          ], r.left, r.bottom);
        });
        const host = h('div', { class: 'editor-host' });
        el.append(bar, host);
        d.editor = createEditor(host, {
          text, lang, path, cpu: cpuOfFile(path), mcu: mcuOfFile(path), readOnly: generated(), breakpoints: debuggable(path), check: cpu ? (t) => cpuDiagnostics(path, t, cpu) : own && !own.async ? (t) => own.check(t) : null,   // (cpu: its processor's, its assembly's language, #6407)
          project: () => ({ modules: designState.modules, constraints: lang === 'ucf' ? constraintsData(consTarget) : null, files: filesState.fileTree || [], read: (f) => api.readFile(S.project.name, f) }),   // (a constraints file's words, #6512; files, read: Go to Definition's, #6518)
          onChange: (info) => { setDirty(d, !d.editor.isClean(), info); if (lang === 'ucf') liveUcf(); else if (lang === 'vhdl' || lang === 'verilog') liveHdl(); else if (own?.async) liveOwn(); },
          onSave: () => flushDoc(d, { user: true }),
          onGotoDefinition: ({ file, line: ln }) => openFile(file, ln),
          onCursor: (l, c) => { clearTimeout(d.cursorTimer); d.cursorTimer = setTimeout(() => keepCursor(S.project?.name, path, { line: l - 1, ch: c - 1 }), 300); },
          onRename: () => renameSymbolIn(d, lang, path),
          onFix: () => recheckFile(path),
        });
        el.append(d.editor.status);   // (its status line: the line and column, the language, #2763)
        // (its ⋮ menu: indentation, whitespace, guides, wrapping, #6426; after its tools, before its notices, the read-only
        // notice its bar's last element as in every toolbar, the ⋮ drawn at its right end by the CSS, #6524)
        const tools = [...bar.children].filter(e => e.tagName === 'BUTTON'), more = viewMenu(d.editor).el;
        editing.push(more.querySelector('[data-format]'));   // (Format Document: hidden on a read-only file, #6536)
        if (tools.length) tools.at(-1).after(more); else bar.prepend(more);
        if (/^build\/(nodes\/[^/]+\/build\/)?open\/timing\.txt$/.test(path) || path === `build/${S.project?.top}.twr` || path === `build/${S.project?.top}_timing.rpt`) d.paths = import('./timing-paths.js').then(m => m.mountTimingPaths(d, el, host));   // (its Paths panel, #3178: ISE's and Vivado's too)
        d.editor.setDiagnostics(procState.diags.filter(x => x.file === path));
        let ucfTimer = null;
        // (a System's FPGA node's file: its node's top, board and device, as Check Constraints checks it, #6476)
        const liveUcf = () => { clearTimeout(ucfTimer); ucfTimer = setTimeout(async () => { consTarget = await constraintsTargetOf(path); if (d.editor) d.editor.setDiagnostics(await ucfDiagnostics(d.editor.getValue(), path, consTarget)); }, 400); };
        if (lang === 'ucf') liveUcf();
        // (a Python program's: its checker asynchronous, MicroPython's compiler, #6479; none where it cannot be loaded)
        let ownTimer = null;
        const liveOwn = () => { clearTimeout(ownTimer); ownTimer = setTimeout(async () => { const ds = d.editor && await own.check(d.editor.getValue()); if (ds && d.editor) d.editor.setDiagnostics(ds); }, 400); };
        if (own?.async) liveOwn();
        // HDL: full check (parse + elaboration against the rest of the project) as you type
        let hdlTimer = null;
        const liveHdl = () => {
          clearTimeout(hdlTimer);
          hdlTimer = setTimeout(async () => {   // (in a Web Worker, #4773: null, a newer check asked meanwhile)
            if (!d.editor || !S.project) return;
            try { const ds = await liveHdlDiagnostics(path, d.editor.getValue()); if (ds && d.editor) d.editor.setDiagnostics(ds.filter(x => x.file === path)); } catch { /* keep the parser markers */ }
          }, 600);
        };
        if (lang === 'vhdl' || lang === 'verilog') liveHdl();
        d.liveCheck = lang === 'ucf' ? liveUcf : (lang === 'vhdl' || lang === 'verilog') ? liveHdl : own?.async ? liveOwn : null;
        // (a file linked to a drawing, or no longer, while open: read-only or editable again, after a reload)
        d.applyReadOnly = () => {
          const ro = generated();
          d.editor.setReadOnly(ro);
          for (const b of editing) b.hidden = ro;
          refreshSyncBanner(path);
        };
        d.applyReadOnly();
        const ed = d.editor;
        ed.view.dom.addEventListener('contextmenu', e => {
          e.preventDefault();
          const hdl = lang === 'vhdl' || lang === 'verilog';
          const hasSel = ed.somethingSelected(), clip = textClip(ed);
          const sch = designState.hdlToSch?.[path];
          const at = ed.posAt(e.clientX, e.clientY);
          const edit = hdl && !sch;   // (the HDL generated from a drawing: read-only, #1176)
          popupMenu([
            sch ? null : { label: 'Undo', action: () => ed.exec('undo'), disabled: !ed.historySize().undo },
            sch ? null : { label: 'Redo', action: () => ed.exec('redo'), disabled: !ed.historySize().redo },
            sch ? null : '-',
            // (through the app's clipboard, as Edit ▸ Cut / Copy / Paste: a read-only file's copy pasted elsewhere, #5732)
            sch ? null : { label: 'Cut', action: () => clip.cut(), disabled: !clip.canDelete() },
            { label: 'Copy', action: () => clip.copy(), disabled: !hasSel },
            sch ? null : { label: 'Paste', action: () => clip.paste(), disabled: !clip.canPaste() },
            { label: 'Select All', action: () => ed.exec('selectAll') },
            '-',
            edit || (!sch && ed.view.state.languageDataAt('commentTokens', 0).length) ? { label: 'Toggle Comment', action: () => ed.exec('toggleComment') } : null,   // (every language with comments, #6407)
            { label: 'Find…', action: () => ed.exec('findPersistent') },
            sch || ed.readOnly() ? null : { label: 'Format Document', shortcut: 'Shift+Alt+F', action: () => ed.exec('formatDocument') },   // (#6536)
            // (C's, an assembly's, Python's, #6518)
            ed.symbols ? { label: 'Go to Definition', shortcut: 'F12', action: () => { ed.setCursor(at); ed.exec('gotoDefinition'); } } : null,
            ed.symbols ? { label: 'Go to Symbol…', shortcut: 'Ctrl+Shift+O', action: () => ed.exec('goToSymbol') } : null,
            edit ? { label: 'Rename Symbol…', shortcut: 'F2', action: () => { if (!hasSel) ed.setCursor(at); renameSymbolIn(d, lang, path); } } : null,
            edit ? { label: 'Quick Fix…', shortcut: 'Ctrl+.', action: () => { ed.setCursor(at); d.editor.showFixMenu(at.line); }, disabled: !d.editor.fixesOnLine(at.line).length } : null,
            edit ? '-' : null,
            templates && !sch ? { label: 'Language Templates', submenu: templates.map(sn => ({ label: sn.name, action: () => d.editor.insertText(sn.text) })) } : null,   // (every language's own, #6532)
            edit ? primTemplatesMenu(d, lang) : null,
            edit ? { label: 'Instantiate module', submenu: designState.modules.filter(m => m.file !== path).map(m => ({ label: m.name, action: () => d.editor.insertText(instTemplate(m, lang) + '$0') })) } : null,
            hdl ? '-' : null,
            hdl ? { label: 'Check Syntax', action: () => checkFileSyntax(path) } : null,
            lang === 'c' ? { label: 'Check Syntax', action: () => checkFileSyntax(path) } : null,   // (Silinx HLS, #1524)
            ...(ed.readOnly() ? [] : functionMoves(path, ed.getValue(), at.line + 1)),   // (a Zynq's PS program's function, #9246)
            lang === 'ucf' ? '-' : null,
            lang === 'ucf' ? { label: 'Check Syntax', action: () => constraintsTargetOf(path).then(t => checkUcfFile(path, t ? { target: t } : {})) } : null,
            lang === 'ucf' ? { label: 'I/O Pin Planning', action: () => openPinPlanner(undefined, { file: path }) } : null,
            sch ? { label: `Open ${viewTitle(sch)}`, action: () => openView(sch) } : null,
          ].filter(Boolean), e.clientX, e.clientY);
        });
        longPressMenu(ed.view.dom, { select: true });
        return {
          lang,
          onActivate: () => setTimeout(() => d.editor?.refresh(), 0),
          save: async (opts) => {
            // (the HDL generated from a drawing is written by the drawing only, #1176)
            if (generated()) { setDirty(d, false); return; }
            const text = d.editor.getValue();
            // (over the text the editor had only, #9328; else the question which to keep comes)
            if (!await (await import('./docs-written.js')).saveText(d, path, text, opts)) return { refused: true };
            // (only the text written is clean: an edit made meanwhile is saved next, see flushDoc)
            if (d.editor.getValue() === text) d.editor.markClean();
            setDirty(d, false);
            const src = designState.sources.find(s => s.path === path && !s.view);
            if (isC(path)) designState.viewTexts[path] = text; else if (src) src.text = text;   // (a C source: its HDL made again, #1531)
            else await reloadProject(false);
            await refreshBlackboxes(path);   // (an RTL blackbox's module or C model: the C sources' HDL made with it, #2342)
            await circuitsReady();
            compileProject(); renderHierarchy(); markStale();
            // the other open editors depend on this file (ports, instances): check them again
            for (const od of docsState.docs) if (od !== d) od.liveCheck?.();
          },
          destroy: () => d.editor.destroy(),
        };
      },
    });
  } else activateDoc(doc);
  // (opened again, no line asked for: where its cursor was, #1299)
  const kept = fresh && !line && doc?.editor && keptCursor(S.project.name, path);
  if (kept) setTimeout(() => { try { doc.editor?.setCursor(kept); } catch { /* the file is shorter now */ } }, 30);
  if (line) {
    // jump once the editor is laid out, unless the user has already moved the cursor (a delayed
    // timer, e.g. in a background tab, must not pull the cursor away from where they type)
    const ed = doc.editor, at = ed && JSON.stringify(ed.getCursor());
    setTimeout(() => { if (!ed || JSON.stringify(ed.getCursor()) === at) doc.editor?.gotoLine(line, col); }, 30);
  }
  return doc;
}
