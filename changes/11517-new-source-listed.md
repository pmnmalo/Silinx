In short:

- **A new source cut short is in the project:** when Silinx stops just after it writes a new HDL file, the project's next opening lists it,
  and the console says so.

In detail:

- **A new source noted (#11517):** a new HDL file is written first and listed in the project after; the server stopped in between left it on the disk,
  whole, and out of the sources, with nothing said. It is noted before it is written, as a rename and a deletion are, and listed when the project next
  opens.
