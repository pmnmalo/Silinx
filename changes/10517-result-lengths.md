In short:

- In VHDL, a function that returns vectors of different lengths no longer loses their bits, in the simulation and in the circuit.

In detail:

- **VHDL: a function that returns vectors of different lengths (#10517, #12278)**, `if b then return "01"; end if; return "1000";`, gave every result its first argument's length:
  one bit for a `boolean`, its value cut, in the simulation and in the circuit, most often with no message. Each result has its own length, its arguments constants or signals; a
  signed one its sign. `unsigned()` of the result of one whose first argument is an integer is no longer refused. Test: vhdl-result-lengths.
