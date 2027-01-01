// Silinx - New Project's start (#3780, core/project-start.js; #7892: no kind of project): one device (a board and a device),
// none (a circuit: no board, no device, no flow) or several (multi-device), asked on its first page
// (web/js/project-start-step.js, #5041, #5754). No Change Mode since #6906: what a project is comes from its bench
// (web/js/bench-shape-ui.js).
import { exampleStarts, exampleBoardType, exampleBoardOf, exampleCircuitType } from '/core/examples.js';
import { boardsOfType, examplesFit } from '/core/processor-board.js';
import { benchFileOf } from '/core/bench-doc.js';
import { api } from './api.js';
import { openFirstDocument } from './view-state.js';

/**
 * Shows a single device's fields (`fpga`: the inputs of a form-grid, each after its label) only when `off()` says no (a
 * circuit or multi-device chosen: no device, or each device its own board). Returns the function that applies it (called
 * again when the choice changes).
 */
export function startFields(off, fpga) {
  const apply = () => {
    const hide = off();
    for (const el of fpga) for (const x of [el, el.previousElementSibling]) if (x) x.style.display = hide ? 'none' : '';
  };
  apply();
  return apply;
}

/** New Project's settings page for multi-device, and Project Properties' for a bench of several devices with no top
 *  (#4702, #7892): what stands for the device and the flow. */
export const DEVICES_NOTE = 'Several devices on its bench, each its own board: each FPGA with its pins, each microcontroller with its firmware; the project has no board of its own.';

/** New Project's Start from for the start chosen (#4702, #5757: core/examples.js exampleStarts): a multi-device project's the
 *  System examples, a Circuit project's the Circuit examples of its Circuit Type `circuitType` (#12125), a single device project's the others (the test designs: a Board
 *  project's), those of its Board Type `type` (#5874: an FPGA's, an Arduino's…); an option hidden and disabled, the one
 *  chosen, hidden, back to Empty; a processor's on the board `board` only where they fit it (#6645: each ESP32 board its
 *  own, the C3's and the S3's DevKit's and the DevKitC's; an example's board its suffix's, else its type's first). */
export function syncTemplates(tplSel, start, type = 'fpga', board = null, circuitType = 'digital') {
  const fits = (n) => type === 'fpga' || !board || examplesFit(exampleBoardOf(n) ?? boardsOfType(type)[0]?.id, board);
  for (const o of tplSel.options) o.hidden = o.disabled = o.value !== 'empty' && !(exampleStarts(o.value).includes(start) && (start !== 'circuit' || exampleCircuitType(o.value) === circuitType) && (start !== 'single' || (exampleBoardType(o.value) === type && fits(o.value))));
  if (tplSel.selectedOptions[0]?.disabled) tplSel.value = 'empty';
}

/** New Project's Example list on the board chosen (#9792): an FPGA example that shows nothing on it alone, until the user
 *  wires parts to its headers, says so after its name, and is offered as any; none with no board (its bench holds the parts),
 *  on a processor board or for another start (`board` null); vga-fpga where the board's clock is too slow says that. The rule: core/bare-board.js, the MCP's list_examples' too. */
export async function markExamples(tplSel, board) {
  tplSel.dataset.board = board ?? '';
  const { aloneMark } = await import('/core/bare-board.js');
  if (tplSel.dataset.board !== (board ?? '')) return;   // (another board chosen meanwhile)
  for (const o of tplSel.options) {
    if (o.value === 'empty') continue;
    const mark = board && aloneMark(o.value, board), text = `Example: ${o.value}${mark ? ` (${mark})` : ''}`;
    if ((o.dataset.text ?? `Example: ${o.value}`) === text) continue;
    o.dataset.text = text;   // (as it is in English: the page's is translated)
    o.textContent = text;
  }
}

/** A new multi-device project's System opened in its editor (#4702): its top. */
export async function openNewSystem(name) {
  const f = benchFileOf((await api.project(name)).fileTree || []);
  if (f) await openFirstDocument(f);
}
