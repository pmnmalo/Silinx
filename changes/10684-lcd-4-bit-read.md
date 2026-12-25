In short:

- **The Explorer 16/32's and the PICDEM 2 Plus's LCD:** a program that reads a character back in 4-bit mode gets that character,
  not one mixed with the next.

In detail:

- **The boards' LCD read in 4-bit mode (#10684):** the LCD's address moves after a character's second nibble, not between the two.
