In detail:

- **A Verilog port whose variable is declared before its direction (`byte x; output x;`) has that variable's type (#11139)**, in simulation,
  synthesis and the C model. It was 1 bit wide, with no message.
