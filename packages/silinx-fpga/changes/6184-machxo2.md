In detail:

- **The MachXO2's and MachXO3's back end (#6184):** `open-flow-machxo2.js` (`MACHXO2_PARTS`, `MACHXO3_PARTS`, `MACHXO2_STEPS`,
  `machxo2Device`), two back ends, `machxo2` and `machxo3`: `synth_lattice -family xo2` (`xo3`), nextpnr-machxo2 through
  `io.nextpnr.machxo2` (`machxo2Io`, `nextpnrMachxo2Node`: YoWASP's `@yowasp/nextpnr-machxo2`, an optional dependency;
  `io.nextpnr.machxo3`, the browser's, by the family), ecppack's `.bit`. Its parts and packages those of nextpnr-machxo2's
  two chip databases, the 1200 and the 6900 (each part, package and speed tried); the LPF's pins given to nextpnr, a port
  with no pin warned once (nextpnr's own warning of it left out); the report's clock net (`clk$TRELLIS_IO_IN$glb_clk`) by
  its port's name. No simulation models (no models of its cells yet). FAMILY_INFO's `machxo2` and `machxo3`, `familyOfPart`
  of LCMXO2- and LCMXO3- parts. Tests: machxo2, silinx-fpga-api.
