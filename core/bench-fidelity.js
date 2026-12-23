// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The devices' fidelity notes as they are said (#5499): what each one's engine models, approximates and leaves out, the
// notes themselves beside each engine (its …_FIDELITY list, the node contract's: core/bench-contract.js) and by kind of
// device in core/bench-kinds.js (nodeFidelity, partFidelity). Short where a run says them (the console, the MCP's
// simulate, try_it and check_drawing): what is not simulated alone, one line for the devices of the same engine. Whole in
// a device's Part Info (core/part-datasheet.js). Their Portuguese: web/js/i18n-fidelity.js.
//
// Isomorphic ES module, no DOM, no engine imported.

// what parts a line's texts (no note has it; web/js/i18n-fidelity.js parts them by it)
const FIDELITY_SEP = ' · ';
/** A kind of note as Part Info heads it. */
export const FIDELITY_HEADS = { models: 'Modelled', approximates: 'Approximate', omits: 'Not simulated' };

/** What an engine leaves out, of its `notes`: its texts. */
const omittedTexts = (notes) => (notes ?? []).filter((n) => n.kind === 'omits').map((n) => n.text);

/**
 * The lines that say what the devices `byNode` ({ id: its engine's notes }) do not simulate, one for each engine:
 * [{ ids, omits: [text], text: 'uno, nano: not simulated: … · ….' }]; an engine that leaves nothing out has none.
 */
export function fidelityLines(byNode) {
  const groups = new Map();
  for (const [id, notes] of Object.entries(byNode ?? {})) {
    const omits = omittedTexts(notes), key = omits.join(FIDELITY_SEP);
    if (!omits.length) continue;
    if (groups.has(key)) groups.get(key).ids.push(id); else groups.set(key, { ids: [id], omits });
  }
  return [...groups].map(([key, g]) => ({ ...g, text: `${g.ids.join(', ')}: not simulated: ${key}.` }));
}
