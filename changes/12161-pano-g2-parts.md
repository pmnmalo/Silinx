In short:

- **Pano Logic G2 + parts:** a board to design gates-fpga and vga-fpga for, with switches, buttons, LEDs and a VGA connector that you add
  on its connector; they are not on the real board. The Silinx toolchain does not build for it yet.

In detail:

- **The Pano Logic G2 + parts (#12161, part of #12105):** a board of its own, with the G2's two variants. Its DVI daughter board taken off,
  two LEDs, four buttons, four switches and a VGA connector are wired to the board-to-board connector, on the pins its published table is
  sure of. Silinx says that they are added, not on the real board, and that it was not tried on one. Every port of gates-fpga and vga-fpga
  has its pin; the other ten examples lack the display or a serial line.
