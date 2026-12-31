In detail:

- **An own VHDL function with a name of IEEE's packages (#11989):** a call with arguments of none of the design's types takes the
  package's (`to_integer`, `resize`, `shift_right`…), where the design's was called for every type. `character'('a')` chooses the
  overload that takes a character (#11991).
