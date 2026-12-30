In short:

- **Spartan-6:** a design that registers both a value and its sum, such as `p <= not a; s <= -a;`, no longer stops at Map with "its pin
  BMUX carries …".

In detail:

- **A sum's way out of its slice on the Spartan-6 (#11934):** a carry's sum whose register is not its position's own flip-flop leaves by the
  slice's multiplexed output. Map counted it as staying inside, and gave the same output to a second flip-flop. That flip-flop now
  goes to another position.
- Such a design has Silinx's Map, its sites placed by nextpnr, whose own packer has the same fault. Every other design is packed as
  before. Tests: s6-pack, s6-sum-register-flow.
