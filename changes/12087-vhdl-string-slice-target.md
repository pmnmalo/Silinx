In short:

- **A VHDL test bench can fill a part of a line of text: `line(2 to 4) := "xyz";`.**

In detail:

- **A slice of a VHDL `string` is assigned (#12087)**, a variable's or a signal's, with bounds known at run time too, a record's or an array's
  string, through an alias, and as a procedure's `out` parameter: the simulation stopped. A string of another length, or a slice out of the
  string, stops it and says which. One character of a record's string, `x.n(2) := 'Z'`, is assigned too: an internal error of a
  variable, and a signal's whole string lost in silence. Test: vhdl-string-slice-target.
