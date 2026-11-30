// The text editor's completion and hover in the languages other than VHDL and Verilog (#6488; theirs: editor-complete.js):
// the words of the language and of its device (core/editor-vocab.js: an assembly's instructions, directives, registers,
// bits and vectors; C's keywords and types, its processor's registers) and the file's own names, as typed from the second
// letter (Ctrl+Space too), not in a comment or a string; a register's or a bit's address or number on hover. Python keeps
// its grammar's completion (lang-python's); a plain text, a JSON or a CSV none.
//
//   wordsCompletion(syntax, cpu, renderKind)   // the editor's extensions ([] for a language with none)
import { EditorState } from '@codemirror/state';
import { hoverTooltip } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { autocompletion } from '@codemirror/autocomplete';
import { vocabularyOf, wordInfo } from '/core/editor-vocab.js';

const NONE = new Set(['text', 'json', 'csv', 'vhdl', 'verilog', 'systemverilog']);
const OWN = /[A-Za-z_][\w$]{2,}/g;   // (the file's names: 3 letters or more)

// the completion source of a language: its vocabulary and the file's names
function source(syntax, cpu) {
  return (ctx) => {
    const word = ctx.matchBefore(/\.?[A-Za-z_$][\w$]*/);
    if (!word || (!ctx.explicit && word.to - word.from < 2)) return ctx.explicit ? { from: ctx.pos, options: optionsOf(ctx.state, syntax, cpu, '') } : null;
    if (/comment|string/i.test(syntaxTree(ctx.state).resolveInner(ctx.pos, -1).name)) return null;
    return { from: word.from, options: optionsOf(ctx.state, syntax, cpu, ctx.state.sliceDoc(word.from, word.to)), validFor: /^\.?[\w$]*$/ };
  };
}
function optionsOf(state, syntax, cpu, typed) {
  const vocab = vocabularyOf(syntax, cpu), have = new Set(vocab.map((w) => w.label));
  const own = [...new Set(state.doc.toString().match(OWN) || [])].filter((w) => w !== typed && !have.has(w)).map((label) => ({ label, type: 'text' }));
  return [...own, ...vocab.map(({ label, type, detail }) => ({ label, type, detail }))];
}

// a word's address or number on hover (a register's, a bit's, a vector's)
const hover = (syntax, cpu) => hoverTooltip((view, pos) => {
  const line = view.state.doc.lineAt(pos), at = pos - line.from;
  const m = [...line.text.matchAll(/\.?[A-Za-z_$][\w$]*/g)].find((x) => x.index <= at && at <= x.index + x[0].length);
  const info = m && wordInfo(m[0], syntax, cpu);
  if (!info?.detail) return null;
  return { pos: line.from + m.index, end: line.from + m.index + m[0].length, above: true, create() {
    const dom = document.createElement('div');
    dom.className = 'xl-word-tip';
    dom.setAttribute('data-no-i18n', '');
    dom.textContent = `${info.label}: ${info.detail}`;
    return { dom };
  } };
});

/** The completion and hover of the language `syntax` for the processor `cpu`: the editor's extensions; [] for a language
 *  with none here (VHDL's and Verilog's are editor-complete.js's). `renderKind` draws a word's kind letter. */
export function wordsCompletion(syntax, cpu, renderKind) {
  if (NONE.has(syntax)) return [];
  const list = autocompletion({ icons: false, maxRenderedOptions: 200, addToOptions: [{ render: renderKind, position: 20 }] });
  // (Python: its grammar's completion only, lang-python's)
  if (syntax === 'python') return list;
  // (one source for the editor: the completion knows a query's source by its identity)
  const words = source(syntax, cpu);
  return [list, EditorState.languageData.of(() => [{ autocomplete: words }]), hover(syntax, cpu)];
}
