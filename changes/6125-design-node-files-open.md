In short:

- A double-click on a System node's file (a microcontroller's program, a firmware, an FPGA node's constraints) or a
  Zynq PS's file in the Design pane opens it, as an FPGA's files.

In detail:

- **The Design pane's row of a file of its own opens it on a double-click (#6125):** `web/js/design.js` fileRow had no
  open action, so the files of a System node's folder that are no module (an Arduino's, a Pico's, an ESP32's, a PIC24's
  sources, data and firmware; an FPGA node's constraints) and a Zynq PS's `ps/` files opened only from the context menu,
  in a System project and in a processor board's or a Zynq board's Board project. A `.hex` opens as text, as an FPGA's
  memory images. The MCP's `read_file` and `open_in_editor` took them already.
