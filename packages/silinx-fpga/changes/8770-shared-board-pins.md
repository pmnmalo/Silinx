In detail:

- **Two board resources on the same pins (#8770):** `boardAutoAssign` never gives a pin of a resource that `shares` another's to
  both: the other takes its pins, or those it had `before` when a port needs its own (the Tang Nano 20K's display's anodes and
  a breadboard's LEDs, on J5). Tests: tangnano20k.
