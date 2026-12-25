In short:

- **The LCD read back in 4-bit mode:** a program that reads a character from the board's LCD gets that character.

In detail:

- **A character's two nibbles in 4-bit mode (#10684):** the address counter moves after the low nibble, not after the high one,
  so both come from the same character. Writes, the busy flag and 8-bit mode are unchanged.
