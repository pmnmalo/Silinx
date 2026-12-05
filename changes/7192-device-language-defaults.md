In short:

- **Settings ▸ Device Languages…:** the language each kind of device takes when it is added to a bench, and New Project's:
  an FPGA's VHDL-93, VHDL-2008 or Verilog, a MicroPython board's MicroPython or CircuitPython, a C board's C or C++.

In detail:

- **The devices' default languages (#7192, part of #7189):** kept in the server's config.json (`languages`, checked by
  the API) and read by the interface and the MCP alike (`set_device_languages`), the browser edition in its own settings
  (`core/device-languages.js`, `web/js/device-languages.js`). A device placed on a bench, in the Circuit editor or by
  `edit_circuit`, takes its kind's on its part (an FPGA's language and VHDL standard, a Pico's CircuitPython firmware, a
  C board's C++); New Project's language (the wizard's and `new_project`'s) and a Pico's firmware are the defaults too.
  Portuguese. Tests: device-languages, UI device-languages, mcp, mcp-modules.
