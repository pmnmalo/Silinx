In short:

- **Atlys and Nexys3 from the browser:** Initialize Chain and Program FPGA no longer stop at a USB error on these
  boards. Not yet tried on a real one.

In detail:

- **The Digilent Adept's USB endpoints taken from the board (#8000):** the browser's driver used the Basys2's endpoint
  numbers on every Digilent board, and an Atlys has others (`The specified endpoint is not part of a claimed and selected
  alternate interface`). It now reads them from the board's USB descriptor, and recognises the Nexys3's and the Atlys's
  Spartan-6 on the JTAG chain. A board with endpoints it does not know is refused with a message that names them, before
  anything is sent to it. The Basys2's USB traffic is unchanged.
