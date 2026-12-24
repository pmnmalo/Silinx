In short:

- **The Silinx toolchain** left out the initial values of arrays and records that are variables of a process, a function or a procedure, since version 15.10.1.

In detail:

- **The initial value declared for an array or a record variable (#10465)**, of a process, a function or a procedure, was left out of the synthesis with no message:
  `variable z : words := (x"01", x"02")` started undefined. The simulation was right, and so were signals and single variables. Every version since 15.10.1.
- **An array or a record with no initial value (#10465)** starts in the FPGA at the first value of each element's type, as in the simulation and as a single signal did: an
  array of `integer range 5 to 12` at 5, not at 0. Elements that start unknown, as `std_logic_vector`'s, still have none.
