In short:

- **The change of an FPGA alone on its bench, cut short, is put right too:** when the browser or Silinx stops in the middle of Change… of a project's only FPGA, the
  project's next opening finishes it, or takes it back, and the console says so. Before, the new board could be left with the old one's folder, sources or constraints file.

In detail:

- **Change… of an FPGA alone on its bench as one noted change (#11713):** its bench, folder, constraints file, toolchain, language, drawings' HDL, its top's generics,
  gates-fpga's inverters and vga-fpga's pixels' clock are worked out first, then written as one change, noted first and asked for in one request, one Undo; the MCP server's
  `change_device` too. A file that another program changed in between is never written over. In a project shared live it is made step by step, as before, and not noted.
