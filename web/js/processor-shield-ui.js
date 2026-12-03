// Silinx - a processor board's bench in the interface (#5898, core/processor-shield.js): the board's row's Add Bench
// process (#6322, #6466: Add Shield, then Create Assembly, before; an Arduino's, a Pico's, an ESP32's single device project with none), its bench's
// circuit written and opened in the Circuit editor, the line in the console; the refusals there too, said as the MCP's
// add_bench says them.
import { S, app } from './app.js';
import { api } from './api.js';
import { appLog, commandError } from './console.js';
import { shownSystem } from './design-system.js';
import { addShield, bareBench, shieldOf, shieldText, shieldable } from '/core/processor-shield.js';
import { designState } from './state-design.js';
import { processorBoardOf } from '/core/processor-board.js';

/** Whether the board's row (its node `id`) offers Add Bench: a processor board's single device project's board, with none, or on
 *  a bench that holds it alone (#6539: completed). */
export function canAddShield(id) {
  const board = processorBoardOf(S.project), s = shownSystem(), sys = s?.system;
  const bare = sys && bareBench(sys, { path: s.file, text: designState.viewTexts?.[s.file] });
  return !!board && shieldable(board) && !!sys && (!shieldOf(sys) || !!bare) && sys.nodes.some(n => n.id === id && n.kind === 'mcu');
}

/** Add Bench: its circuit and the System written, the project read again, the circuit opened. */
export async function addShieldUi() {
  const name = S.project?.name, s = shownSystem();
  if (!name || !s?.file) return;
  try {
    const r = addShield(S.project, { path: s.file, text: await api.readFile(name, s.file) });
    if (r.error) { commandError('Add Bench', r.error); return; }
    for (const w of r.writes) await api.writeFile(name, w.path, w.text);
    await app.reloadProject();
    await app.openFile(r.circuit);
    appLog(shieldText(name, processorBoardOf(S.project), r.circuit), 'info');
  } catch (e) { commandError('Add Bench', e.message); }
}
