In short:

- Building a device of the bench, or building through the MCP server, now shows the design's own warnings (an input left unconnected, an implicit net…) with their file and line.

In detail:

- **The synthesis's log says the warnings of the design's elaboration (#11158),** each once, with its file and line, and its report counts them. They were seen only where Check Syntax runs first, the interface's Synthesize and Implement of the project's top, which say them once as before; a device's build on the bench, the MCP's `run_process` and `silinx grade` said nothing of them.
