// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A drawing's missing target made from its badge (#7708, the maintainer's): a CPU node's drawing's [C], [C++] or [Py] not
// made, clicked, makes its code from the drawing (core/drawing-sync.js adoptDrawing, through the drawings' check, as the
// project's opening and the flows make it) and opens it, the console saying so; a drawing with errors says them and opens
// the drawing; a file in the way said (never overwritten: a file changed by hand is kept in a version, #7647). Loaded when
// used (the start-up's budget).
import { S } from './app.js';
import { appLog } from './console.js';
import { pageStore, serialDrawings } from './page-store.js';

/** The drawing `path`'s missing code made and opened: `why` its errors (none: made), `lang` its badge's language (C, C++,
 *  Py), `open` the drawing's opening, `openCode(file)` its code's, `codeOf()` its code now (its generatedFile, when in the
 *  project folder). */
export async function makeTarget(path, { why = '', lang = 'C', open, openCode, codeOf }) {
  const name = lang === 'Py' ? 'MicroPython' : lang;
  if (why) { appLog(`WARNING: ${path}: its ${name} not made: it has errors: ${why}`, 'warn'); return open(); }
  const { checkProjectDrawings } = await import('./drawing-check.js');
  const r = await checkProjectDrawings({ only: [path], make: true });
  if (r?.written.length) await (await import('./project.js')).reloadProject(false);
  const code = codeOf();
  if (code) return openCode(code);
  // (not made: why, said by the drawings' adoption, a file in its way)
  const a = await serialDrawings(async () => (await import('/core/drawing-sync.js')).adoptDrawing(pageStore(), S.project.name, path, { deleted: true }));
  for (const m of a?.messages ?? [`WARNING: ${path}: its ${name} not made`]) appLog(m, /^WARNING: /.test(m) ? 'warn' : 'info');
  return open();
}
