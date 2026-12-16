In short:

- **The register map's bus in its Properties panel:** its protocol, I²C address and AXI4-Lite base address left its
  toolbar for a Properties side panel, which folds as every editor's.
- **Try it's panel without hint paragraphs:** the schematic's Try it no longer explains its clicks in the Properties
  panel; each input's and inout's tip says it.

In detail:

- **The register map editor's Properties panel (#8604):** its bus (Protocol: SPI, I²C or AXI4-Lite), its I²C address
  and its base address are the document's settings, in a Properties side panel (folded to a strip, over the table
  behind ☰ Properties on a narrow screen) instead of fields in its toolbar (docs/UI-GUIDELINES.md, SPECIFICATION.md).
- **No hint paragraphs in Try it's Properties (#8604):** the schematic's "Click an input to change it…" and the
  inout markers' paragraph are gone (Try it's rule 5: no hint line); the markers' tips say what a click does.
