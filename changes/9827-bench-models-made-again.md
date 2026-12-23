In short:

- **Try it on a netlist model follows the design:** an FPGA of a bench of several devices tried on its post-synthesis,
  post-translate, post-map or post-place & route model has that model made again when the design changed since, as a
  single device's.

In detail:

- **A bench's FPGA's netlist model out of date is made again (#9827):** Try it ran the model as it was after an edit, with
  nothing said. It is made again when a source of the device changed, is new or was removed since its build, or its board or
  its module changed, and the console says so.
- **The MCP's `try_it` makes a bench's FPGA's model (#9827):** first when it is not made yet, which it refused before, and
  again when it is out of date, its line in the result.
- **A source removed counts as a change (#9827):** a single device's model is made again too when a source was removed and
  nothing else changed, in the interface and in the MCP.
- **A bench's FPGA's netlist model in the browser edition (#9827):** Try it finds the model it has just made. With the
  projects in the browser's storage, it said that the flow made none.
