In detail:

- **VHDL simulation: `conv_unsigned`, `conv_signed`, `conv_std_logic_vector`, `ext` and `sxt` of a value with an unknown bit give all `'X'` (#11150),** no longer a copy of its bits. Their `abs` of a value that starts with a 0 gives it as it is.
