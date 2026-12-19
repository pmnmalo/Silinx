In short:

- **A bench drawing in a new FPGA project:** a drawing added to the bench of a new FPGA project no longer gets an HDL
  file of its own.

In detail:

- **A drawing of the root's `src/` the bench's, the FPGA's folder empty or not (#8939):** in a project of format 4 or
  later whose lone FPGA's folder was still empty, a drawing made on the bench (Add Source, the MCP's `new_source` with
  `node: bench`) was taken for the FPGA's and its HDL file generated and kept (#8219 broken); every drawing there is the
  bench's now, as a circuit was (#8391), its HDL sources and test benches still the FPGA's (#8769;
  `core/bench-devices.js` benchPlaceOf).
