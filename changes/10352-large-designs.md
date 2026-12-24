In short:

- **Large designs and large constant tables:** a Spartan-3E design of more than about 110,000 net bits is implemented, and a
  C / C++ table, a memory or a case of tens of thousands of words goes through Silinx HLS, the translation between VHDL and
  Verilog and the C model, where they stopped with "Maximum call stack size exceeded" or "the source nests too deep".
- **A design the Spartan-3E has no room for says so,** with its LUTs and flip-flops and what the device has.

In detail:

- **No list as long as the design is passed as a call's arguments (#10352):** a call takes about 110,000 of them. Loops
  instead in Silinx HLS (the tokens of a structure's, a union's, a designated or a template's source, a memory's initial
  lines), the C model (`hdl-c.js`), the translators between VHDL and Verilog, the word-level simulation, the pads and the
  routed cells of the simulation models, and the technology schematic; the same output on the repository's sources. Tests:
  `test/large-lists.test.js`.
