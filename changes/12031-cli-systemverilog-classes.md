In short:

- **Command line**: `silinx check`, `silinx sim` and `silinx ucf` take SystemVerilog's classes and interfaces.

In detail:

- **`silinx check`, `sim` and `ucf`: SystemVerilog's classes and interfaces (#12031):** a correct project with one was refused every time, "SystemVerilog's classes are not loaded yet: check the design again": the three commands compiled before that part of the front end was loaded. They await it now, as the app and the MCP server do.
