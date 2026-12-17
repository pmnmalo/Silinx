// The drawings a shared project's participants edit live (#3183, phase 3 of #3180), by kind: one editor after the other,
// as the issue orders them (the FSM first, the schematic last): every drawing now, the breadboard circuit too (#4203). Their structure: core/collab-model.js; this module is
// light, read by the pages at start-up (web/js/collab-state.js).
const LIVE_KINDS = Object.freeze({ fsm: /\.fsm\.json$/i, tt: /\.(bool|tt)\.json$/i, asm: /\.asm\.json$/i, pn: /\.pn\.json$/i, sch: /\.sch\.json$/i, circ: /\.circ\.json$/i });

/** The kind of the drawing at `path` that is edited live (null: none). */
export function drawingKind(path) {
  for (const [k, re] of Object.entries(LIVE_KINDS)) if (re.test(String(path))) return k;
  return null;
}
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
