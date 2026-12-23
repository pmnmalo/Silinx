// The text editor's completion and hover in the languages other than VHDL and Verilog (#6488; theirs: editor-complete.js):
// the words of the language and of its device (core/editor-vocab.js: an assembly's instructions, directives, registers,
// bits and vectors; C's keywords and types, its processor's registers) and the file's own names, as typed from the second
// letter (Ctrl+Space too), not in a comment or a string; a register's or a bit's address or number on hover. The Arduino's,
// MicroPython's and CircuitPython's APIs (core/editor-api.js, #6507): their names, a module's or a class's members after a
// dot, a name's signature and help on hover, and a call's signature above it while its arguments are typed. Python keeps
// its grammar's completion too (lang-python's); a plain text, a JSON or a CSV none.
// After an assembly's instruction that takes a register's address (out, sbi, a PIC24's bset…), the registers come before
// the bits (#6572).
//
//   wordsCompletion(syntax, cpu, renderKind, project, mcu)   // the editor's extensions ([] for a language with none); project():
//                                                     // the editor's project (a constraints file's data, #6512)
import { EditorState, StateField } from '@codemirror/state';
import { hoverTooltip, showTooltip } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { autocompletion } from '@codemirror/autocomplete';
import { firstWords, vocabularyOf, wordInfo } from '/core/editor-vocab.js';
import { apiOf, membersOf, apiEntry } from '/core/editor-api.js';
import { CONSTRAINT_FORMATS, constraintsWords } from '/core/constraints-words.js';
import { getLanguage } from './i18n.js';

const NONE = new Set(['text', 'json', 'csv', 'vhdl', 'verilog', 'systemverilog']);
const OWN = /[A-Za-z_][\w$]{2,}/g;   // (the file's names: 3 letters or more)
const helpOf = (x) => x.help[getLanguage() === 'pt' ? 'pt' : 'en'];
const apiOption = (x) => ({ label: x.label, type: x.type, detail: x.sig, info: helpOf(x) });
// a constraints file's words (#6512): its top's ports, its board's pins, its I/O standards, its keywords (project(): the
// editor's project, its constraints' data); a word there may start with a digit (a pin, 35) or a '-' (-nowarn)
const constraintsOf = (syntax, project) => (CONSTRAINT_FORMATS.includes(syntax) ? constraintsWords(syntax, project?.()?.constraints ?? {}) : []);
const wordOf = (syntax) => (CONSTRAINT_FORMATS.includes(syntax) ? /-?[\w$]+/ : /\.?[A-Za-z_$][\w$]*/);
const inText = (state, pos) => /comment|string/i.test(syntaxTree(state).resolveInner(pos, -1).name);

// the completion source of a language: its API's names (a module's or a class's members after a dot), its vocabulary,
// the file's names
function source(syntax, cpu, { words = true, project = null, mcu = null } = {}) {
  return (ctx) => {
    if (inText(ctx.state, ctx.pos)) return null;
    const text = ctx.state.doc.toString(), api = apiOf(syntax, text, cpu);
    const dot = api && ctx.matchBefore(/[A-Za-z_]\w*\.\w*$/);
    if (dot) {
      const [owner, typed] = ctx.state.sliceDoc(dot.from, dot.to).split('.');
      const members = membersOf(api, owner, text);
      return members.length ? { from: dot.to - typed.length, options: members.map(apiOption), validFor: /^\w*$/ } : null;
    }
    const word = ctx.matchBefore(wordOf(syntax));
    if (!ctx.explicit && (!word || word.to - word.from < 2)) return null;
    const typed = word ? ctx.state.sliceDoc(word.from, word.to) : '';
    const from = word ? word.from : ctx.pos, line = ctx.state.doc.lineAt(from);
    const first = firstWords(syntax, ctx.state.sliceDoc(line.from, from), mcu);
    return { from, options: optionsOf(text, syntax, cpu, typed, api, words, project, first, mcu), validFor: /^[-.]?[\w$]*$/ };
  };
}
function optionsOf(text, syntax, cpu, typed, api, words, project, first, mcu) {
  const apis = (api?.globals ?? []).map(apiOption), vocab = words ? [...constraintsOf(syntax, project), ...vocabularyOf(syntax, cpu, mcu)] : [];
  const have = new Set([...apis, ...vocab].map((w) => w.label));
  const own = words ? [...new Set(text.match(OWN) || [])].filter((w) => w !== typed && !have.has(w)).map((label) => ({ label, type: 'text' })) : [];
  return [...apis, ...own, ...vocab.map((w) => ({ label: w.label, type: w.type, detail: w.detail, ...(first?.(w) && { boost: 50 }) }))];
}

