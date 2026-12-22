In short:

- **KiCad's level shifters behave in circuits:** the 4009, 4010, 4504, 40106, 74LCX07 and SN74LV4T125 run in Try it,
  Check Circuit and the generated HDL instead of being drawn only.

In detail:

- **KiCad's buffers and level shifters behave (#9236):** the 4009, 4010 and 4504, each with two supplies (it works while
  both are on the supply's +; Check Circuit names the one that is not, and its outputs are released in Try it and in the
  HDL), and the 40106 (six Schmitt-trigger inverters) are new ICs of the library; the 74LCX07 is the 7407 and the
  SN74LV4T125 the 74125. Each was checked against its datasheet, in VHDL and in Verilog.
- **Why a KiCad logic IC is drawn only (#9236):** its Part info says it, in English and in Portuguese. KiCad's plain 7454
  stays drawn only: its symbol has the output on pin 6, TI's datasheet on pin 8.
- **Exported to KiCad (#9236):** the 4504's symbol has its SELECT, on its first unit; an IC's several supply pins are side
  by side.
