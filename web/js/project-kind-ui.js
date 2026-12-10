// Silinx - the project's kind in New Project (#3780, core/project-kind.js): an FPGA project (a board and a device), or a
// design and simulation project (no board, no device, no flow, no HDL shown), or a System; New Project asks what it starts with on
// its first page (web/js/project-kind-step.js, #5041, #5754). No Change Mode since #6906: what a project is comes from its
// bench (web/js/bench-shape-ui.js).
import { exampleStarts, exampleBoardType, exampleBoardOf } from '/core/examples.js';
import { boardsOfType, examplesFit } from '/core/processor-board.js';
import { systemFileOf } from '/core/system-doc.js';
import { api } from './api.js';
import { app } from './app.js';

/**
 * Shows the fields of an FPGA project (`fpga`: the inputs of a form-grid, each after its label) only when `isDesign()`
 * says no (nor `isSystem()`, a System's profile chosen). Returns the function that applies it (called again when the
 * choice changes).
 */
export function kindFields(isDesign, fpga, isSystem = () => false) {
  const apply = () => {
    const off = isDesign() || isSystem();   // (a System's profile, #5440: its nodes name their boards)
    for (const el of fpga) for (const x of [el, el.previousElementSibling]) if (x) x.style.display = off ? 'none' : '';
  };
  apply();
  return apply;
}

/** New Project's settings page of a multi-device project (#4702): what stands for the device and the flow. */
export const SYSTEM_NOTE = 'A multi-device project has no board of its own: its boards are on its bench, each FPGA with its pins, each microcontroller with its firmware.';

/** New Project's Start from for the start chosen (#4702, #5757: core/examples.js exampleStarts): a multi-device project's the
 *  System examples, a Circuit project's the Circuit examples, a single device project's the others (the test designs: a Board
 *  project's), those of its Board Type `type` (#5874: an FPGA's, an Arduino's…); an option hidden and disabled, the one
 *  chosen, hidden, back to Empty; a processor's on the board `board` only where they fit it (#6645: each ESP32 board its
 *  own, the C3's and the S3's DevKit's and the DevKitC's; an example's board its suffix's, else its type's first). */
export function syncTemplates(tplSel, start, type = 'fpga', board = null) {
  const fits = (n) => type === 'fpga' || !board || examplesFit(exampleBoardOf(n) ?? boardsOfType(type)[0]?.id, board);
  for (const o of tplSel.options) o.hidden = o.disabled = o.value !== 'empty' && !(exampleStarts(o.value).includes(start) && (start !== 'single' || (exampleBoardType(o.value) === type && fits(o.value))));
  if (tplSel.selectedOptions[0]?.disabled) tplSel.value = 'empty';
}

/** A new multi-device project's System opened in its editor (#4702): its top. */
export async function openNewSystem(name) {
  const f = systemFileOf((await api.project(name)).fileTree || []);
  if (f) await app.openFile(f);
}
