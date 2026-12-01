// The text editor's scrollbar marks (#6426, chosen over a minimap: no width taken from the code): a narrow strip at the
// editor's right, a mark at the height of each line with an error (red), a warning (yellow), or an occurrence of the
// search (its panel open) or of the word selected (blue: highlightSelectionMatches' whole words); a click goes to its line.
//   scrollMarks     // the editor's extension
//   (marksOf(state): Map line (1-based) -> 'error' | 'warning' | 'match', the most serious of the line's)
import { ViewPlugin } from '@codemirror/view';
import { forEachDiagnostic } from '@codemirror/lint';
import { getSearchQuery, searchPanelOpen } from '@codemirror/search';
import { escRegExp } from '/core/escape.js';

const MAX = 500;   // (the occurrences marked at most)
const RANK = { match: 1, warning: 2, error: 3 };

/** The marks of an editor's state: Map line -> its kind. */
function marksOf(state) {
  const doc = state.doc, out = new Map();
  const put = (pos, kind) => { const n = doc.lineAt(pos).number; if ((RANK[out.get(n)] ?? 0) < RANK[kind]) out.set(n, kind); };
  forEachDiagnostic(state, (d, from) => { if (d.severity === 'error' || d.severity === 'warning') put(from, d.severity); });
  const q = searchPanelOpen(state) ? getSearchQuery(state) : null;
  if (q?.valid && q.search) {
    const c = q.getCursor(state);
    for (let i = 0, r = c.next(); !r.done && i < MAX; r = c.next(), i++) put(r.value.from, 'match');
    return out;
  }
  // (the word selected, whole, as highlightSelectionMatches marks it)
  const sel = state.selection.main, word = sel.empty || sel.to - sel.from > 100 ? '' : state.sliceDoc(sel.from, sel.to);
  if (!/^[\w$]+$/.test(word)) return out;
  const re = new RegExp(`(?<![\\w$])${escRegExp(word)}(?![\\w$])`, 'g'), text = doc.toString();
  for (let i = 0, m = re.exec(text); m && i < MAX; m = re.exec(text), i++) put(m.index, 'match');
  return out;
}

export const scrollMarks = ViewPlugin.fromClass(class {
  constructor(view) {
    this.view = view;
    this.dom = document.createElement('div');
    this.dom.className = 'cm-scroll-marks';
    this.dom.setAttribute('aria-hidden', 'true');
    this.dom.addEventListener('mousedown', (e) => {
      const n = Number(e.target.dataset?.line);
      if (!n) return;
      e.preventDefault();
      const line = view.state.doc.line(Math.min(n, view.state.doc.lines));
      view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
      view.focus();
    });
    view.dom.append(this.dom);
    this.draw();
  }
  update(u) { if (u.docChanged || u.selectionSet || u.geometryChanged || u.transactions.some((t) => t.effects.length)) this.draw(); }
  draw() {
    const { state } = this.view, lines = state.doc.lines, marks = marksOf(state);
    this.dom.style.top = `${this.view.scrollDOM.offsetTop}px`;   // (below the search panel, when it is open)
    this.dom.replaceChildren(...[...marks].map(([n, kind]) => {
      const m = document.createElement('div');
      m.className = `cm-scroll-mark ${kind}`;
      m.dataset.line = String(n);
      m.style.top = `${(100 * (n - 1)) / Math.max(1, lines)}%`;
      return m;
    }));
  }
  destroy() { this.dom.remove(); }
});
