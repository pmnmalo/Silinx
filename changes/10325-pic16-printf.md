In short:

- **`printf` and `sprintf` in a PIC16's C:** whole numbers and text, on the PICDEM 2 Plus and the PICDEM 4.

In detail:

- **`printf` and `sprintf` for the PIC16 (#10325):** `#include <stdio.h>`; `%d %u %x %o %c %s` with their flags, widths and precisions,
  and `l` for a `long`. `printf` sends its characters by the program's own `putch`. A value of another type than the format says is an
  error on its line, and so is `%f`.
