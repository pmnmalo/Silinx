In detail:

- **Simulate an MSP430's C, its debugger's part (#7071, part; the System node's adapter and the LaunchPads come with
  #6648):** core/msp430-debug.js reads an msp430-gcc ELF (-g): its C lines' addresses (its DWARF line table), its
  functions and its globals in the device's RAM (msp430Debug), and keeps its call stack on the emulated MSP430
  (Msp430Calls: CALL's and CALLA's return addresses, an interrupt's frame; a tail call's return to its caller's caller)
  with core/system-debug.js's stops and steps; its RAM's rows (msp430Memory). Tests: msp430-debug (both LaunchPads'
  devices).
