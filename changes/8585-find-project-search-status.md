In detail:

- **find-project's searches wait for their own results (#8585):** the test's search waited for a status line, which
  the last search had left ("No results"); under CI's load it counted the results before the new search ended. Its
  search clears the status first and waits for the one the new search writes.
