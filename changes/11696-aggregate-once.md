In short:

- **VHDL**: an aggregate that gives the same element twice is an error, as in ISE.

In detail:

- **VHDL: an aggregate that gives an element twice is an error (#11696):** `(3 => '1', 3 => '0', others => '1')` was taken, the last one given, with nothing said. It is "aggregate has two elements for index 3", for a vector, an array, a string and a qualified expression, and for ranges that overlap, and "… for field 'a'" for a record, as ISE and GHDL refuse it. An aggregate with named choices beside `&`, `(3 => '1', 2 => '0') & "11"`, is taken, a vector of its choices' length, where it was "cannot determine the type of the aggregate". The bounds of an empty range of choices given to a parameter with no range, `f((3 downto 4 => '1'))`, are 4 and 3, not 0 and -1. Test: aggregate-once.
