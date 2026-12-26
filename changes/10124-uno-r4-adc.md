In short:

- **Analog inputs on the Arduino Uno R4 Minima and WiFi:** their programs' 14-bit ADC reads the voltage a circuit puts on A0 to A5,
  and on D4 and D5 (the Minima) or D10 and D13 (the WiFi).

In detail:

- **The Uno R4s' ADC (#10124):** the RA4M1's A/D converter, by its hardware manual: 14 or 12 bits of 5 V, a scan of several
  channels, once or for ever, its time, sums and means, the temperature sensor and the internal reference, its interrupt.
  `ra4m1.h` has its registers (`R_ADC0`), their bits and its event. What each header pin can do marks its ADC as run. A program
  that asks for a start by a trigger, the group scan, the double trigger, the windows' comparison or the disconnection
  detection is told that it is not simulated.
