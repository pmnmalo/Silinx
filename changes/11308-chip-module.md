In short:

- **A chip whose name several devices have:** adding a chip to the bench no longer takes one of the devices' modules without
  saying which. It is the bench's own module of that name, or the Library's; if only devices have it, Silinx says which and does
  not add the chip.

In detail:

- **Whose module a chip added by its name is (#11308):** from the Circuit editor's Parts panel, by a paste or a template and by the
  MCP's `edit_circuit`, the bench's own module, else the Library's, else the one device's that has it; a name of several devices
  alone is refused, as a row dropped on the bench is. The chip's pins, Try it, Check Circuit and the bench's simulation use that
  module (before, the one read last), and what it instantiates is of its own place.
