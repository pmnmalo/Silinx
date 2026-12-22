In detail:

- **A function of a Zynq's PS program moved into the PL and back, its texts and checks (#9246, step 1):**
  `core/zynq-partition.js` makes the function's HLS source (its C, the macros, typedefs and enums it uses, `s_axilite` on
  its arguments and result) and the driver that takes its body's place in the program, or says why it stays in the PS;
  moved back, the program has the HLS source's function again,
  byte for byte when it was not edited. A run that ends while the program still waits for the function says so. Nothing in the interface uses it yet.
