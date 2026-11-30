In short:

- A bench-only System project's board shows its node's settings in the Circuit editor's Properties: its firmware, its top
  module, its variant, its constraints file, its language.

In detail:

- **A board's node settings on its part (#6433):** in a bench-only System project, a board part's Properties show its
  node's settings (an FPGA board's top module, variant, constraints file, a Zynq's PS program and register map, its
  language; a microcontroller board's firmware, language and Python firmware), each set on the part through the System's
  own checks and words (core/bench-node.js `setNodeProps`, core/system-edit.js `changeNode`); `edit_circuit`'s `set` takes
  them too (and a board's pins, PS clocks and USB id). A board placed on such a bench is its node: no System document is
  written.
