In short:

- **Silinx HLS says when a result is the best possible:** View C Synthesis Report tells when a pipelined loop's II cannot be
  lower, and what limits it, such as a memory's port or a value the next iteration needs.

In detail:

- **The synthesis report says what is proved the least possible (#10171):** under each pipelined loop, that no lower II can be
  made of its operations, why, and whether only at this clock; that its iteration takes the fewest cycles; and how many of the
  states whose operations take several cycles take the fewest. What is not proved is not said. The MCP's
  `c_synthesis_report` gives the same lines, and `least` and `chains` in its data.
