In detail:

- **vga-fpga where the board's clock is the pixels' own (#12183):** its pixel enable has no flip-flop, which ISE warned about (Xst:1426): the
  picture starts a clock cycle earlier. The other boards' picture, and that of a clock made for the pixels, are as they were.
