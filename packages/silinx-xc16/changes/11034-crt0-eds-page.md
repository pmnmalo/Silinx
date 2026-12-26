In short:

- A C program with an `__eds__` variable above 0x7FFF reaches `main`, on the device as in the emulator.

In detail:

- **The start-up code sets DSWPAG (#11034):** each initial data record's destination is written through its own EDS page, which the
  record carries; the page was left as the reset has it, 0 on the PIC24FJ1024GB610, and the write trapped.
