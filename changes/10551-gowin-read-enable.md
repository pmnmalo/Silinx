In short:

- **Memories read with an enable on the Gowin:** on the Tang Nano 9K, the Tang Nano 20K and the Tang Primer 20K, a block RAM or a ROM with
  words under 16 bits is now connected so that it keeps the word read while its enable is 0, as nextpnr's authors found some chips need.
  Not tried on a real board by Silinx.

In detail:

- **A narrow Gowin block RAM's OCE joined to its CE (#10551):** nextpnr's packer tied it to 1, and by its authors' tests some chips then lose
  the word read while the enable is 0; corrected in nextpnr after the version Silinx uses, and done meanwhile in the netlist Silinx gives it
  (silinx-fpga's `gowin-read-enable.js`), as the output register of a narrow SDPB or pROM made of flip-flops. The simulations were right
  before and are the same now; no real board was tried.
