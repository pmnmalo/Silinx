In short:

- The Spartan-3 boards (the S3E, S3A and S3 Starters, the Papilio One, the Elbert V2) are boards of the Circuit editor's
  Parts panel: a System's FPGA boards on its bench.

In detail:

- **The Spartan-3 boards bench parts (#6610, step 3 of #6590, the bench-only design #6431):** the Circuit editor's Boards
  have the Xilinx Spartan-3E and Spartan-3A Starter Kits, the Digilent Spartan-3 Starter Board, the Numato Elbert V2 and
  the Gadget Factory Papilio One, each drawn as the Board Emulator draws it, loaded when first drawn. Their pins: the S3A
  Starter's accessory headers J18 and J20 and the unfitted J19's pads (J18_1…, each IO1..IO4, GND, VCCO), the Papilio
  One's wings A, B and C (A0…C15 and their GND, 2V5, 3V3 and 5V rows), each its package pin; the S3E Starter, the S3
  Starter and the Elbert V2 have none (their headers drawn, not in their descriptions). Placed on a System's bench, each
  is an FPGA node of its board (`edit_circuit` too), and an old System project with one of them now moves onto a bench.
  The emulators' layouts are split into their drawing and their parts' places (`putPlaces`: a switch's resource, a
  widget's wrapper class); the S3A Starter's headers and the Papilio One's wings on the circuit's grid.
