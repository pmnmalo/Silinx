// The Circuit editor's Templates (#7056, its toolbar's Templates…): a typical setup inserted into the circuit, below what it
// holds, each part a new id (core/circuit-templates.js insertTemplate, the MCP's edit_circuit template): a breadboard and its
// supply with its rails joined, switches and LEDs, an assembly of ICs (a display, a counter, an adder…), the Digital
// Electronic Circuit Wizard's list with their parameters (web/js/template-page.js). A part this circuit cannot hold (a
// board, a shield or an instrument off the bench, #6809) refused as a paste is. Loaded when first used.
import { dialog } from './ui.js';
import { templatePage } from './template-page.js';
import { CIRCUIT_TEMPLATES, circuitTemplate, insertTemplate } from '/core/circuit-templates.js';

/** The Templates dialog: the setup chosen inserted into the circuit (`M()` its model; `applyEdit(r, select)` the editor's
 *  edit, undone as one; `refusal(type)` why a part cannot go here, or null). Returns whether one was inserted. */
export async function insertTemplateDialog({ M, applyEdit, refusal }) {
  const tpl = templatePage('circuit', CIRCUIT_TEMPLATES, () => {});
  const body = tpl.page.render();
  body.firstChild.textContent = 'A typical setup, its parts and wires placed below what the circuit holds.';
  const ok = await dialog({ title: 'Insert Template', body, width: 560, buttons: [{ label: 'Insert', value: true, primary: true }, { label: 'Cancel', value: null }] });
  if (!ok) return false;
  const bad = tpl.page.validate();
  if (bad) return applyEdit({ error: bad }, null);
  // (a part this circuit cannot hold, #6809: the template refused, as a paste of it)
  const why = [...new Set(circuitTemplate(tpl.id(), tpl.params()).parts.map((p) => p.type))].map(refusal).find(Boolean);
  if (why) return applyEdit({ error: why }, null);
  const r = insertTemplate(M(), tpl.id(), tpl.params());
  return applyEdit(r, r.ids ? { kind: 'part', id: r.ids[0] } : null);
}

