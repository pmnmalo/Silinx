// The text editor's view (#6426): its multiple cursors (Ctrl+D / Cmd+D the next occurrence, Alt+click another cursor,
// Alt+drag a rectangle, Esc back to one), and its settings, the items of its toolbar's ⋮ menu: Indentation (Spaces: 2,
// Spaces: 4, Tabs), Show Whitespace, Indent Guides, Word Wrap. Each editor's settings are its own (docs/UI-GUIDELINES.md,
// "Its view is its own"); the last ones chosen for a language are remembered for its next editor (localStorage, its
// language's key), its defaults its language's (core/editor-langs.js: Python's 4 spaces). The view only: no MCP tool.
//
//   const v = mountView(syntax);        // syntax: core/editor-langs.js's language
//   v.extensions                        // the editor's (EditorState.create)
//   v.attach(view)                      // the editor made: its settings applied from now on
//   v.get() / v.set({ wrap: true })     // { indent: 2 | 4 | 'tab', whitespace, guides, wrap }
//   viewMenu(editor)                    // its ⋮ menu (toolbar-menu.js): { el, … }
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView, ViewPlugin, Decoration, rectangularSelection, crosshairCursor, highlightWhitespace, highlightTrailingWhitespace } from '@codemirror/view';
import { indentUnit } from '@codemirror/language';
import { EDITOR_LANGS } from '/core/editor-langs.js';
import { prefKey } from './prefs.js';
import { scrollMarks } from './editor-marks.js';
import { formatSource } from '/core/format-source.js';
import { toolbarMenu, menuChoice, menuCheck } from './toolbar-menu.js';
import { h } from './ui.js';

const KEYS = ['indent', 'whitespace', 'guides', 'wrap'];
/** A language's default settings. */
const viewDefaults = (syntax) => ({ indent: (EDITOR_LANGS[syntax] ?? EDITOR_LANGS.text).indent, whitespace: false, guides: true, wrap: false });
const EDITOR_VIEW_KEY = syntax => prefKey(`silinx.editor.${syntax}.view`);
const valid = { indent: (v) => v === 2 || v === 4 || v === 'tab', whitespace: (v) => typeof v === 'boolean', guides: (v) => typeof v === 'boolean', wrap: (v) => typeof v === 'boolean' };

/** The settings remembered for a language (its defaults where none, or one not valid). */
function readView(syntax) {
  const out = viewDefaults(syntax);
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(EDITOR_VIEW_KEY(syntax)) || 'null'); } catch { /* none */ }
  for (const k of KEYS) if (saved && valid[k](saved[k])) out[k] = saved[k];
  return out;
}
function saveView(syntax, v) {
  try { localStorage.setItem(EDITOR_VIEW_KEY(syntax), JSON.stringify(v)); } catch { /* not kept: a private window */ }
}

// ------------------------------------------------------------------ indent guides
// a thin line at each indentation level of a line's leading spaces and tabs (a mark on the character at each level's start)
const GUIDE = Decoration.mark({ class: 'cm-indent-guide' });
function guideMarks(view) {
  const unit = view.state.facet(indentUnit), size = unit === '\t' ? view.state.tabSize : unit.length, tab = view.state.tabSize;
  const marks = [];
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = view.state.doc.lineAt(pos);
      const lead = /^[ \t]*/.exec(line.text)[0];
      if (lead.length < line.length) {   // (not a blank line's)
        for (let i = 0, col = 0; i < lead.length; i++) {
          if (col % size === 0) marks.push(GUIDE.range(line.from + i, line.from + i + 1));
          col = lead[i] === '\t' ? col + tab - (col % tab) : col + 1;
        }
      }
      pos = line.to + 1;
    }
  }
  return Decoration.set(marks, true);
}
const indentGuides = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = guideMarks(view); }
  update(u) { if (u.docChanged || u.viewportChanged || u.startState.facet(indentUnit) !== u.state.facet(indentUnit)) this.decorations = guideMarks(u.view); }
}, { decorations: (p) => p.decorations });

// ------------------------------------------------------------------ the settings as extensions
const indentOf = (indent) => (indent === 'tab' ? [indentUnit.of('\t'), EditorState.tabSize.of(4)] : [indentUnit.of(' '.repeat(indent)), EditorState.tabSize.of(indent)]);
const PARTS = {
  indent: (v) => indentOf(v.indent),
  whitespace: (v) => (v.whitespace ? [highlightWhitespace(), highlightTrailingWhitespace()] : []),
  guides: (v) => (v.guides ? indentGuides : []),
  wrap: (v) => (v.wrap ? EditorView.lineWrapping : []),
};

