// A drawing's editor and its model (#3183), as the live binding (collab-drawing.js) and the pages that start up without
// it read them: a module of its own, without Yjs, so that Yjs loads only with a shared or followed project (#8442).
//   editorOf(d) -> the drawing's editor | null      modelOf(editor) -> its model

/** The editor of a drawing edited live (#3183: a state diagram's, a truth table's, an ASM chart's, a Petri net's, a
 *  schematic's, a circuit's: #4203), null: none; modelOf(editor): its model (a schematic's, its document). */
export const editorOf = d => d?.fsmEditor || d?.ttEditor || d?.asmEditor || d?.petriEditor || d?.schEditor || d?.circuitEditor || null;
export const modelOf = ed => (ed.getModel ? ed.getModel() : ed.getDoc());
