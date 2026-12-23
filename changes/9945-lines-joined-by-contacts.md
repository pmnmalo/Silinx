In short:

- **Two keys of a keypad's row pressed at once, in a circuit's simulation:** open collector lines joined by closed buttons or
  keys read low while any of them is, as in Try it; the circuit's HDL gave an unknown level.

In detail:

- **Open collector lines joined by closed contacts (#9945):** a net that two of them reach, each through a contact of its own, is
  their wired AND in the circuit's simulation model, in its digital model (synthesis's) and in Convert to Schematic, as Try it
  had it. The simulation copied each line's pulled level, so that a released line's 1 fought another's 0 (X); the digital
  model and the schematic took the first closed contact's.
