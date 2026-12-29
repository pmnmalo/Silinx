// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project opened whose FPGA's top module is a module of the bench (#10770: one saved before it was refused, an assistant's
// of 16.0 above all): the move into the FPGA offered, in one console line a top (not a dialog: the project opens as it is),
// its two buttons the answers: Move to ▸'s move of the module (none for a circuit, which no FPGA takes, #8042), or Not Now, remembered in this browser (never in the
// project, which its opening does not change) and the project silent from then on; not answered, offered again at its next
// opening. Offered only where the move can be done: not in a project followed (its owner's to move), one saved by a newer
// Silinx or open on a phone (read-only), nor before the project is trusted (web/js/project.js trustProject offers it then).
import { S } from './app.js';
import { appLog, commandWarning } from './console.js';
import { runAction } from './ui.js';
import { prefKey } from './prefs.js';
import { pageStore } from './page-store.js';
import { following } from './collab-state.js';
import { designState } from './state-design.js';
import { moduleAt } from './place-modules.js';
import { phoneNotice } from './phone-readonly.js';
import { isTrusted } from '/core/trust.js';
import { guardContext } from '/core/source-guard.js';
import { benchTops } from '/core/bench-top.js';
import { placeOfFile } from '/core/module-places.js';
import { readBenchModel, BENCH_PATH } from '/core/bench-doc.js';

const KEY = prefKey('silinx.benchTop.notNow'), MOST = 500;   // the projects' tops answered Not Now, the last ones
const keyOf = (pj, x) => `${pj.id ?? `name:${pj.name}`}|${x.to ?? ''}|${x.top}`;
const declined = () => { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l : []; } catch { return []; } };
const decline = (k) => { try { localStorage.setItem(KEY, JSON.stringify([...declined().filter((x) => x !== k), k].slice(-MOST))); } catch { /* not remembered: offered again */ } };

/** Move to ▸'s move of the bench's module `mod` into the FPGA `to`: whether it is there then (refused, said in the console, or
 *  a copy of another name left there instead: no). */
export async function moveIntoFpga(mod, to) {
  const isIn = () => placeOfFile(moduleAt(mod, to)?.file) === to;
  const had = isIn();   // (one of its own of the name already: the move is refused, and that one is not what was asked for, #11328)
  await (await import('./library-moves-ui.js')).moveModuleCmd(mod, to, 'bench');
  return !had && isIn();
}

/** The project open: its FPGAs' tops that are the bench's, each offered its move in the console, as said above. */
export async function offerBenchTops() {
  const name = S.project?.name;
  if (!name || following() || phoneNotice() || !isTrusted(S.project)) return;
  const { pj, files, texts } = await guardContext(pageStore(), name);
  if (S.project?.name !== name) return;   // (another project opened meanwhile)
  const no = new Set(declined()), nodes = readBenchModel(texts[BENCH_PATH] ?? '', { path: BENCH_PATH, project: name }).system?.nodes;
  for (const x of benchTops(pj, designState.sources || [], files, nodes)) {
    const key = keyOf(pj, x), move = `Move to ${x.to}`;
    if (no.has(key)) continue;
    commandWarning('Open Project', x.text, { action: [
      // (a command, as the row's Move to ▸: one Undo)
      x.to && { label: move, run: () => (S.project?.name === name ? runAction(move, () => moveIntoFpga(x.top, x.to)) : false) },
      { label: 'Not Now', run: () => { decline(key); appLog(`${x.top} left on the bench: not said again when this project opens.`, 'info'); } },
    ] });
  }
}
