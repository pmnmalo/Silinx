In detail:

- **A lone FPGA's root files stay its own while its folder is empty (#8769):** #8391's rule made every file of the root's
  `src/` and `sim/` the bench's in a project of format 4 or later whose FPGA's folder was still empty, so an HDL source or a
  drawing written there (as the MCP's `write_file` puts them in a new project) was no longer its FPGA's: a drawing lost its
  HDL file (`related_view`'s C model, `edit_fsm`, `set_fsm_encoding` refused). Only a circuit there is the bench's now
  (`core/bench-devices.js` benchPlaceOf); its other files are the FPGA's, as before.
