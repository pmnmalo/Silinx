In detail:

- **`boardAutoAssign` takes a board's `spare` parts (#10932):** parts on pins that another part of the board has
  (`[{ name, at, pins, dir, pull }]`), given after every other port, all the bits a port needs or none, never on a pin of the design's,
  nor of `kept`, the pins it had before.
