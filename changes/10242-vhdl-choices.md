In short:

- **Two more mistakes of VHDL are refused:** a `case` choice that is a signal, a variable or a loop's parameter, and an
  aggregate's index outside its target, `y(7 downto 4) <= (0 => e, others => '0')`, whose bit was lost with no message.

In detail:

- **The values of VHDL's choices are checked (#10242):** a choice of a `case` or of a `with … select` that is a signal, a
  variable or a loop's parameter is an error, and so is a choice of an aggregate with `others` outside the range of what it is
  given to (an assignment's target, a start value, an array's element, a record's field, a qualified expression). Both are said
  where the types of the expressions are (#9697), with their help, in English and Portuguese. A generic or a computed constant as
  a choice has nothing said.
