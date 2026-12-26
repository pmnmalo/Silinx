In detail:

- **`std_logic_arith`'s comparisons with an integer (#11156, #11152):** `cutInteger` (`elab-sign.js`) cuts the integer to the vector's width as XST does, with a warning for a constant that the vector cannot hold; the comparison's `cut` is
  that width, which `unknownCompare` (`interp.js`) reads for an operand with an unknown bit.
