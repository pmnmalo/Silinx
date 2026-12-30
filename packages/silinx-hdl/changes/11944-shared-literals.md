In short:

- **A wrong circuit corrected, in VHDL**: a state name that two enumeration types have, `idle` of two state machines, is the one of its own type.
  It took the position it has in the type declared last, in the simulation and in the circuit, with no message.

In detail:

- **A literal of more than one enumeration type (#11944)** is chosen by the type that its context asks for (IEEE 1076-1993, 3.1.1 and 10.5), as in
  GHDL: values, comparisons, choices, indexes, ranges, attributes, arguments, results, generics and ports, with types of packages too. Where nothing
  says which, it is an error that names the types.
- **A character literal on the left of a comparison (#11944)**, `'B' = state`, is the enumeration's value: the comparison was always false.
- **An alias of a literal (#11944)**, `alias rest is idle [return state];`, is the one of the type after `return`.
