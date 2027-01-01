In short:

- **New Project ▸ Circuit, Digital or Analog:** the Circuit card asks its Circuit Type. Each has its own examples, and an
  empty Analog project opens with a function generator and an oscilloscope beside its breadboard.

In detail:

- **The Circuit card's Circuit Type (#12125):** Digital (the one chosen at first) or Analog, shown while the card is chosen, as
  the Single device card's Device Type. The Example list offers the type's examples, the simulation-only ones under Digital;
  an empty Analog project's bench has a function generator and an oscilloscope too, not wired, which Check Circuit says until
  they are. The type is not kept in the project, and every part is there in both. The card's text names both, and the
  summary says the type. In the MCP server, `list_examples` and `new_project` take `circuit_type`, and `list_examples` gives
  each circuit example's `circuitType`.
