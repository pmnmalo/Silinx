In detail:

- **SystemVerilog: a refused signal of an interface (#10599):** when a clocking block names it and a class uses it through a virtual
  interface, its refusal is the only error, with no "internal error elaborating" after it.
