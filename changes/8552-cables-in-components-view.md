In short:

- **The bench's cables are edited in the Components view:** in the bench's editor, the Components view has the Cable
  tool and the parts view has the Wire tool, each in the other's place. In the parts view a cable is still drawn and its
  Properties can be read, but it cannot be added, deleted or have its route dragged, and Del says where cables are edited.

In detail:

- **Cables in the component view, wires in the parts view (#8552):** `web/js/circuit-editor.js` hides Cable in the
  parts view and Wire in the component view, and a tool of the other view falls back to the arrow when the view changes.
  In the parts view, Del, the main toolbar's Delete and the route's drag refuse a cable (*Cables are edited in the
  Components view: Components, on the toolbar*, in English and Portuguese). Circuits with no Components view keep Wire.
  The MCP's `edit_circuit` edits the model, which has no views, and is unchanged. The UI tests that drew cables in the
  parts view now draw them in the component view (`cableTool` of `test/ui/bench-view.js`).
