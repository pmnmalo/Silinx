In detail:

- **The types of VHDL's expressions, measured first (#9697):** Silinx takes some illegal VHDL with no message (`if v` of a
  vector, `v + 1` with numeric_std alone, `a and b or c`, `to_integer(v)` of a `std_logic_vector`). A new pass,
  `core/vhdl-types.js`, finds it: conditions, operators' operands, arguments, conversions, port and generic maps, choices,
  indexes, ranges, aggregates' elements and assigned values, with the overloads of the packages a unit uses, in VHDL-93 and
  VHDL-2008; what it does not know it says nothing about. Each finding is an error, but two are warnings until an ISE run
  shows whether XST refuses them: `and` and `or` mixed with no brackets, and the conversion of a literal. Nothing uses the
  pass yet, Check Syntax and the flows are as they were: `scripts/vhdl-types-measure.mjs` runs it on the examples, the test
  designs, the corpora and the generated VHDL.
