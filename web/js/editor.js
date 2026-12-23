// HDL source editor built on CodeMirror 6 (its ES modules: the import map of web/index.html, bundled
// in the standalone edition): syntax highlighting, context-aware auto-complete, language templates
// (snippets), live lint from the Silinx parsers with quick fixes (in the lint tooltip, a click on its
// marker, Ctrl+.), hover info, go-to-definition, rename symbol (F2, web/js/refactor.js), folding,
// comment toggling, search.
import { EditorState, StateEffect, StateField, Compartment, Transaction, Prec } from '@codemirror/state';
import { EditorView, ViewPlugin, Decoration, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, gutter } from '@codemirror/view';
import { StreamLanguage, getIndentUnit, syntaxHighlighting, bracketMatching, foldGutter, foldService, foldCode, indentUnit, indentService, indentOnInput } from '@codemirror/language';
import { history, historyKeymap, defaultKeymap, undo, redo, undoDepth, redoDepth, toggleComment, indentMore, indentLess, selectAll, insertNewlineAndIndent } from '@codemirror/commands';
import { search, searchKeymap, openSearchPanel, closeSearchPanel, searchPanelOpen, findNext, gotoLine as gotoLinePanel, highlightSelectionMatches } from '@codemirror/search';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap, completionStatus, selectedCompletion, closeCompletion } from '@codemirror/autocomplete';
import { linter, lintGutter, setDiagnostics as showDiagnostics } from '@codemirror/lint';
import { tags, tagHighlighter } from '@lezer/highlight';
import { vhdl } from '@codemirror/legacy-modes/mode/vhdl';
import { verilog } from '@codemirror/legacy-modes/mode/verilog';
import { c } from '@codemirror/legacy-modes/mode/clike';
import { checkC } from '/core/c-check.js';
import { parse as parseVerilog } from '/core/verilog/parser.js';
import { parse as parseVhdl } from '/core/vhdl/parser.js';
import { vhdlIndent, VHDL_ELECTRIC } from '/core/vhdl/indent.js';
import { drawnMessage, hintTooltip } from './diaghelp.js';
import { t, getLanguage, onLanguageChange } from './i18n.js';
import { EDITOR_PHRASES_PT } from './i18n-editor.js';
import { esc } from './dom.js';
import { mountCompletion } from './editor-complete.js';
import { mountQuickFixes } from './editor-fixes.js';
import { exprShort, typeText } from '/core/type-text.js';
import { genChain } from '/core/util.js';
import { statusLine } from './status-line.js';
import { editorLangOf, editorLangName } from '/core/editor-langs.js';
import { mountView, formatDocument } from './editor-view.js';
import { wordsCompletion } from './editor-words.js';
import { mountNav } from './editor-nav.js';
import { hasSymbols } from '/core/source-symbols.js';
import { syntaxOf, syntaxNow, hasSyntax } from './editor-modes.js';
import { peersField, peerSetter } from './editor-peers.js';
import { peerSelField, peerSelSetter, textSelection } from './editor-peer-sel.js';
import { trustedHtml } from '../../core/trusted-types.js';

export { SNIPPETS, snippetsFor, instTemplate } from './editor-templates.js';
export { viewMenu } from './editor-view.js';   // (its toolbar's ⋮ menu, #6426: loaded with the editor)
export { tryButton, tryHdlButton } from './try-routine-button.js';   // (a processor's assembly program's Try it, #6577: loaded with the editor)

// ------------------------------------------------------------------ type text helpers (core/type-text.js, #2674)
export { typeText };

