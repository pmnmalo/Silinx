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
  ], { title: 'Indentation, whitespace and wrapping', btnClass: 'tb-btn' });
}
