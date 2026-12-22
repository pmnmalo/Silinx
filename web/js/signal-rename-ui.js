// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A drawing's signal renamed from its Properties (#7644, the maintainer's): a state diagram's, an ASM chart's or a Petri
// net's input, output, register, clock or reset, when its name's field is left (or on Enter): one project command (one
// Undo, web/js/history.js), core/rename-signal-project.js as the MCP's rename_signal: the drawing everywhere, the module's
// port in its instances (HDL, schematics), its symbol, its device's constraints; a version of the project kept first when
// an HDL source or a constraints file changes (#5740). Refused: its reason in the console, the field its old name again.
// The drawing's editor, opened again from its file once the command is done, shows the new name (Undo's too: history's).
import { S, closeDoc, openFile } from './app.js';
import { docsState } from './state-docs.js';
import { runAction } from './ui.js';
import { appLog, commandError, commandWarning } from './console.js';
import { reloadProject } from './project.js';
import { markStale, saveAll } from './processes.js';
import { pageStore, serialDrawings } from './page-store.js';

// (the drawings' own files: a rename's; the others, hand-written, a version kept before them)
const DRAWN = /\.(fsm|asm|pn|sch)\.json$|\.sym\.json$/i;

// the drawing `file`'s open document opened again from its file (saved before the command: no change of its own lost)
async function reopen(file, name) {
  if (S.project?.name !== name) return;   // (another project opened meanwhile: its document of that path not touched, #9391)
  const d = docsState.docs.find((x) => String(x.id || '').replace(/^[a-z]+:/, '') === file);
  if (!d) return;
  d.dirty = false; clearTimeout(d._autosave);
  await closeDoc(d);
  await openFile(file);
}

/** The signal `from` of the drawing `file` renamed `to` everywhere: true when done, false when refused (said). */
export async function renameSignalCommand(file, from, to) {
  const n = String(to ?? '').trim();
  if (!S.project || n === from) return n === from;
  await saveAll({ quiet: true });
  const name = S.project.name;
  return runAction('Rename Signal', async () => {
    try {
      const { renameSignalInProject } = await import('/core/rename-signal-project.js');
      const r = await serialDrawings(() => renameSignalInProject(pageStore(), name, file, from, n, {
        before: async ({ changed }) => { if (changed.some((p) => !DRAWN.test(p))) await (await import('./versions.js')).versionBefore('Rename Signal in HDL'); },
      }));
      await reloadProject(false);
      markStale();
      appLog(r.message, 'ok');
      for (const w of r.warnings) commandWarning('Rename', w);
      for (const m of r.hdl) appLog(m, /^ERROR/.test(m) ? 'err' : /^WARNING/.test(m) ? 'warn' : 'info');
      await reopen(file, name);
      return true;
    } catch (e) {
      commandError('Rename', e.message);
      return false;
    }
  });
}
