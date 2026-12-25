In detail:

- **A header that holds a display (#8997):** `boardAutoAssign` keeps a `Headers` resource with `holds: 'display'` for the design's
  display ports (`seg`, `dp`, `an`) while one of them has no pin; the other ports with none go on the board's other headers first.
- **A header's pins by their own names (#8997):** a `Headers` resource's `names` are what the assignment's comment and `onHeaders`
  call its pins (`FX2_IO21`), its name and the pin's index without them.
