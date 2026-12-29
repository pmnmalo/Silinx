In short:

- **An `inout` pin that a design only reads is read:** with the Silinx toolchain, a design with `ps2c : inout` and `ps2c <= 'Z';`, as
  PS/2 receivers are often written, was built with nothing on that input, or a constant 0, and no message. Releases 16.0.0 and 16.1.0
  have this fault. A design built with them has to be synthesized again (**Rerun** on Synthesize).

In detail:

- **An `inout` port given only a constant Z, or nothing, is its pin's input (#11647)**, on every family of the Silinx toolchain, in VHDL
  and in Verilog, in a module below too. The bitstream is that of the same design with an `in` port. What read the pin (a gate, an inverter,
  a register) was synthesized from a constant or a net with no driver, with at most a warning about that net.
- **One bit of an `inout` bus given Z, the others driven (#11647)**, is read from its pin too.
- **A module below whose `inout` leaves some bits alone, or only reads them (#11647)**, on a bus that other modules drive: those bits were
  taken as driven, with a value of no source, or read as nothing; they are off, and read from the pin.
- **A second driver that is always Z (#11647)** is no longer counted among a port's tri-state drivers: `y <= "ZZZZ";` beside the real
  driver makes no logic and no "its tri-state drivers are made one" warning.
