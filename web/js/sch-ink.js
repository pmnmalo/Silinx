// The schematic editor's handwritten input (#1067): a circuit drawn by hand (ink-schematic-dialog.js) becomes the
// editor's drawing — its symbols, wires, I/O markers and net names replaced, the document's own settings kept — in
// one edit (Undo brings the drawing before back).
//
//   handwrittenSchematicInto(ed); ed: the editor's { doc(), replace(parts), fit(), message(text) }
export async function handwrittenSchematicInto(ed) {
  const { handwrittenSchematic } = await import('./ink-schematic-dialog.js');
  const d = ed.doc();
  const r = await handwrittenSchematic({ name: d.name, lang: d.lang, replaces: d.symbols.length + d.wires.length + d.ports.length + d.labels.length > 0 });
  if (r) drawnInto(ed, r);
}

/** The circuit drawn (core/ink/schematic-doc.js's { doc, warnings }) made the editor's drawing, what to check said in the console. */
export function drawnInto(ed, r) {
  const d = ed.doc();
  const { symbols, wires, ports, labels, sheet } = r.doc;
  ed.replace({ symbols, wires, ports, labels, sheet: { w: Math.max(sheet.w, d.sheet?.w || 0), h: Math.max(sheet.h, d.sheet?.h || 0) } });
  ed.fit();
  // (a wire that could not be routed clear of the others: in the console, #10792)
  for (const w of new Set(r.warnings)) ed.message(`WARNING: ${w}`);
}
