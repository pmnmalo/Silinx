In short:

- **An assembly's completion:** after `out`, `sbi`, `lds`… (a PIC24's `mov`, `bset`…) the registers come first, before the
  bits.

In detail:

- **The registers before the bits in an assembly's completion (#6572):** where an instruction takes a register's address, the
  registers it takes there come first (`out DD` gives DDRB, DDRC, DDRD, then DDB0…): an AVR's `in`, `out`, `sbi`, `cbi`,
  `sbic`, `sbis`, `lds` and `sts`, and a PIC24's instructions with a file register operand.