// Collect the symbols declared in a parsed file (for completion and hover).
function symbolsOf(parsed, lang) {
  const syms = new Map();
  const add = (name, kind, detail, loc) => { if (name && !syms.has(name)) syms.set(name, { name, kind, detail, loc }); };
  const visitItems = items => {
    for (const it of items || []) {
      if (it.kind === 'instance') add(it.name, 'instance', `instance of ${it.module}`, it.loc);
      if (it.kind === 'process' && it.label) add(it.label, 'process', 'process', it.loc);
      if (it.kind === 'generate_for') { add(it.var, 'genvar', 'generate variable', it.loc); visitDecls(it.decls); visitItems(it.items); }
      if (it.kind === 'generate_if') for (const g of genChain(it)) { visitDecls(g.decls); visitItems(g.then); if (!g.elseChain) visitItems(g.else); }
      if (it.kind === 'process') visitDecls(it.decls);
    }
  };
  const visitDecls = decls => {
    for (const d of decls || []) {
      if (d.kind === 'signal') add(d.name, d.net === 'variable' ? 'variable' : 'signal', typeText(d.type, lang), d.loc);
      else if (d.kind === 'const') add(d.name, 'constant', typeText(d.type, lang), d.loc);
      else if (d.kind === 'type') {
        add(d.name, 'type', typeText(d.type, lang), d.loc);
        if (d.type.kind === 'enum') d.type.values.forEach(v => add(v, 'enum', `literal of ${d.name}`, d.loc));
      } else if (d.kind === 'function' || d.kind === 'task') add(d.name, d.kind, `${d.kind}(${d.params.map(p => p.name).join(', ')})`, d.loc);
    }
  };
  for (const u of parsed.units || []) {
    if (u.kind === 'module') {
      for (const p of u.params) add(p.name, 'generic', p.default ? `= ${exprShort(p.default)}` : '', u.loc);
      for (const p of u.ports) add(p.name, 'port', `${p.dir} ${typeText(p.type, lang)}`, p.loc);
    }
    visitDecls(u.decls);
    visitItems(u.items);
  }
  return syms;
}

// ------------------------------------------------------------------ languages
// the legacy modes' token names as classes (tok-*), coloured by web/css/app.css and silinx.css
const highlighter = tagHighlighter([
  { tag: tags.keyword, class: 'tok-keyword' },
  { tag: tags.standard(tags.variableName), class: 'tok-builtin' },
  { tag: tags.typeName, class: 'tok-type' },
  { tag: tags.atom, class: 'tok-atom' },
  { tag: tags.number, class: 'tok-number' },
  { tag: [tags.string, tags.special(tags.string)], class: 'tok-string' },
  { tag: tags.comment, class: 'tok-comment' },
  { tag: tags.meta, class: 'tok-meta' },
  { tag: tags.definition(tags.variableName), class: 'tok-def' },
  { tag: tags.special(tags.variableName), class: 'tok-variable2' },
  // (the Lezer grammars' own, #6407: C's preprocessor, JSON's keys)
  { tag: tags.processingInstruction, class: 'tok-meta' },
  { tag: tags.propertyName, class: 'tok-def' },
]);

// Simple UCF highlighting mode.
const ucf = {
  name: 'ucf',
  token(stream) {
    if (stream.match('#')) { stream.skipToEnd(); return 'comment'; }
    if (stream.match(/^"[^"]*"/)) return 'string';
    if (stream.match(/^(NET|INST|TIMESPEC|TIMEGRP|PIN|CONFIG)\b/i)) return 'keyword';
    if (stream.match(/^(LOC|IOSTANDARD|PERIOD|TNM_NET|PULLUP|PULLDOWN|KEEPER|DRIVE|SLEW|CLOCK_DEDICATED_ROUTE|HIGH|LOW|FAST|SLOW)\b/i)) return 'builtin';
    if (stream.match(/^\d+(\.\d+)?\s*(ns|ps|us|MHz|%)?/i)) return 'number';
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: '#' } },
};
// (Verilog's closing words typed at the start of a line bring it back, #5219; not the legacy mode's bracket typed anywhere
// in it, which indented again a line the person had indented)
const verilogMode = { ...verilog, languageData: { ...verilog.languageData, indentOnInput: /^\s*(?:end|end(?:case|module|function|task|generate|specify|primitive|table|config|package|class|interface|program|property|sequence|clocking|group)|join(?:_any|_none)?)$/ } };
const LANGUAGES = {};
const languageOf = lang => {
  const mode = { vhdl, verilog: verilogMode, ucf, c }[lang];   // (c: Silinx HLS, #1524)
  return mode ? (LANGUAGES[lang] ??= StreamLanguage.define(mode)) : [];
};

