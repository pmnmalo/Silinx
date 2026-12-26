In detail:

- **A PIC24's variables told from its constants by the ELF (#11074):** the debugger listed a program's constants among its variables,
  and Try it left out a variable placed by `address()`. Both now take what is in a section the program writes.
