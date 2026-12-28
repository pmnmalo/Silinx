In detail:

- **A drawing with a part of the type `constructor` (#11419):** a symbol or a circuit's part whose type is a name of JavaScript's own
  objects (`constructor`, `toString`, `__proto__`) was an internal error; it is told as any other unknown type.
