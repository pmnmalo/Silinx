In short:

- **Spartan-6:** a design with a counter that stops at a value and a copy of it, or a wide sum with a carry in, no longer stops at
  Map with "its pin CX carries … and GLOBAL_LOGIC0".

In detail:

- **A carry stage's constant keeps its pin on the Spartan-6 (#11904):** beside a LUT of six inputs the constant has the slice's bypass
  input only, and Map put a flip-flop's data on the same pin. The flip-flop now goes to another position.
- **A carry in beside a LUT of six inputs (#11904):** the first stage's data input and the carry in both needed AX, and Map stopped. The
  LUT now goes to another slice, its output passed through the position's.
- A design that needs either has Silinx's Map, its sites placed by nextpnr, whose own packer has the same fault. Every other design
  is packed as before. Tests: s6-pack, s6-carry-constant-flow.
