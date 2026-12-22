In detail:

- **A VHDL report or assert message that compares a vector with concatenated literals (#9640):** `report boolean'image(v =
  "1" & "0")` said false for an equal vector, and a logic or arithmetic operator on such literals there stopped the simulation;
  they are a vector there now, as in the rest of the code, and text beside a string.
