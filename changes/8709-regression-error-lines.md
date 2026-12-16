In detail:

- **The regression counts a bench's printed ERROR lines (#8709):** a test bench that reports its failures with
  `$display("ERROR: …")` or a VHDL note, then ends, no longer passes. clock-fpga's and pong-fpga's benches report their
  failures this way.
