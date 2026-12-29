In short:

- **An FPGA's own chip, with no board, is built beside other devices** as it is alone on its bench: its processes, its reports, Build All.

In detail:

- **A bare chip's build on a bench of several devices (#11630)** was refused ("not implemented on the bench"), and Check Bench warned of it.
  It is built now as when alone, with the same bitstream, in the local server, in the browser edition and by the MCP's
  `run_process`; its I/O Pin Planning opens, a port with no pin is placed by the tools, and Back-annotate Pin Locations asks to write
  the pins they chose. A chip changed for another, or its speed grade, puts its build out of date.
