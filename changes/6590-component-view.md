In short:

- A System project's bench opens on its components: each board and instrument a block, its interfaces its ports, each
  cable a link between two of them; Components in the Circuit editor's toolbar flips to its parts and wires and back.

In detail:

- **The Circuit editor's component view (#6590, the bench-only design's phase 3, step 1):** on a System project's bench
  the toolbar's Components draws the bench as its components (web/js/circuit-components.js, loaded on first use): each
  board and instrument part a block where its part is (its label, its board or kind, its key setting: an FPGA's top
  module, a microcontroller's firmware, a Zynq's PS program), its interfaces its ports, each cable a link between two
  ports with its label, each MQTT link to its broker dashed; the other parts are counted in the status line, not drawn.
  A click selects a block's part or a link's cable, with the same Properties; the Cable tool joins two blocks. It is the
  bench's first view in a System project; a Board project's and any other circuit's stay on their parts and wires.
