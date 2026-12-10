In detail:

- **The signal-rename UI test waits for each rename's command to end (#7977):** Rename Signal says its line before it
  ends (its drawing opened again after it, its field free only then), and the test went on at the line: a name given
  meanwhile was ignored (the state diagram's `'CLEAR'` refusal never said) and the Petri net opened meanwhile read with no
  ports. Its rename helper, and the Petri net's opening, now wait for the command done (`window.Silinx.actions`, #5230).
