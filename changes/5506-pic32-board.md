In short:

- **The PIC32 on the bench:** the Explorer 16/32 with its PIC32MX360F512L module is a board of the bench. It runs a `.hex` made
  outside Silinx, with its LEDs, buttons, LCD, potentiometer, temperature sensor and EEPROM live in Try it.

In detail:

- **The PIC32, a new kind of microcontroller (#5506):** New Project and the Parts panel have the Explorer 16/32 (PIC32MX360F512L)
  (`explorer-1632-pic32`). Its C can be written in the project, but Silinx has no PIC32 compiler: build it with Microchip's XC32
  and give the `.hex` as the device's Firmware. Silinx does not program the real board: load the `.hex` with MPLAB IPE.
- **Its mikroBUS sockets (#5506):** both have SPI. Their I²C is not emulated yet; Check Bench gives an error, with the reason.
- **The Explorer 16/32's LED D10 (#5506)** says in its tip why it is lit at rest: it is on S5's pin, which has a pull-up.
