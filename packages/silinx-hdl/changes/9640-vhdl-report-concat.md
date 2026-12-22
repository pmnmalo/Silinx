In detail:

- **Concatenated literals beside a vector inside a VHDL report or assert message (#9640):** `report boolean'image(v = "1" &
  "0")` was false for an equal vector, and `v and ("1" & "1")` or `u + ("0" & "1")` there stopped the simulation ("operator & on
  strings"): a message keeps its literals of std_logic characters as text, and only a single one was made a vector again. A
  concatenation of them, with vectors too, is a vector now beside a vector, in a qualified expression and as a subprogram's
  vector argument; beside a string it stays text.
