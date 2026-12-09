In short:

- **Program in the browser edition:** a single-device FPGA project (New Project, Single device) and every FPGA device of a
  bench are implemented in the page and programmed over WebUSB; before, Program said the device was programmed by the
  local server.

In detail:

- **The browser edition implements and programs a bench's FPGA devices (#7984):** Implement runs the Silinx toolchain in
  the page on the local server's model (`core/bench-fpga-build.js`, shared with `server/system-implement.js`), writing the
  device's outputs, reports and `built-from.json` in `build/nodes/<id>/` with the server's lines
  (`web/js/api-local-node.js`); Program and Program All build a device not built or out of date first, ask in the click
  (Program the FPGA: Program or Skip) and program it over WebUSB (`web/js/bench-fpga-program.js`); a browser with no
  WebUSB is refused, saying why. Build All and the build plan's marks stay the local server's.
