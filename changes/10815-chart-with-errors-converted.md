In short:

- **Convert to State Diagram** refuses an ASM chart with errors, and says them.

In detail:

- **An ASM chart with errors (#10815)** became a state diagram with no message, a decision's missing exit being drawn as a stay. Convert
  to State Diagram, the chart's read-only state diagram and the MCP's `convert_drawing` and `related_view` refuse it, with the chart's
  errors; and a chart with an input or an output of more than 32 bits, whose diagram had an error from the start.
