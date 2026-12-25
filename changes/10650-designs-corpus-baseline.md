In detail:

- **The designs corpus's expectations (#10650):** itc99-b15 is recorded at 1331 slices, 86 more. The start values of its array (#10465) cost none of them, its plain mapping is as
  small as before; they moved the choice between its mappings, and the one now chosen is 4.4 % faster routed, the mean of three seeds. The start values are a third place in
  Yosys's "Replacing memory" of itc99-b12, b15 and b17. neorv32's "Drivers conflicting with a constant" is gone with #10399's fault, which it told of: its byte stores wrote nothing.
- **neorv32's comparison runs a program (#10650):** it stores a byte at each of a word's four offsets and shows them on its outputs, out of reset; #10399's fault fails it.
