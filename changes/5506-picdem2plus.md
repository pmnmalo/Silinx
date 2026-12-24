In short:

- **The PICDEM 2 Plus:** Microchip's red board of 2002, with its PIC16F877A, is a board of the bench. It runs a `.hex` made
  outside Silinx, with its LEDs, buttons, LCD, potentiometer, buzzer, EEPROM and temperature sensor live in Try it.

In detail:

- **The PIC16, a new kind of microcontroller (#5506):** New Project and the Parts panel have the PICDEM 2 Plus
  (`picdem2plus`). Its C can be written in the project, but Silinx has no PIC16 compiler: build it with Microchip's XC8 and
  give the `.hex` as the device's Firmware. Silinx does not program the real board: load the `.hex` with MPLAB IPE.
- **Its parts (#5506):** S1 to S3 held, the potentiometer (RA0) and the temperature set, the buzzer's frequency (RC2) shown; a
  24LC256 and a TC74 on RC3 and RC4. The same by the MCP's `simulate` (`controls`: `S1`, `R16`, `TC74`).
