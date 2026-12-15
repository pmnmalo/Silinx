// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's tools by its view (#8552, docs/UI-GUIDELINES.md "One view, one kind of connection"): a bench's cables
// edited in its component view alone, its wires in its parts view alone. The toolbar's Cable and Wire take each other's
// place; in the parts view a cable is drawn and selected, its Properties read, but not added, deleted or dragged.

/** The console's line for a cable's edit refused in the parts view. */
export const CABLES_THERE = 'Cables are edited in the Components view: Components, on the toolbar';

/** { show() (the toolbar's Cable, Wire and Components shown as the view is), fits(tool) (a tool of this view),
 *  locked() (the parts view of a bench with cables: they are not edited), deletable(ids) (those Del may delete) } of
 *  mountCircuitEditor: `comp()` its component view (null: its parts view), `cables` its circuit-cables-ui.js. */
export function circuitViewTools({ tools, compBtn, cables, readOnly, comp, M }) {
  const locked = () => !comp() && cables().available();
  return {
    show() {
      const on = cables().available();
      tools.cable.hidden = readOnly || !on || !comp(); tools.wire.hidden = !!comp();
      for (const e of [compBtn.parentElement, compBtn.parentElement.nextElementSibling]) e.hidden = !on;
    },
    fits: (t) => (t === 'cable' ? !!comp() : t === 'wire' ? !comp() : true),
    locked,
    deletable: (ids) => ids.filter((id) => !(locked() && M().cables?.some((c) => c.id === id))),
  };
}