// a word's information on hover: an API's name's signature and help, a register's or a bit's address or number
const hover = (syntax, cpu, project, mcu) => hoverTooltip((view, pos) => {
  const line = view.state.doc.lineAt(pos), at = pos - line.from;
  const m = [...line.text.matchAll(new RegExp(`(?:([A-Za-z_]\\w*)\\.)?(${wordOf(syntax).source})`, 'g'))].find((x) => x.index + (x[1] ? x[1].length + 1 : 0) <= at && at <= x.index + x[0].length);
  if (!m) return null;
  const text = view.state.doc.toString(), api = apiOf(syntax, text, cpu), entry = apiEntry(api, m[2], m[1] ?? null, text);
  const info = entry ? null : wordInfo(m[2], syntax, cpu, mcu) ?? constraintsOf(syntax, project).find((w) => w.label === m[2]) ?? null;
  const said = entry ? `${entry.sig}\n${helpOf(entry)}` : info?.detail ? `${info.label}: ${info.detail}` : null;
  if (!said) return null;
  const from = line.from + m.index + (m[1] ? m[1].length + 1 : 0);
  return { pos: from, end: from + m[2].length, above: true, create() {
    const dom = document.createElement('div');
    dom.className = 'xl-word-tip';
    dom.setAttribute('data-no-i18n', '');
    dom.textContent = said;
    return { dom };
  } };
});

// the call the cursor is in: { name, owner, arg (its argument's index), at (its '(''s position) }, or null
function callAt(state) {
  const pos = state.selection.main.head, line = state.doc.lineAt(pos), before = line.text.slice(0, pos - line.from);
  let depth = 0, arg = 0;
  for (let i = before.length - 1; i >= 0; i--) {
    const ch = before[i];
    if (ch === ')') depth++;
    else if (ch === '(' && depth) depth--;
    else if (ch === ',' && !depth) arg++;
    else if (ch === '(') {
      const m = /(?:([A-Za-z_]\w*)\.)?([A-Za-z_]\w*)\s*$/.exec(before.slice(0, i));
      return m ? { name: m[2], owner: m[1] ?? null, arg, at: line.from + i } : null;
    }
  }
  return null;
}
// a call's signature above it while its arguments are typed, the current argument in bold
const signature = (syntax, cpu) => StateField.define({
  create: () => null,
  update(tip, tr) {
    if (!tr.docChanged && !tr.selection) return tip;
    const call = callAt(tr.state);
    if (!call || inText(tr.state, tr.state.selection.main.head)) return null;
    const text = tr.state.doc.toString(), entry = apiEntry(apiOf(syntax, text, cpu), call.name, call.owner, text);
    if (!entry || entry.type === 'constant' || !entry.sig.includes('(')) return null;
    return { pos: call.at, above: true, create() {
      const dom = document.createElement('div');
      dom.className = 'xl-word-tip xl-signature';
      dom.setAttribute('data-no-i18n', '');
      const [head, rest = ''] = entry.sig.split(/\((.*)\)/s);
      const args = rest ? rest.split(/,\s*/) : [];
      dom.append(`${head}(`, ...args.flatMap((a, i) => [i ? ', ' : '', i === call.arg ? Object.assign(document.createElement('b'), { textContent: a }) : a]), ')');
      dom.append(Object.assign(document.createElement('div'), { className: 'xl-signature-help', textContent: helpOf(entry) }));
      return { dom };
    } };
  },
  provide: (f) => showTooltip.from(f),
});

/** The completion, hover and signature help of the language `syntax` for the processor `cpu` (its device `mcu`: an AVR's
 *  registers are its chip's, #10121): the editor's extensions;
 *  [] for a language with none here (VHDL's and Verilog's are editor-complete.js's). `renderKind` draws a word's kind
 *  letter. */
export function wordsCompletion(syntax, cpu, renderKind, project = null, mcu = null) {
  if (NONE.has(syntax)) return [];
  const list = autocompletion({ icons: false, maxRenderedOptions: 200, addToOptions: [{ render: renderKind, position: 20 }] });
  // (one source for the editor: the completion knows a query's source by its identity; Python's: its API's only, its
  // grammar's completion giving its names and words)
  const words = source(syntax, cpu, { words: syntax !== 'python', project, mcu });
  return [list, EditorState.languageData.of(() => [{ autocomplete: words }]), hover(syntax, cpu, project, mcu), signature(syntax, cpu)];
}