// VHDL's indentation (#5218: the legacy mode's is C's), its lines before as they are indented (indentRange's own),
// a line typed with 'end', 'begin', 'elsif', 'else' or 'when' brought back to its block's (indentOnInput)
const vhdlIndentation = [
  indentService.of((cx, pos) => {
    const doc = cx.state.doc, at = doc.lineAt(pos), lines = [];
    for (let n = 1; n < at.number; n++) { const l = doc.line(n); lines.push(' '.repeat(cx.lineIndent(l.from)) + l.text.trimStart()); }
    if (pos > at.from) lines.push(doc.sliceString(at.from, pos));   // (Enter's: the line's part before the break)
    return vhdlIndent(lines, cx.textAfterPos(pos), cx.unit);
  }),
  EditorState.languageData.of(() => [{ indentOnInput: VHDL_ELECTRIC }]),
];
// Enter after a word the completion list offers as it is (a keyword typed whole: is, then, begin): the new line, the
// list closed (#5220); a completion that adds something is still Enter's
const enterPastWord = lang => Prec.highest(keymap.of([{ key: 'Enter', run: v => {
  const c = completionStatus(v.state) === 'active' && selectedCompletion(v.state);
  if (!c) return false;
  const { head } = v.state.selection.main, line = v.state.doc.lineAt(head), at = head - line.from;
  const word = /[\w$.]*$/.exec(line.text.slice(0, at))[0];
  const same = lang === 'vhdl' ? word.toLowerCase() === c.label.toLowerCase() : word === c.label;
  if (!same || /^[\w$]/.test(line.text.slice(at))) return false;
  closeCompletion(v);
  return insertNewlineAndIndent(v);
} }]));
const typingOf = lang => (lang === 'vhdl' || lang === 'verilog' ? [lang === 'vhdl' ? vhdlIndentation : [], indentOnInput(), enterPastWord(lang)] : []);

// folding by indentation: a line folds up to the last following line indented deeper than it
const indentOf = s => s.match(/^\s*/)[0].replace(/\t/g, '  ').length;
const indentFold = foldService.of((state, from) => {
  const line = state.doc.lineAt(from);
  if (!line.text.trim()) return null;
  const ind = indentOf(line.text);
  let last = null;
  for (let n = line.number + 1; n <= state.doc.lines; n++) {
    const l = state.doc.line(n);
    if (!l.text.trim()) continue;
    if (indentOf(l.text) <= ind) break;
    last = l;
  }
  return last ? { from: line.to, to: last.to } : null;
});

// the line of a jump (gotoLine) flashes for a moment
const flashLine = StateEffect.define();
const flashField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(flashLine)) deco = e.value == null ? Decoration.none : Decoration.set([Decoration.line({ class: 'xl-flash-line' }).range(e.value)]);
    return deco;
  },
  provide: f => EditorView.decorations.from(f),
});

// the lines a timing path goes through (#3178, Show Path): marked until another path or none; faint once the file is
// edited (the analysis was of the design before the edit), the marks following the text
const pathLines = StateEffect.define();
const pathMark = (stale) => Decoration.line(stale ? { class: 'xl-path-line xl-path-stale', attributes: { title: t('From the timing analysis before this edit') } } : { class: 'xl-path-line' });
const pathField = StateField.define({
  create: () => ({ deco: Decoration.none, stale: false }),
  update(v, tr) {
    let { deco, stale } = v;
    deco = deco.map(tr.changes);
    if (tr.docChanged && !stale && deco.size) {
      const at = [];
      deco.between(0, tr.state.doc.length, from => { at.push(from); });
      deco = Decoration.set(at.map(a => pathMark(true).range(a)));
      stale = true;
    }
    for (const e of tr.effects) if (e.is(pathLines)) { deco = Decoration.set(e.value.map(at => pathMark(false).range(at))); stale = false; }
    return deco === v.deco && stale === v.stale ? v : { deco, stale };
  },
  provide: f => EditorView.decorations.from(f, v => v.deco),
});

/** Mark these lines of an editor (createEditor's; 1-based; none: unmarked), the first one scrolled into view (a timing
 *  path's, #3178); markedLines: the lines marked; marksStale: whether the file was edited since. */