/** An editor's view: its extensions (its multiple cursors, its settings), attach(view), get(), set(changes). */
export function mountView(syntax) {
  let now = readView(syntax), view = null;
  const parts = Object.fromEntries(KEYS.map((k) => [k, new Compartment()]));
  return {
    extensions: [
      EditorState.allowMultipleSelections.of(true), rectangularSelection(), crosshairCursor(), scrollMarks,
      // (Format Document's Shift+Alt+F by its key, not its character: a Mac's Option+Shift+F types one, #6536)
      EditorView.domEventHandlers({ keydown: (e, v) => {
        if (e.code !== 'KeyF' || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return false;
        e.preventDefault();
        formatDocument(v, syntax, now.indent);
        return true;
      } }),
      ...KEYS.map((k) => parts[k].of(PARTS[k](now))),
    ],
    attach(v) { view = v; },
    get: () => ({ ...now }),
    set(changes) {
      const next = { ...now };
      for (const k of KEYS) if (Object.hasOwn(changes, k) && valid[k](changes[k])) next[k] = changes[k];
      const changed = KEYS.filter((k) => next[k] !== now[k]);
      if (!changed.length) return;
      now = next;
      saveView(syntax, now);
      view?.dispatch({ effects: changed.map((k) => parts[k].reconfigure(PARTS[k](now))) });
    },
  };
}

/** Format Document (#6536, core/format-source.js, the MCP's format_file's): the editor's text (`view`, its language
 *  `syntax`, its indentation `indent`) formatted in one undoable edit, line by line where its lines stay (the cursor
 *  where it was); whether it changed. */
export function formatDocument(view, syntax, indent) {
  if (view.state.readOnly) return false;
  const doc = view.state.doc, text = doc.toString(), out = formatSource(text, syntax, { indent });
  if (out === text) return false;
  const lines = out.replace(/\r?\n$/, '').split(/\r?\n/);
  const same = lines.length === doc.lines || (lines.length === doc.lines - 1 && !doc.line(doc.lines).length);
  const changes = same ? lines.flatMap((l, i) => (doc.line(i + 1).text === l ? [] : [{ from: doc.line(i + 1).from, to: doc.line(i + 1).to, insert: l }]))
    : [{ from: 0, to: doc.length, insert: out }];
  // (line by line: the file's last line end, when it had none)
  if (same && !/\n$/.test(text) && /\n$/.test(out)) changes.push({ from: doc.length, insert: /\r\n$/.test(out) ? '\r\n' : '\n' });
  view.dispatch({ changes, userEvent: 'input.format', scrollIntoView: true });
  return true;
}

/** The text editor's ⋮ menu: its view's settings (editor: createEditor's, its viewSettings). */
export function viewMenu(editor) {
  const s = editor.viewSettings, v = s.get();
  const after = () => editor.refreshStatus?.();
  return toolbarMenu([
    ...menuChoice('Indentation', [{ value: 2, label: 'Spaces: 2' }, { value: 4, label: 'Spaces: 4' }, { value: 'tab', label: 'Tabs' }],
      { value: v.indent, onChange: (indent) => { s.set({ indent }); after(); } }),
    menuCheck('Show Whitespace', { checked: v.whitespace, onChange: (whitespace) => s.set({ whitespace }) }),
    menuCheck('Indent Guides', { checked: v.guides, onChange: (guides) => s.set({ guides }) }),
    menuCheck('Word Wrap', { checked: v.wrap, onChange: (wrap) => s.set({ wrap }) }),
    // (Go to Symbol…: C's, an assembly's, Python's, #6518)
    ...(editor.symbols ? [h('button', { type: 'button', class: 'tb-menu-item', onclick: () => editor.exec('goToSymbol') }, 'Go to Symbol…')] : []),
    // (Format Document, #6536: not a read-only file's)
    h('button', { type: 'button', class: 'tb-menu-item', 'data-format': '', onclick: () => editor.exec('formatDocument') }, 'Format Document'),
  ], { title: 'Indentation, whitespace and wrapping', btnClass: 'tb-btn' });
}
