In short:

- **Nexys2 on the local server:** Program PROM and the logic analyzer no longer assume the Basys2's USB layout. If you
  installed adepttool before, run `scripts/install-adepttool.sh` again. Not yet tried on a real Nexys2.

In detail:

- **adepttool's USB endpoints taken from the board (#9550):** the patch Silinx applies to adepttool had it use the
  Basys2's endpoint numbers on every Digilent board. It now reads them from the board's USB descriptor and refuses a board
  with others before any command is sent, with a message that names them, in English and in Portuguese. An adepttool
  installed before still works with a Basys2; with another board, Silinx warns that it must be installed again. The Basys2's
  USB traffic is unchanged.
