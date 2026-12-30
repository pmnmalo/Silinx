In short:

- **A register with a preset or a set and no initial value powers up at 1 on the Spartan-3E**, as with ISE. The Silinx
  toolchain's bitstream started it at 0.

In detail:

- **The power-up value of a flip-flop with no `INIT` written, on the Spartan-3E (#11726):** a set or preset flip-flop
  or latch starts at 1, its library's default, whether it is an instance (`FDP`, `FDS`, `LDP`…) or a register that the
  synthesis makes, in a slice or in an I/O block. The bitstream and the post-place-and-route model had 0. The post-synthesis,
  post-translate and post-map models had 0 for the synthesis's registers only.
