In short:

- **Boards after a pull:** when a pull, another branch or a merge brings devices with new names, no device is programmed on
  the board of another, nor with its build: Silinx asks which board is its own.

In detail:

- **A rename that git brings (#11362):** the serial number of a device's board and its build were kept by the device's name
  alone, and followed a rename made in Silinx, not one that a pull, a switch of branch or a merge wrote on the bench: with
  two boards of one kind, Program would have written each design on the other's board. Both now say the device's part of the
  bench too. A device whose name and part do not agree has its board asked for again, in the console and in its Properties,
  and is not built; back on the first branch it has both again. A Zynq's compiled PS program is neither run nor downloaded
  (Download BOOT.bin) when it is of another device that had the name. What was kept before is read as it was, and given its part
  before the next git command. With the system's git and with GitHub, in the local server and in the browser edition.
