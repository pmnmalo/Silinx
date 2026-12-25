In short:

- **State diagram:** an input, an output, the clock or the reset named as a state's constant of the generated HDL (`S_S0`
  for the state `S0`) is an error of Check State Diagram.

In detail:

- **The names a state diagram's ports cannot have (#10796):** `S_<state>` is taken by the constant of the state, so a port of
  that name is refused, as in an ASM chart: its VHDL did not compile and nothing said it. The message for a name already
  taken says what has it: the module, the clock, the reset, another port, a state's constant or a name of the generated HDL.
