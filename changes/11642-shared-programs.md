In short:

- **An editor of a project shared live changes every device's program:** an Arduino sketch, assembly, MicroPython, not the FPGA's sources alone.

In detail:

- **In a project shared live, an editor may change `.ino`, `.py`, `.S`, `.s`, `.asm`, `.ld`, `.cxx`, `.hh`, `.toml` and `.csv` files (#11642),** as they may HDL and C: they were refused,
  "not a text file of the project that an editor can change". What they write passes the import gate, and the project is untrusted from then on, as with
  any file an editor changes.
