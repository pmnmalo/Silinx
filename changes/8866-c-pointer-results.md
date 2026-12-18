In detail:

- **A C function returning a pointer (#8866):** Silinx's C interpreter (HLS's C simulation, the DPI's C) stopped with an
  internal error (a TypeError in `Machine.as`) when a function returned a pointer: `int *`, `void *`, a `malloc`'ed
  buffer, or an array (which decays to a pointer). The pointer is now returned as it is, as C does, and a `void *` cast
  back reads its elements. Tests: c-interp (the program's output against cc's).
