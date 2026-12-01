In short:

- **A board's PS clocks and USB id on the bench:** a Zynq board part's Properties in the Circuit editor set its CPU clock
  and FCLK0, and any board part's its USB id and serial number, as the System editor's side panel did.

In detail:

- **A bench board part's PS clocks and USB id in its Properties (#6675):** a Zynq FPGA board's CPU clock and FCLK0 (MHz,
  its board's as the placeholder; empty, its board's again) and a board's USB id (vendor:product) and serial number,
  each set through core/bench-node.js setNodeProps with core/system-edit.js changeNode's checks and words (a refusal in
  the console), written onto the part (web/js/circuit-node-props.js). The MCP's edit_circuit already set them.
