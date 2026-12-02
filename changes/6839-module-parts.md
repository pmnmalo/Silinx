In short:
- Every module of a project is a part of the Circuit editor, ready to place: the Parts panel's first group, Project modules, has a chip for each module (HDL, state diagram, ASM chart, Petri net, truth table, schematic, circuit), its inputs on one side and its outputs on the other. Try it runs it, and the circuit's HDL instantiates it.

In detail:
- The module's part (`module:<name>`, core/circuit-modules.js) is a DIP made from the module's ports, a pin a bit, inputs on its bottom row and outputs on its top row; it is made again whenever the project is compiled (#6839).
- A vector port's bits are pins of their own: Try it composes the port's value from them and reads its bits back (core/circuit-live-model.js); the circuit's HDL maps them one by one in VHDL and joins them in Verilog (#6839).
- Check Circuit accepts a module part's bit pins against the module's vector ports, and refuses a circuit holding its own module (#6839).
- The MCP: `circuit_parts` lists the project's modules as parts (their module and file), and `edit_circuit` places them (#6839).
