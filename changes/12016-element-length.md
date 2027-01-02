In short:

- **VHDL: an aggregate's element with too many or too few bits has a warning**, as the same value assigned alone.

In detail:

- **VHDL: an aggregate's element of another length than the one declared (#12016)**, of an array of vectors or of a record, `x <= (v, h(1 downto 0))`, has the warning `width mismatch: …`: it was
  cut, or filled with zeros, with no message.
