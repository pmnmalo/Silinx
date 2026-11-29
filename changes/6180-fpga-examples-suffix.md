In short:

- The FPGA boards' examples renamed with the suffix -fpga, as the processor boards' carry theirs: gates-fpga,
  breadboard-fpga, traffic-fpga, blinky-fpga, pong-fpga, stopwatch-fpga, clock-fpga, vga-fpga, isqrt-fpga, uart-fpga,
  micro80-fpga and lock-fpga. Their old names still open them, in a link too (#6180).

In detail:

- **The FPGA examples' names (#6180):** `examples/<name>` became `examples/<name>-fpga`, their projects' names with them;
  `core/examples.js` lists them so (EXAMPLE_ORDER, CIRCUIT_EXAMPLES), and EXAMPLE_ALIASES maps each old name to its new
  one (#5894's way): a link, a short link, the MCP's `new_project_from_example` and the server's store make the renamed
  example. The labs, the tests, the scripts, the workflows and the docs name them so.
