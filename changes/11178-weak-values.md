In short:

- VHDL simulation: `'H'` and `'L'` stay weak in a concatenation or an aggregate; they became `'1'` and `'0'`.

In detail:

- **VHDL simulation: `'H'`, `'L'` and `'W'` are kept (#11178)** by `&`, an aggregate, a sign extended by `resize`, and `numeric_std`'s shifts and rotations, as GHDL keeps them. They became `'1'`, `'0'` and `'X'` with no message, so two drivers of a line, or `report` and the waveform, said another value.
