In short:
- **A board self-test example, selftest-fpga:** a board checked before a class uses it: each switch on its LED and in
  hexadecimal on the display (BTN0), every LED and segment lit (BTN1), one LED and one segment at a time (BTN2), the four
  digits counting 0 to F with the LEDs blinking (BTN3). Not yet on the Spartan-6's boards.

In detail:
- **A new example, selftest-fpga (#7983):** the last of the FPGA examples, in VHDL: its top takes the board's clock and
  its inputs' and digit enables' levels as generics (CLK_HZ, BTN_LOW, SW_LOW, AN_LOW), as the other examples do, so it
  runs on every board of the Silinx toolchain but the Spartan-6's, whose packer cannot pack it yet (#7985), and the Tang
  Nano 4K and 1K (four of its eight switches on their headers); its display module takes each digit's segments, so one
  segment is lit alone. Its self-checking test bench, its translation to Verilog simulated, listed by the MCP's list_examples and made by
  new_project_from_example; the user guide's examples and teaching pages say what it checks.
