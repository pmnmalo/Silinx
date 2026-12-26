In short:

- A timer with a period of 0 (PRx = 0) raises no interrupt on the PIC24 and the dsPIC33, as on the chips, where the emulator raised one
  at every count.

In detail:

- **The dsPIC33's and the PIC24's emulators, by the family's manuals (#11050, #11051, #11052, #11053):** a timer with PRx 0 has no
  interrupt; on the dsPIC33, a timer's flag with a prescaler comes as the count reaches PRx, EDT set in a DO loop's last two
  instructions gives one more turn, and RA is 0 in a REPEAT's last turn.
