In short:

- **New Project ▸ Circuit, Digital or Analog:** the Circuit card asks its Circuit Type. Each has its own examples, and an
  empty Analog project opens with a function generator and an oscilloscope beside its breadboard.
- **Check Circuit, instruments:** an oscilloscope, a function generator, a voltmeter or a logic probe with no wire at all is no
  longer a warning.

In detail:

- **The Circuit card's Circuit Type (#12125):** Digital (the one chosen at first) or Analog, shown while the card is chosen, as
  the Single device card's Device Type. The Example list offers the type's examples, the simulation-only ones under Digital;
  an empty Analog project's bench has a function generator and an oscilloscope too, not wired. The type is not
  kept in the project, and every part is there in both. The card's text names both, and the summary says the type. In the MCP server, `list_examples` and `new_project` take `circuit_type`, and `list_examples` gives
  each circuit example's `circuitType`.
- **An instrument with no wire gives no warning (#12125):** Check Circuit said `OSC1 (Oscilloscope) joins nothing` of an instrument
  left on the bench. The oscilloscope, the function generator, the voltmeter and the logic probe (a part's `instrument`, in the
  library) now give none while no lead of theirs touches anything, in the editor, Try it, Simulate and the MCP server alike.
  Once one lead is wired the check says what it said before, and every other part that joins nothing is still a warning.
