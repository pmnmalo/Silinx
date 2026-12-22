In detail:

- **A circuit's digital model: resistors and vector outputs (#9671, #9678):** what synthesis builds of a circuit reads a
  series resistor as a wire from its driven side, a chain of them too (an LED behind one was never lit there), and a
  resistor from the supply as a pull, as the simulation does; a module chip's vector output is a signal a bit, where one
  name was declared for all of its bits.
