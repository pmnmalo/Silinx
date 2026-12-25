In short:

- **The dsPIC33 on the bench:** the Explorer 16/32 with its dsPIC33EP512MU810 module is a board of the bench. It runs a `.hex`
  made outside Silinx, with its LEDs, buttons, LCD, potentiometer, temperature sensor and EEPROM live in Try it.

In detail:

- **The dsPIC33, a new kind of microcontroller (#5506):** New Project and the Parts panel have the Explorer 16/32 (dsPIC33EP512MU810)
  (`explorer-1632-dspic33`). Its C can be written in the project, but Silinx has no dsPIC33 compiler: build it with Microchip's
  XC16 and give the `.hex` as the device's Firmware. Silinx does not program the real board: load the `.hex` with MPLAB IPE.
- **Its mikroBUS sockets (#5506):** this module leaves both without I²C and socket B without SPI; Check Bench gives an error, with
  the reason.
- **A board whose name has its chip (#5506)** is listed with the chip said once.
