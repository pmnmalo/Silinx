In detail:

- **find-project's UI test, Replace one after the Undo (#8630):** the search waits for the Undo's text in top.vhd's
  editor and the history settled (a search before then found the replaced text, and Replace only searched again), and
  the replacement's own search is waited for before its results are counted.
