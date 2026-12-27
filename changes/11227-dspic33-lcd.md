In short:

- **The dsPIC33 examples' LCD on a real board:** they set the parallel port as the Explorer 16/32's LCD needs it. Before, the
  bench showed their text, but a real board's LCD would have stayed blank.
- **The bench says so:** a dsPIC33 program that sets the port otherwise writes nothing on the LCD, and the console says why.

In detail:

- **Master Mode 1 (#11227):** the board has the LCD's R/W on PMRD and its E on PMWR. The five examples used Master Mode 2,
  whose two pins are separate read and write strobes, so a write would have told the LCD to read. They now set PMMODE's MODE
  to 11 and both strobes active high, from the data sheet; not tried on a real board.
