In short:

- **A device's change cut short is put right:** when the browser or Silinx stops in the middle of Change… of a device beside others, or of a processor board, the
  project's next opening finishes it, or takes it back, and the console says so. Before, the new board could be left with the old one's folder and constraints file.

In detail:

- **Change… of a device as one noted change (#11713):** an FPGA beside other devices, and a processor board, alone or not: the bench, its folder, its constraints file, its
  sources and its old firmware's removal are written as one change, noted first and asked for in one request; the MCP server's `change_device` too. A file that another
  program changed in between is never written over. In a project shared live, and of an FPGA alone on its bench, it is made step by step, as before, and not noted.
