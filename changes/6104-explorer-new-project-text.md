In short:

- A new Board project on the Explorer 16/32 says how to give it a program: its row's New Source makes its main.c
  (XC16's starter), and Compile Firmware its .hex. It said to put an MPLAB X .hex in its folder.

In detail:

- **The Explorer 16/32's new Board project, said (#6104):** core/processor-board.js processorProjectText, New Project's
  console line and the MCP's new_project text, now names New Source (the MCP's new_source) and Compile Firmware (the
  MCP's run_process firmware), since a PIC24 has its sources in Silinx (#6093) and XC16 builds them (#5482). Its
  Portuguese pattern follows. Tests: processor-board, mcp-processor; UI processor-board (the line in English and
  Portuguese, both interfaces).
