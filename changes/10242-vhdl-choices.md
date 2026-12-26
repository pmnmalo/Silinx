In short:

- **Two more mistakes of VHDL are refused:** a `case` choice that is a signal, a variable or a loop's parameter, and an
  aggregate's index outside its target, `y(7 downto 4) <= (0 => e, others => '0')`, whose bit was lost with no message.
- **A warning for two choices that ISE builds wrong:** in a `with … select`, one that is not a literal or a constant with one (a
  generic, a function call…); in a `case`, a package's constant whose value is in its body.

In detail:

- **The values of VHDL's choices are checked (#10242):** a choice of a `case` or of a `with … select` that is a signal, a
  variable or a loop's parameter is an error, and so is a choice of an aggregate with `others` outside the range of what it is
  given to (an assignment's target, a start value, an array's element, a record's field, a qualified expression). Both are
  said where the types of the expressions are (#9697), with their help, in English and Portuguese. Two are warnings
  (`literal-choice`): a choice of a `with … select` computed from a generic, a function call, an array's element or a deferred
  constant, whose assignment ISE's XST loses with no error, and one of a `case` with a deferred constant in it, where it
  stops. The other generics and computed constants have nothing said.
