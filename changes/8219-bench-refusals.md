In short:
- A drawing of the bench that its own engine cannot run (a state diagram with generics, a schematic with errors) is
  refused, its reason said by Check Circuit, instead of running by an HDL the bench no longer has.

In detail:
- **Refusals** (#8219 phase 5): `core/circuit-live-model.js` withDrawingModels no longer falls back to HDL for a drawing
  of the bench (no generatedFile): its engine's reason is its chip's, said by Check Circuit and Check Bench (`its
  generics: a drawing of the bench runs by its own engine, which takes none, and has no HDL (#8219)`), and a chip with
  parameters of such a drawing is refused too (`its parameters: …`); a device's or the Library's drawing is still run by
  its HDL. English and Portuguese.
- The MCP's `simulate` of a project whose bench holds no device and that has no simulation top runs the bench by Try it
  for `time_ns`, as the interface's Simulate does.
