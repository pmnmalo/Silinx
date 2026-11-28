In detail:

- **No HDL file for a drawing of a node that is no device (#6160):** a processor board's shield (a circuit node) had
  `shield/shield.vhd` written next to its circuit when the project opened or the circuit was saved, a file nothing
  builds; the interface's adoptDrawnHdl and core/drawing-sync.js's adoptDrawing and syncDrawing (the MCP's) leave it out
  (core/source-types.js deviceViews, #6157). A circuit of an FPGA's design keeps its HDL.
