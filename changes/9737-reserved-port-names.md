In short:

- **Verilog translated to VHDL:** a module whose port is named as a reserved word of VHDL (`next`) is instantiated by the
  port's new name.

In detail:

- **Names renamed in the instances too (#9737):** a port, a parameter or a module named as a reserved word of VHDL,
  renamed in its entity (`next_v`), keeps that name in the port maps, the generic maps and the instances of the other
  modules; the translation's header says each renamed name once.
