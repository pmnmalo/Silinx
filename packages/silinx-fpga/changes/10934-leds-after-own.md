In detail:

- **`boardAutoAssign`: a header's resource that comes after the board's own parts (#10934):** with `first` and `at`, its pins are the bits after
  theirs (the OrangeCrab + VGA's `led<3..7>`), where one with `first` alone has the own parts in the place of its first pins.
