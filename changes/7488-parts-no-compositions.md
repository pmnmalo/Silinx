In short:
- The Parts panel's Project modules lists the project's own modules alone: a schematic's palette blocks (an ADD8's, a CNT2's) and their compositions' levels are Silinx's, no longer listed.

In detail:
- A schematic's palette blocks no parts of the project's modules (#7488): core/circuit-modules.js moduleParts leaves a palette block's module out, said why (its HDL Silinx's, made for its symbol), and its composition's levels (INC2, HA…) with it, the Design pane's Modules' rule (#7397; #7052 listed them). The Parts panel's Project modules and the MCP's circuit_parts alike.
