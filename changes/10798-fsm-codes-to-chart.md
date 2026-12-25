In short:

- **State diagram to ASM chart:** a warning says that the user-defined state codes are not kept.

In detail:

- **User-defined codes and an ASM chart (#10798):** Convert to ASM chart, and the MCP server's `convert_drawing`, warn that the
  user-defined state codes are not kept, a chart having none of its own: it encodes the states in binary. Nothing is said when
  the codes typed are the binary ones.
