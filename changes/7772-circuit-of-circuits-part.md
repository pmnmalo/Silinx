In short:

- **A circuit made only of circuits that hold devices is a part too:** a `rack` of two `station` circuits, each with its
  board, is offered by the Parts panel and placed on the bench, its boards run there.

In detail:

- **A circuit with no port whose devices are all inside its sub-circuits is offered as a part (#7772):** the parts' list
  reads the project's circuits as they are, at any depth, instead of the `Devices` line of their generated HDL's header,
  which names a circuit's own devices alone: the Parts panel and the MCP's `circuit_parts` and `edit_circuit` have it, in
  projects made before too, and a sub-circuit changed later counts at once. A circuit with no device at any level is
  still no part (*it has no port*).
