In detail:

- **A net declaration assignment of a non-ANSI output (`output y; wire y = a & b;`) is a continuous assignment (#11161)**, as any other net's. It was read as a variable's initial value.
