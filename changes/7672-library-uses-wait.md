In detail:

- **The UI test module-uses-tops waits for the Library's rows (#7672):** it read them once after the count appeared and
  after the language changed, which a slow run (CI) could do while the hierarchy was being drawn again. It now waits for
  the rows as expected, their count and their tip.
