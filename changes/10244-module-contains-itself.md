In short:

- **A module that contains itself** (one called `bufg` that uses a `BUFG`, for one) is refused at once, with a message that says so.

In detail:

- **A module that contains itself (#10244):** two instances of it at each level kept Check Syntax and the synthesis busy for ever, with no
  message; one was refused with its ports' errors, once per level. With no generate on the way, directly or through others, it is refused
  at its first instance with one error that names it; a module named as the Xilinx primitive it instantiates is told to be renamed; one whose
  generate never ends it is refused once, at the limit of 64 levels. A recursion that a generate ends works as before. The messages are
  in Portuguese too.