export function markLines({ view }, lines = []) {
  const doc = view.state.doc, at = [...new Set(lines)].filter(l => l >= 1 && l <= doc.lines).sort((x, y) => x - y).map(l => doc.line(l).from);
  view.dispatch({ effects: [pathLines.of(at), ...(at.length ? [EditorView.scrollIntoView(at[0], { y: 'center' })] : [])] });
}
// the line a debugger stopped at (#6650: SSim's, a test bench's breakpoint or step): marked until the run goes on
const stopLine = StateEffect.define();
const stopField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(stopLine)) deco = e.value == null ? Decoration.none : Decoration.set([Decoration.line({ class: 'xl-stop-line' }).range(e.value)]);
    return deco;
  },
  provide: f => EditorView.decorations.from(f),
});
// the lines a simulation never ran (#8661: its Coverage report's, web/js/coverage-ui.js), marked while the report is open
const uncoveredLines = StateEffect.define();
const uncoveredMark = () => Decoration.line({ class: 'xl-uncovered-line', attributes: { title: t('Never run in the simulation (its Coverage report)') } });
const uncoveredField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(uncoveredLines)) deco = Decoration.set(e.value.map(at => uncoveredMark().range(at)));
    return deco;
  },
  provide: f => EditorView.decorations.from(f),
});
/** The lines of an editor (createEditor's; 1-based) a simulation never ran, marked; none: unmarked. */
function markUncovered({ view }, lines = []) {
  const doc = view.state.doc, at = [...new Set(lines)].filter(l => l >= 1 && l <= doc.lines).sort((x, y) => x - y).map(l => doc.line(l).from);
  view.dispatch({ effects: uncoveredLines.of(at) });
}
/** The lines an editor marks as never run (markUncovered's). */
function uncoveredOf({ view }) {
  const out = [];
  view.state.field(uncoveredField).between(0, view.state.doc.length, from => { out.push(view.state.doc.lineAt(from).number); });
  return out;
}
/** Mark the line `line` of an editor (createEditor's; 1-based) as where a debugger stopped, scrolled into view; null: none. */
function markStop({ view }, line = null) {
  const doc = view.state.doc, at = line >= 1 && line <= doc.lines ? doc.line(line).from : null;
  view.dispatch({ effects: [stopLine.of(at), ...(at != null ? [EditorView.scrollIntoView(at, { y: 'nearest', yMargin: 60 })] : [])] });
}
/** The line an editor's debugger mark is on (1-based), or null. */
function stopLineOf({ view }) {
  let out = null;
  view.state.field(stopField).between(0, view.state.doc.length, from => { out = view.state.doc.lineAt(from).number; });
  return out;
}
export function markedLines({ view }) {
  const out = [];
  view.state.field(pathField).deco.between(0, view.state.doc.length, from => { out.push(view.state.doc.lineAt(from).number); });
  return out;
}
export const marksStale = ({ view }) => view.state.field(pathField).stale;

// the texts of the editor's own panels (search, go to line, folding), in the interface's language
const phrases = () => (getLanguage() === 'pt' ? EDITOR_PHRASES_PT : {});

/** The parse of a source for the lint and the symbols: VHDL, Verilog, or Silinx HLS (its checks' messages as the parse
 *  errors, #1524); `check` given, its diagnostics (a processor's C, core/cpu-c.js, #6127). */
function parseSource(lang, text, path, check = null) {
  if (check) return { units: [], errors: check(text) };
  if (lang === 'c') return { units: [], errors: checkC(text, path).diagnostics };
  try { return (lang === 'vhdl' ? parseVhdl : parseVerilog)(text, path); }
  catch (e) { return { units: [], errors: [{ line: 1, col: 1, message: 'parser crashed: ' + e.message, severity: 'error' }] }; }
}

// ------------------------------------------------------------------ editor factory
// The editor's language of a file (core/editor-langs.js, #6407): its name's, else its checks' (`lang`: a C model's, an
// HDL view's without a name of its own); `cpu`, its processor's (a processor's assembly).
const syntaxFor = (path, lang, cpu) => { const s = editorLangOf(path, { cpu }); return s !== 'text' || lang === 'text' ? s : lang; };

// a language's highlighting (#6407): its own once loaded with its first file (web/js/editor-modes.js), the legacy one (or
// none) until then
// (a file over 1 MB: none, a plain editor staying fast, #6543)
const LARGE = 1_000_000;
function highlightingOf(syntax, lang, size = 0) {
  if (size > LARGE) return [];
  const now = syntaxNow(syntax);
  if (now || !hasSyntax(syntax)) return now ?? languageOf(lang);
  const c = new Compartment();
  return [c.of(languageOf(lang)), ViewPlugin.define(view => {
    let gone = false;
    syntaxOf(syntax).then(ext => { if (!gone) view.dispatch({ effects: c.reconfigure(ext) }); }).catch(() => {});
    return { destroy() { gone = true; } };
  })];
}
// the status line's indentation (#6426)
const indentText = indent => (indent === 'tab' ? 'Tabs' : `Spaces: ${indent}`);

// a text editor's status line (#2763): { el, show(pos) }, the cursor's line and column (0-based pos) and the language
// (its name, core/editor-langs.js's; syntax: the file's language, #6407)
function cursorStatus(path, lang, cpu) {
  const syntax = syntaxFor(path, lang, cpu), name = editorLangName(syntax);
  const st = statusLine();
  // (n: the selections, when more than one; indent: the view's, editor-view.js, #6426)
  return { el: st.el, syntax, show: (p, n = 1, indent = 2) => st.set([{ text: `Ln ${p.line + 1}, Col ${p.ch + 1}`, cls: 'pos' }, n > 1 ? `${n} selections` : '', indentText(indent), name]) };
}

