In short:

- **Spartan-6 boards:** a design that registers both a value and its sum, such as `p <= not a; s <= -a;`, no longer stops Implement
  Design at Map with "its pin BMUX carries …" (Nexys 3, Atlys, Mimas V2, EDGE Spartan 6). A pipelined float addition in C builds too.

In detail:

- **Map on the Spartan-6 (#11934):** a sum that must leave its slice keeps the slice's output it leaves by. The details are in the
  toolchain package's changes.
