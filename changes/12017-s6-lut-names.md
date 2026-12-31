In short:

- **Spartan-6 boards:** ISE no longer refuses a routed design that passes one signal through two LUTs of a slice ("Cannot continue:
  'X'").

In detail:

- **The LUTs' names in the Spartan-6's routed XDL (#12017):** no two of a slice are the same. The bitstream does not change. The details are
  in the toolchain package's changes.
