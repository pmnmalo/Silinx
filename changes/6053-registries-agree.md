In detail:

- **The family, board and microcontroller registries checked against each other (#6053, the audit #5902's guards):**
  test/registries-agree.test.js: FAMILIES and FAMILY_INFO the same families, names, ISE families and experimental
  marks; each open back end's parts its family profile's, all of them Silinx's devices; every FPGA board drawn in the
  Board Emulator, but those drawn as rows (listed, the list only shrinking); every microcontroller board with its
  engine, its System Emulator board and drawing, and its build plan's programmer.
