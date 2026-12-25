// The kinds of drawing, a row for each (#10703), and the patterns of their files made from the rows: a new kind is a row
// here, and a list of kinds written elsewhere is refused by test/drawing-kinds.test.js, but the deliberate subsets it names,
// each with its reason. Then what a shared project's participants edit live of them (#3183, phase 3 of #3180): their
// structure is core/collab-model.js's. A light module that imports none, read by the pages at start-up.

/** The kinds, by their files' names (`<name>.<kind>.json`): `indent`, the indentation its editor saves it with, kept
 *  by a command of the project that rewrites it (#10704); `newline`, whether that editor ends it with one (#10852);
 *  `live`, the kind it is edited live as (a Boolean function as the truth table it is), if any. */
export const DRAWING_KINDS = Object.freeze({
  sch: { indent: 1, live: 'sch' }, asm: { indent: 2, live: 'asm' }, fsm: { indent: 2, live: 'fsm' },
  tt: { indent: 2, live: 'tt' }, bool: { indent: 2, live: 'tt' },
  pn: { indent: 2, live: 'pn' }, circ: { indent: 2, live: 'circ' },
  regs: { indent: 2, newline: true },
});
/** The kinds as a pattern's alternatives, sch|asm|…: for a pattern that has others beside them. */
export const VIEW_KINDS = Object.keys(DRAWING_KINDS).join('|');
/** A drawing's file, its kind the first group. */
export const VIEW_RE = new RegExp(`\\.(${VIEW_KINDS})\\.json$`, 'i');
/** A truth table's file, or a Boolean function's. */
export const TABLE_RE = /\.(tt|bool)\.json$/i;
const rowOf = path => DRAWING_KINDS[VIEW_RE.exec(String(path))?.[1].toLowerCase()];
/** The text of the drawing `d` at `path` when a command rewrites it, as its editor saves it (another file's: 1 space). */
export const drawingText = (path, d) => { const k = rowOf(path); return JSON.stringify(d, null, k?.indent ?? 1) + (k?.newline ? '\n' : ''); };

/** The kind of the drawing at `path` that is edited live (null: none). */
export const drawingKind = path => rowOf(path)?.live ?? null;
export const liveDrawing = p => drawingKind(p) !== null;

/** The view settings of each kind that has some (collab-model.js's kinds' `view`): a schematic's and a circuit's wires. */
export const VIEW_FIELDS = Object.freeze({ sch: Object.freeze(['wireStyle']), circ: Object.freeze(['wireStyle']) });
/** A drawing's view settings (#4239): how each participant sees it (a schematic's or a circuit's wires drawn Direct,
 *  Orthogonal or Curved, core/wire-style.js), each one's own, never shared: left out of the structure, its file's kept
 *  by the owner's writes. [] for a kind that has none. */
export const viewFields = path => VIEW_FIELDS[drawingKind(path)] || [];
/** A model with its view settings left out (a copy). */
export function withoutView(path, model) {
  const out = { ...model };
  for (const k of viewFields(path)) delete out[k];
  return out;
}
/** A model with the view settings of `from` (a model, or a file's text: the owner's file, the editor's own model) put
 *  back; a copy. */
export function withView(path, model, from) {
  let v = from;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const out = withoutView(path, model);
  for (const k of viewFields(path)) if (v && typeof v === 'object' && k in v) out[k] = v[k];
  return out;
}
