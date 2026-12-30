In short:

- **The memory of a PIC24's or a dsPIC33's C program:** Build says the RAM its variables take, where it said "not known".

In detail:

- **The RAM of a program built by XC16 (#11729):** the linker's map writes `Total "data" memory used`, with quotes, which the memory
  report did not read: the RAM was always "not known", and a program with too much static data was not warned of.
