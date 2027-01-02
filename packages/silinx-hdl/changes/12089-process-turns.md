In detail:

- **A process that reaches its `wait` some turns later (#12089):** it was stopped after its first turn with no wait as one that loops forever. A process that has a wait to reach may take ten times the limit of delta cycles; one that has none is stopped at its first turn, as before.
