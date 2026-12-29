In short:

- **Handwritten Schematic**: a name emptied in the dialog is said, and Create Schematic waits for it, not losing the input or the output.

In detail:

- **The names corrected in Handwritten Schematic (#10824)** are checked as Rename… checks them: `a_`, `a__b`, a reserved word such as
  `signal`, or the name of a gate, `U1`, is an error. An emptied name was no error, and the schematic was made without its marker.
