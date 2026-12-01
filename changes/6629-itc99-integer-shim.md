In detail:

- **The Quality comparison: ITC'99 b14, b15 and b17 in ISE (#6629):** XST refused their I/O wrapper (`Xst:2587`,
  "different type in definition"): a Verilog connection to a VHDL `integer` port, whatever its width (#3820 had made the
  widths right). A VHDL top with integer ports now reaches the wrapper through a VHDL shim, `corpus_int_shim.vhd`
  (`intShim` in `test/designs-corpus/lib.mjs`), whose ports are the top's, but an integer one a `std_logic_vector` of the
  bits XST gives it (`to_signed` / `to_unsigned`, `to_integer`); its other ports' types as the design declares them
  (`declaredMark`: a `bit` and a `std_logic` look the same once elaborated). Both flows build the same project. Tests:
  designs-corpus (the types read from the declarations, the shim's text, the designs it leaves alone, the wrapper
  through the shim simulated, signed and unsigned).
