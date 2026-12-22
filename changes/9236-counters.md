In short:

- **More of KiCad's counters behave in circuits:** the CD4033B (a decade counter with 7-segment outputs) and the 74LV8154
  (two 16-bit counters); the library has a 4060 and a 74293 too.

In detail:

- **Four more counters, each checked against its datasheet, in VHDL and in Verilog (#9236):** the 4033, with its lamp test
  and ripple blanking; the 74LV8154, its register read a byte at a time on three-state outputs, one 32-bit counter with
  RCOA̅ to CLKBEN̅; the 4060, clocked at φI̅ (an RC or a crystal does not oscillate); the 74293. KiCad's CD4033B and
  74LV8154 behave as them.
- **The KiCad catalogue's 4060 and 74HC4060 behave (#9236):** KiCad gives their oscillator's outputs (pins 9 and 10) as
  inputs; the catalogue corrects those two types as it imports one (a property, `Silinx.Pins`, KiCad's own pins as they
  are).
- **KiCad's 74LS293 stays drawn only (#9236), and its Part info says why:** its symbol has set inputs on pins 1 and 3,
  which the datasheet has not connected.
- **A KiCad pin named with a subscript (`V_{SS}`) reads as VSS (#9236).**
- **The start-up is 6 KiB lighter (#9236):** the KiCad symbols' reader is no longer loaded with every start (its `pinText`
  a module of its own, `core/kicad-pin-text.js`).
