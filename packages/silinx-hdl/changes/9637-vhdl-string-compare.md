In detail:

- **A VHDL string compared with a literal of std_logic characters is compared as text (#9637):** `s = "X1"`, `s = "10"`,
  `s = "1" & "0"` took the literal as a logic vector, so a string was not equal to itself when every one of its characters
  was a std_logic's (`0 1 U X Z W L H -`), with no message; the same for such a literal given to a function's or a
  procedure's `string` parameter. The literal beside, or for, a string is now its text, as IEEE 1076 has it; beside a vector
  it is a vector as before.
