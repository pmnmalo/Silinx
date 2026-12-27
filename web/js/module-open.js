// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module's chip double-clicked in the Circuit editor (#7621, web/js/circuit-part-menu.js): its module opened as its row's
// double click in the Design pane opens it (web/js/design.js openModuleSource: its drawing, else its HDL file), its row
// selected there and brought into view. Loaded when used.
import { openModuleSource } from './design.js';
import { moduleOf } from './place-modules.js';

/** The module `name` opened, its Design pane's row (its first) selected: of the circuit `path`'s place, several with one of
 *  that name (#11301). */
export async function openModuleOfChip(name, path = null) {
  await openModuleSource(name, path);
  const file = moduleOf(name, path)?.file, its = (r) => !r.source?.file || r.source.file === file;
  const row = [...document.querySelectorAll('#hier .row[data-module]')].find((r) => r.dataset.module.toLowerCase() === String(name).toLowerCase() && its(r));
  if (!row || row.classList.contains('sel')) return;
  row.click();
  row.scrollIntoView({ block: 'nearest' });
}
