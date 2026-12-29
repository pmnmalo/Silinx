In short:

- **An Implement in… cut short is put right:** when the browser or Silinx stops in the middle of Implement in…, the project's next opening finishes it, or
  takes it back, and the console says so; before, the chip was gone from the bench and its module or its pins were not in the device.

In detail:

- **Implement in… as one noted change (#11672):** the bench without the chip, the module's files, its code and the constraints file with its pins are written as
  one change, noted first and asked for in one request, as a module's moves and copies (#11619); the MCP server's `implement_in` too. A bench or a
  constraints file that another program changed in between is never written over. In a project shared live it is made step by step, as before, and not noted.
