In short:

- Spartan-3E: the minimum period is closer to ISE's on designs with signals that drive many inputs, or whose slowest path ends a
  carry chain.

In detail:

- **The timing of a signal that branches many times (#10074):** the wires of a net that leaves a LUT by many branches were up
  to 0.5 ns too long. pong-fpga's period was 5 % longer than ISE's, and is now within 1 %; micro80-fpga's goes from 5.7 to 4.5 %.
- **The timing of a carry that ends in logic (#10132):** a carry that leaves a slice by its `YB` output was up to 0.34 ns too short:
  the periods of isqrt-fpga and vga-fpga, 1 to 2 % shorter than ISE's, are now 1 % longer.
