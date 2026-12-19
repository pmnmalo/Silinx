In short:

- **A board's switches, buttons and clock drive their pins on the bench:** an oscilloscope or a probe on an FPGA board's
  SW0, BTN0 or MCLK reads the switch or button you click on the board, or its clock, while you try the bench.

In detail:

- **An FPGA board's own input pins driven by its controls (#8971):** a board's own I/O pin on an input of the design
  (#8931's) is driven by the board's control, as on the real board: trying the bench, the level the board gives the
  design's input (a switch's, a button's as clicked on its drawing) is set on the circuit's pin too, and a clock's pin
  ticks at the board's period (a scope on the Basys2's MCLK sees 50 MHz). A part's output, the supply or a design's output
  on such a net is a short, said by Check Circuit and Check Bench (`Short circuit: F1 BTN0 and S1 out drive one net`) and
  refused by Try it: before, a switch on BTN0 drove the design's input, and an instrument alone on it read nothing.
