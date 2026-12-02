In short:
- A VHDL-2008 project exported to Xilinx ISE (Export Project (.zip)…) synthesizes in ISE: its `process(all)`, which XST does not read, goes out with its sensitivity list written out.

In detail:
- Export Project (.zip)… to Xilinx ISE, in the server and in the browser edition, and the MCP's `export_project`, give the project's VHDL as the ISE build gives it to XST (#6869): each `process(all)` with the signals the process reads, on the same line. The project's own files and its Silinx zip keep `process(all)` (#6870).
