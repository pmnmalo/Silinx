In short:

- **The last of KiCad's logic ICs behave in circuits:** the 74LS398 and 74LS399 (multiplexers with storage), the 74LS249
  and the 4056 (7-segment drivers) and the 74469 (an 8-bit up/down counter).

In detail:

- **Five more ICs, each checked against its datasheet, in VHDL and in Verilog (#9236):** the 74399 and the 74398 (with Q
  and Q̅) store the word S selects on the rising edge of CP; the 74249 is the 74248 with open-collector segments; the 4056
  latches its digit, shows L, H, P, A, − and nothing for 10 to 15 and inverts its segments with DF IN, its VSS and its VEE
  both on the supply's −; the 74469 loads, counts up or down and holds, its CBO̅ low at the last count while its CBI̅ is.
- **KiCad's 74LS385 stays drawn only (#9236), and its Part info says why:** its symbol gives two of its adders' sums as
  inputs and two as outputs.
