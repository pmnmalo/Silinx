In short:

- **Analog switches and multiplexers in circuits:** the 4016, 4066, 4051, 4052, 4053, 14529 and the 74CBT3861 join their
  pins as their controls say, in Try it, in Check Circuit and in the circuit's HDL.

In detail:

- **Seven chips of logic-controlled switches (#9237):** the 4016 and 4066 (four switches), the 4051, 4052 and 4053 (analog
  multiplexers), the 14529 (two selectors) and the 74CBT3861 (ten bus switches), each switch checked against its
  datasheet. A switch is ideal, joined while on, either way and in series, with no on-resistance, which its Part info
  says with each switch's terminals and controls. All off, a net floats or keeps its pull; two driven nets joined are a
  short circuit whenever they differ, which Check Circuit warns of. The circuit's HDL, in VHDL and in Verilog, simulated
  and synthesised, gives each net its level through the closed switches. In the Parts panel, the multiplexers have a
  multiplexer's symbol, the 4016, 4066 and 74CBT3861 a contact's.
- **KiCad's parts (#9237):** the 74HC4051, 74HCT4051, 74CBTD3861 and 74CBTLV3861 behave as those chips too; its 4046, 4047
  and 74LS629 stay drawn only, and their Part info says why.