export function createEditor(container, { text = '', lang = 'verilog', path = '', cpu = null, mcu = null, readOnly = false, check = null, project = () => null, breakpoints = false, onChange, onSave, onGotoDefinition, onCursor, onRename, onFix } = {}) {
  // (onChange({ user }): user says whether the change was the user's own in the editor, #534)
  let parsed = { units: [], errors: [] }, syms = new Map(), parsedDoc = null;   // (parsedDoc: the text parsed)
  let externalDiags = [], runDiags = [];   // (runDiags: the console's, its runs', #6465)
  let anns = [];   // the lint annotations shown (with their diagnostic: d), their lines 0-based
  let view = null;

  // positions as { line, ch } (0-based), as the rest of the app counts them
  const posOf = off => { const l = view.state.doc.lineAt(off); return { line: l.number - 1, ch: off - l.from }; };
  const offsetOf = ({ line, ch }) => {
    const doc = view.state.doc, l = doc.line(Math.min(doc.lines, Math.max(1, line + 1)));
    return l.from + Math.min(l.length, Math.max(0, ch));
  };
  const lineText = line => (line >= 0 && line < view.state.doc.lines ? view.state.doc.line(line + 1).text : '');
  const getCursor = () => posOf(view.state.selection.main.head);
  const nav = mountNav({ view: () => view, syntax: syntaxFor(path, lang, cpu), path, project, onGotoDefinition: (...a) => onGotoDefinition?.(...a) });   // (C's, an assembly's, Python's, #6518)
  const status = cursorStatus(path, lang, cpu), viewSettings = mountView(status.syntax);   // (its view: cursors, settings, marks, #6426)
  const showPos = () => status.show(getCursor(), view.state.selection.ranges.length, viewSettings.get().indent);   // (the caller puts it under the editor)
  const setCursor = pos => view.dispatch({ selection: { anchor: offsetOf(pos) }, scrollIntoView: true });
  const posAt = (x, y) => { const off = view.posAtCoords({ x, y }, false); return posOf(off); };
  const lineAtY = y => view.state.doc.lineAt(view.lineBlockAtHeight(y - view.documentTop).from).number - 1;

  const reparse = () => {
    if (lang !== 'vhdl' && lang !== 'verilog' && lang !== 'c' && !check) return;   // (check: an assembly's too, #6465)
    parsedDoc = view.state.doc;
    parsed = parseSource(lang, parsedDoc.toString(), path, check);
    syms = symbolsOf(parsed, lang);
  };

  const lintAnnotations = () => {
    // (a lint forced by the app right after an edit comes before the reparse of the edit's timer)
    if (parsedDoc !== view.state.doc) reparse();
    const out = [];
    const mk = (d, src) => {
      const line = Math.min(view.state.doc.lines - 1, Math.max(0, (d.line || 1) - 1));
      const lt = lineText(line);
      const ch = Math.min(lt.length, Math.max(0, (d.col || 1) - 1));
      let end = ch;
      while (end < lt.length && /[\w$]/.test(lt[end])) end++;
      if (end === ch) end = Math.min(lt.length, ch + 1);
      const from = offsetOf({ line, ch }), to = offsetOf({ line, ch: end });
      out.push({ from, to, line, message: `${src}${drawnMessage(d)}${hintTooltip(d)}`, severity: d.severity === 'warning' ? 'warning' : 'error', diag: d });
    };
    const seen = new Set();
    for (const d of [...(parsed.errors || []), ...externalDiags, ...runDiags]) {
      const k = `${d.line}:${d.message}`;
      if (seen.has(k)) continue;
      seen.add(k); mk(d, '');
    }
    anns = out;
    return out.map(({ from, to, severity, message }) => ({ from, to, severity, message }));
  };

  // (the linter runs on the edits only: new diagnostics of the app are shown at once)
  const lintNow = () => { if (lints) view.dispatch(showDiagnostics(view.state, lintAnnotations())); };

  // (a read-only editor, the HDL generated from a drawing (#1176): no fixes, no rename, no completion, no Tab)
  const ro = () => view.state.readOnly;
  // ---- quick fixes of the errors (editor-fixes.js)
  const { fixesOf, replaceRanges, applyFix, fixesOnLine, showFixMenu, hideLintTip, showLintTip } = mountQuickFixes({
    lang, project, view: () => view, anns: () => anns, ro, offsetOf, getCursor, onFix: (...a) => onFix?.(...a),
  });

  // ---- completion (editor-complete.js)
  const { completions, insertSnippet, renderKind } = mountCompletion({
    lang, path, project, syms: () => syms, view: () => view
  });

  // ---- keys
  function insertSoftTab(v) {
    if (ro()) return true;
    const sel = v.state.selection.main;
    const col = sel.head - v.state.doc.lineAt(sel.head).from, n = getIndentUnit(v.state);   // (its language's, #6407)
    v.dispatch(v.state.replaceSelection(v.state.facet(indentUnit) === '\t' ? '\t' : ' '.repeat(n - (col % n))), { userEvent: 'input' });
    return true;
  }
  const keys = [
    { key: 'Mod-s', run: () => { onSave?.(); return true; } },
    { key: 'Mod-/', run: toggleComment },
    { key: 'Ctrl-q', run: foldCode },
    { key: 'Mod-f', run: openSearchPanel }, { key: 'Mod-Alt-f', run: openSearchPanel }, { key: 'Ctrl-h', run: openSearchPanel },
    { key: 'Cmd-g', run: findNext }, { key: 'Ctrl-g', run: gotoLinePanel },
    { key: 'F12', run: v => { gotoDef(getCursor()); return true; } }, { key: 'Mod-Shift-o', run: () => { if (hasSymbols(status.syntax)) nav.goToSymbol(); return hasSymbols(status.syntax); } },
    { key: 'F2', run: () => { if (!ro()) onRename?.(); return true; } },
    { key: 'Mod-.', run: () => { if (!ro()) showFixMenu(); return true; } },
    { key: 'Tab', run: v => (v.state.selection.ranges.some(r => !r.empty) ? indentMore(v) : insertSoftTab(v)), shift: indentLess },
  ];

  const lints = status.syntax !== 'text';   // (every language's: the compilers' messages on their lines, #6465)
  const phrasing = new Compartment(), readOnliness = new Compartment(), breaking = new Compartment();
  view = new EditorView({
    parent: container,
    state: EditorState.create({
      doc: text,
      extensions: [
        // (the tooltips are the editor's own, below: they stay while the pointer is on them, for their fixes)
        lints ? [linter(() => lintAnnotations(), { delay: 400, tooltipFilter: () => [] }), lintGutter({ tooltipFilter: () => [] })] : [],
        // (the breakpoints' gutter's place held from the start, #6882: its module loaded later, the text moved 14 px right
        // under the pointer, a right-click's Rename Symbol… then off its name)
        breaking.of(breakpoints ? gutter({ class: 'cm-bp-gutter', renderEmptyElements: true }) : []), lineNumbers(), foldGutter(), indentFold, highlightActiveLineGutter(),
        history(), drawSelection(), highlightActiveLine(), bracketMatching(), closeBrackets(),
        highlightSelectionMatches({ wholeWords: true }), search({ top: true }), flashField, pathField, stopField, uncoveredField, peersField, peerSelField,
        highlightingOf(status.syntax, lang, text.length), typingOf(lang), syntaxHighlighting(highlighter), EditorView.editorAttributes.of({ class: 'xl-editor' }), EditorView.contentAttributes.of({ 'aria-label': `${path.split('/').pop() || t('Text')}, ${t(editorLangName(status.syntax))}` }),
        viewSettings.extensions, readOnliness.of(EditorState.readOnly.of(readOnly)), phrasing.of(EditorState.phrases.of(phrases())),
        lang === 'vhdl' || lang === 'verilog' ? autocompletion({ override: [ctx => (ro() ? null : completions(ctx))], icons: false, maxRenderedOptions: 200, addToOptions: [{ render: renderKind, position: 20 }] }) : wordsCompletion(status.syntax, cpu, renderKind, project, mcu),   // (the others', #6488)
        keymap.of([...keys, ...closeBracketsKeymap, ...completionKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap]),
        EditorView.updateListener.of(u => {
          if (u.docChanged) {
            hideLintTip();
            clearTimeout(changeTimer);
            changeTimer = setTimeout(() => { reparse(); }, 250);
            // (user: the change is the user's own, typed, pasted, dropped, undone or redone here, a fix or a
            // snippet of theirs; false: written by setValue, as a command or an Undo of the project writes)
            onChange?.({ user: u.transactions.some(tr => !!tr.annotation(Transaction.userEvent)) });
          }
          if (u.selectionSet) { const p = getCursor(); showPos(); onCursor?.(p.line + 1, p.ch + 1); }
        }),
      ],
    }),
  });
  let changeTimer = null;
  let cleanDoc = view.state.doc;
  reparse(); viewSettings.attach(view); showPos();
  // (a processor's assembly program's breakpoints, its gutter loaded on first use, #6565: web/js/editor-breakpoints.js)
  if (breakpoints) import('./editor-breakpoints.js').then(m => view.dispatch({ effects: breaking.reconfigure(m.breakpointGutter(path)) }));
  // another language: the editor's own texts, and the help of the lint messages
  const offLang = onLanguageChange(() => { view.dispatch({ effects: phrasing.reconfigure(EditorState.phrases.of(phrases())) }); lintNow(); });

  view.dom.addEventListener('mousedown', ev => {
    // a click on the marker of a line: its fixes
    if (ev.button === 0 && ev.target.closest?.('.cm-gutter-lint')) { ev.preventDefault(); showFixMenu(lineAtY(ev.clientY), { left: ev.clientX, bottom: ev.clientY }); return; }
    // go to definition (Cmd/Ctrl + click)
    if (!(ev.metaKey || ev.ctrlKey) || !ev.target.closest?.('.cm-content')) return;
    ev.preventDefault();
    gotoDef(posAt(ev.clientX, ev.clientY));
  });
  view.dom.addEventListener('mouseover', ev => {
    const el = ev.target;
    const marker = el.closest?.('.cm-lint-marker');
    if (marker) {
      const line = lineAtY(ev.clientY);
      const list = anns.filter(a => a.line === line);
      if (list.length) showLintTip(ev, marker, list);
    } else if (el.closest?.('.cm-lintRange')) {
      const mark = el.closest('.cm-lintRange'), b = mark.getBoundingClientRect();
      const off = view.posAtCoords({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }, false);
      const list = anns.filter(a => a.from <= off && off <= a.to);
      if (list.length) showLintTip(ev, mark, list);
    }
  });

  // ---- hover info
  const tip = document.createElement('div');
  tip.className = 'xl-hover-tip';
  tip.style.display = 'none';
  document.body.appendChild(tip);
  let hoverTimer = null;
  view.dom.addEventListener('mousemove', ev => {
    clearTimeout(hoverTimer);
    tip.style.display = 'none';
    if (!ev.target.closest?.('.cm-content')) return;
    hoverTimer = setTimeout(() => {
      const word = wordAt(posAt(ev.clientX, ev.clientY));
      if (!word) return;
      const info = lookupSym(word);
      if (!info) return;
      tip.innerHTML = trustedHtml(`<b>${esc(info.name)}</b> <span class="k">${esc(info.kind)}</span>${info.detail ? `<div class="d">${esc(info.detail)}</div>` : ''}`);
      tip.style.left = `${ev.clientX + 12}px`;
      tip.style.top = `${ev.clientY + 14}px`;
      tip.style.display = 'block';
    }, 450);
  });
  view.dom.addEventListener('mouseleave', () => { clearTimeout(hoverTimer); tip.style.display = 'none'; });

  function wordAt(pos) {
    const line = lineText(pos.line);
    let s = pos.ch, e = pos.ch;
    while (s > 0 && /[\w$]/.test(line[s - 1])) s--;
    while (e < line.length && /[\w$]/.test(line[e])) e++;
    return s < e ? line.slice(s, e) : null;
  }
  function lookupSym(word) {
    const key = lang === 'vhdl' ? word.toLowerCase() : word;
    if (syms.has(key)) return syms.get(key);
    const pj = project();
    const m = pj?.modules?.find(x => (x.lang === 'vhdl' ? x.name === word.toLowerCase() : x.name === word));
    if (m) return { name: m.name, kind: 'module', detail: `${m.file}${m.ports ? '\n' + m.ports : ''}`, module: m };
    return null;
  }

  // ---- go to definition (Cmd/Ctrl + click or F12)
  function gotoDef(pos) {
    const word = wordAt(pos);
    if (!word) return;
    if (hasSymbols(status.syntax)) return void nav.gotoDefinition(word);   // (C's, an assembly's, Python's, #6518)
    const info = lookupSym(word);
    if (!info) return;
    if (info.module) onGotoDefinition?.({ file: info.module.file, line: info.module.line || 1 });
    else if (info.loc) setCursor({ line: info.loc.line - 1, ch: (info.loc.col || 1) - 1 });
  }

  // the editor's commands, by the names of the menus and buttons
  // (findToggle: the Find buttons, a second click closing the find bar, #1328)
  const COMMANDS = { undo, redo, selectAll, findPersistent: openSearchPanel, findToggle: v => (searchPanelOpen(v.state) ? closeSearchPanel(v) : openSearchPanel(v)),
    replace: openSearchPanel, jumpToLine: gotoLinePanel, toggleComment, goToSymbol: () => nav.goToSymbol(), gotoDefinition: () => gotoDef(getCursor()),
    formatDocument: v => formatDocument(v, status.syntax, viewSettings.get().indent) };   // (#6536)

  return {
    view,
    status: status.el,   // (its status line's element, #2763)
    viewSettings, refreshStatus: () => showPos(),   // (its view's settings, its ⋮ menu's, #6426)
    getValue: () => view.state.doc.toString(),
    setValue: v => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v } }),
    focus: () => view.focus(),
    refresh: () => view.requestMeasure(),
    // (where a debugger stopped, #6650: marked, or none)
    markStop(line) { markStop({ view }, line); },
    stopLine: () => stopLineOf({ view }),
    // (the lines a simulation never ran, #8661: marked, or none)
    markUncovered(lines) { markUncovered({ view }, lines); },
    uncoveredLines: () => uncoveredOf({ view }),
    gotoLine(line, col = 1) {
      const off = offsetOf({ line: Math.max(0, line - 1), ch: Math.max(0, col - 1) });
      view.dispatch({ selection: { anchor: off }, effects: [flashLine.of(view.state.doc.lineAt(off).from), EditorView.scrollIntoView(off, { y: 'nearest', yMargin: 120 })] });
      setTimeout(() => view.dispatch({ effects: flashLine.of(null) }), 1500);
      view.focus();
    },
    setDiagnostics(diags) { externalDiags = diags || []; lintNow(); },
    setRunDiagnostics(diags) { const k = JSON.stringify((diags || []).map(d => [d.line, d.col, d.severity, d.message])); if (k !== runDiags.key) { runDiags = Object.assign([...(diags || [])], { key: k }); lintNow(); } },
    /** Lint the text again now (the parser's errors and the diagnostics of setDiagnostics). */
    lintNow,
    insertText(s) { if (ro()) return; const at = view.state.selection.main.head; insertSnippet(s, at, at); view.focus(); },
    /** Read-only or editable again (setValue still writes it: the HDL generated from a drawing, #1176). */
    setReadOnly: v => view.dispatch({ effects: readOnliness.reconfigure(EditorState.readOnly.of(!!v)) }),
    readOnly: ro,
    markClean: (text = null) => { cleanDoc = text === null ? view.state.doc : view.state.toText(text); },   // (text: its file's, not the editor's, #9516)
    isClean: () => view.state.doc.eq(cleanDoc),
    cleanText: () => cleanDoc.toString(),   // (its file's text as last read or saved, #9328)
    destroy() { offLang(); tip.remove(); hideLintTip(); nav.close(); view.destroy(); },
    symbols: hasSymbols(status.syntax),   // (Go to Definition and Go to Symbol… of its own, #6518)
    /** The quick fixes of a diagnostic of this file (on the editor's text), and applying one. */
    quickFixes: d => fixesOf(d),
    applyFix, fixesOnLine, showFixMenu,
    exec: cmd => COMMANDS[cmd]?.(view),
    // the cursor, the selection and the history, positions as { line, ch } (0-based); the other participants' cursors (#3181)
    getCursor, setCursor, posAt, replaceRanges, setPeers: peerSetter(() => view, offsetOf), setPeerSelection: peerSelSetter(() => view), sharedSelection: () => textSelection(view),   // (#4192)
    somethingSelected: () => view.state.selection.ranges.some(r => !r.empty),
    getSelection: () => view.state.selection.ranges.map(r => view.state.sliceDoc(r.from, r.to)).join('\n'),
    replaceSelection: s => !ro() && view.dispatch(view.state.replaceSelection(s), { userEvent: 'input', scrollIntoView: true }),
    historySize: () => ({ undo: undoDepth(view.state), redo: redoDepth(view.state) }),
    /** The lint annotations shown: [{ line (1-based), severity, message }]. */
    diagnostics: () => anns.map(a => ({ line: a.line + 1, severity: a.severity, message: a.diag.message })),
  };
}
