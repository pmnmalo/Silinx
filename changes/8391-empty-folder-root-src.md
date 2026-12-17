In short:

- **A new single-FPGA project:** a circuit in the root's `src/` is the bench's while the FPGA's folder is still empty, no
  longer taken as the FPGA's (Open Project's warning "a circuit is not a source of an FPGA" gone).

In detail:

- **A lone FPGA's empty folder no longer makes a project "of before" (#8391):** `core/bench-devices.js` benchPlaceOf takes
  the root's files as the FPGA's only for a description before format 4, or when its constraints file is at the root (a
  single device laid out at its root, moved into its folder as it opens); else a circuit in the root's `src/` is the bench's,
  its other files there still the FPGA's (#8769).
