In detail:

- **main's kind-conditions ratchet green again (#6086):** three tests of a node's kind by name (`kind === 'mcu'`), merged
  after the guard (#6051), find a Board project's processor node through its board's capability instead:
  `processorNodeOf(sys)` in core/processor-board.js (the System's node on a processor board, `isProcessorBoard`). Used
  by New Project's example on a board (web/js/processor-new.js), the MCP's (server/mcp-processor.js) and
  `exampleOnBoard`'s node moved to its new board. No behaviour change. Tests: kind-conditions, processor-board,
  processor-examples, mcp-processor; UI processor-examples (both interfaces), processor-board.
