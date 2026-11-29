In detail:

- **The System made from its bench, in the core (#6433, the bench-only design #6431's first step):** a board part on a
  bench is a node of the System, its node's settings its part's properties (an FPGA's top module, variant, constraints,
  a Zynq's PS program, clocks and register map; a microcontroller's firmware, runtime and language; its interfaces),
  which the circuit's normal form now keeps; a Terminal and an MQTT broker part are the terminal and broker nodes, the
  broker's MQTT links its own. `core/bench-system.js` derives a System from its bench alone (`benchSystem`) and migrates a
  System document onto its bench (`benchFromSystem`: a board not on it placed beside its parts, the links as cables).
  Every example's System, migrated and derived back, is the one its System document says. Nothing reads it yet.
