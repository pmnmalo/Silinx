In short:

- A closed document no longer stays in memory: the last one brought to the front was kept whole until another was.

In detail:

- **The document last in front let go of once closed (#10101):** what puts the user's document back in front when a new
  project's first one opens (#9965) holds it weakly: its editor and its nodes go with it.
