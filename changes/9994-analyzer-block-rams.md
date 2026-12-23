In short:

- **Logic analyzer:** the block RAMs it says a capture takes are the ones the design gets. A small capture takes none.

In detail:

- **The logic analyzer's block RAMs (#9994):** a small capture was said to take a block RAM, and the implemented design had
  none: synthesis keeps its samples in distributed RAM. The figure now follows the prices synthesis chooses by, on the
  Spartan-3E, the Spartan-6 and the 7-series, in the settings' dialog, Implement's log, the Design Summary and the MCP server's
  `capture_settings`, and a capture is no longer refused for block RAMs it would not take. On the Spartan-6 the blocks are
  RAMB16BWERs, counted whole against the device's (they were said to be RAMB8BWERs, half a block each).
