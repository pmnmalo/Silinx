In detail:

- **The word-level models' counts of stopwatch and lock after #5698 (#6704):** their netlists at Normal keep the comparisons
  as logic since the estimate prices the carry chains as they route, so test/compiled-words.test.js's cells, equalities and
  tables follow (stopwatch 924 / 365 cells, 7 equalities, 333 / 234 table cells; lock 681 / 397, 65 tables, 373 / 191);
  every example's word-level and table models still give the same outputs as bit by bit.
