In detail:

- **A C / C++ source's module is no chip of a bench (#7194, part of #7189):** the project model's Compatibility, a C or C++
  source runs in a microcontroller or in an FPGA through HLS: the Circuit editor's Project modules leave it out
  (`core/circuit-modules.js` moduleParts, C_ON_BENCH), and the MCP's `edit_circuit` refuses to add it, saying why. Tests:
  bench-no-c.
